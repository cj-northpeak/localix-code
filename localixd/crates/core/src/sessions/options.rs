//! `session/set_config_option`: the daemon's picker's `<harness>/<model>` set as the harness's own
//! model option (one of another harness moves a session with no turn yet, `moves.rs`), any other
//! option passed on when the session offers it; every other watcher hears the options that result.
//! A session its harness has not open now (its process gave way to a newer build, or its file was
//! written outside) is opened there again first, as for a prompt.
//! A model the harness offers now is passed on though the session's own list, older, lacks it: the
//! harness takes it or says why not.
//! A value the picker or a select of the harness does not offer is `-32602` naming the values it
//! offers now (ACP session config options: the values offered are the values taken).

use std::collections::BTreeSet;

use localixd_contracts::acp::Error;
use localixd_contracts::ids::SessionId;
use localixd_contracts::store::Choice;
use serde_json::{Value, json};

use super::again::{Again, Then};
use super::asked::Work;
use super::choices::{Taken, after_set, choice_of, is_model};
use super::live::Live;
use super::moves::Pick;
use super::wait::ConfiguredWait;
use super::{Sessions, Wait, Waiting};
use crate::machine::{self, Caller};
use crate::{ConnId, World};

impl Sessions {
    pub(super) fn configure(
        &mut self,
        world: &mut World,
        from: Caller,
        id: SessionId,
        mut raw: Value,
    ) {
        let Some(live) = self.live.get(&id) else {
            return world.answer(
                from.conn,
                from.req,
                Err(Error::session_not_found(id.as_str().to_owned())),
            );
        };
        if !live.open || live.again.is_some() {
            let grant = super::narrowed::grant_of(world, from.conn);
            return self.attach(world, id, Work::Configure { from, raw, grant });
        }
        if live.moving {
            let reason = "the session is moving to another harness; ask again once it answers";
            let error = Error::invalid_params().data(json!({ "reason": reason }));
            return world.answer(from.conn, from.req, Err(error));
        }
        let mut own_model = false;
        if raw["configId"] == super::picker::PICKER_ID
            && let Some(value) = raw["value"].as_str().map(str::to_owned)
        {
            // The daemon's picker: a model of the session's harness, set as its own model option;
            // one of another harness moves a session that has had no turn there.
            match self.pick(world, &id, &value) {
                Pick::Model(config, model) => {
                    raw["configId"] = config;
                    raw["value"] = model.into();
                    own_model = true;
                }
                Pick::Same => {
                    let options = self.state_for(world, &id, from.conn)["configOptions"].take();
                    return world.answer(
                        from.conn,
                        from.req,
                        Ok(json!({ "configOptions": options })),
                    );
                }
                Pick::Move(harness, model) => {
                    return self.move_to(world, from, &id, &harness, model);
                }
                Pick::Refused(reason) => {
                    let picker = &self.state_for(world, &id, from.conn)["configOptions"][0];
                    let values = super::choices::values(picker);
                    let data = json!({ "value": value, "reason": reason, "values": values });
                    let error = Error::invalid_params().data(data);
                    return world.answer(from.conn, from.req, Err(error));
                }
            }
        }
        let Some(live) = self.live.get_mut(&id) else {
            return;
        };
        let (config, choice) = match live.takes(&raw, own_model) {
            Ok(taken) => taken,
            Err(data) => {
                let error = Error::invalid_params().data(data);
                return world.answer(from.conn, from.req, Err(error));
            }
        };
        // Another model may put the other options at its own defaults: what is asked of the session
        // meanwhile waits until those the person chose are set again, one still on its way to the
        // harness too.
        let holds = is_model(&live.options, &config);
        if holds {
            live.again = Some(Again {
                options: live.options.clone(),
                ..Again::default()
            });
        }
        live.spoke_at = Some(world.now());
        raw["sessionId"] = live.harness_session.clone().into();
        let harness = live.harness.clone();
        self.settle_later(world, &id);
        let configured = ConfiguredWait {
            from,
            id: id.clone(),
            config,
            choice,
            holds,
        };
        let waiting = Wait::Configured(Box::new(configured.clone()));
        let waiting = machine::Waiting::Sessions(Waiting(waiting));
        if let Err(error) = world.ask_harness(&harness, "session/set_config_option", raw, waiting) {
            self.configured(world, configured, Err(error));
        }
    }

    /// The harness set the option, which is the person's choice from now: what they chose of the
    /// others is set again where a model changed it, then every watcher hears the options that
    /// result, the asker in its answer.
    pub(super) fn configured(
        &mut self,
        world: &mut World,
        configured: ConfiguredWait,
        result: Result<Value, Error>,
    ) {
        let ConfiguredWait {
            from,
            id,
            config,
            choice,
            holds,
        } = configured;
        let answer = match result {
            Ok(answer) => answer,
            Err(error) => {
                world.answer(from.conn, from.req, Err(error));
                // What waited for it goes on, and what the harness said of its options meanwhile was
                // its own change.
                if let Some(live) = self.live.get_mut(&id).filter(|_| holds)
                    && let Some(Again { options, .. }) = live.again.take()
                {
                    let again = live.changed_itself(world, &id, options);
                    self.set_again(world, &id, again, Then::Told);
                }
                return;
            }
        };
        let Some(live) = self.live.get_mut(&id) else {
            return self.answer_options(world, &id, from);
        };
        let after = after_set(&live.options, &answer, (&config, &choice));
        let mut settled = if is_model(&after, &config) {
            BTreeSet::new()
        } else {
            live.chosen.offered_in(&live.harness, &live.options)
        };
        let taken = Taken {
            config: &config,
            choice,
            before: &live.options,
            after: &after,
        };
        live.chosen.took(&live.harness, taken);
        settled.insert(config);
        if let Some(under_way) = live.again.as_mut().filter(|_| !holds) {
            // A model is being set for another client, whose answer tells what results of both.
            under_way.options.clone_from(&after);
            live.options = after;
            live.keep_choices(world, &id);
            return self.answer_options(world, &id, from);
        }
        live.keep_choices(world, &id);
        let again = Again {
            options: after,
            settled,
        };
        self.set_again(world, &id, again, Then::Answered(from));
    }

    /// Every other watcher hears the session's options, and `from`, who changed them, is answered
    /// with them as its device is shown them.
    pub(super) fn answer_options(&mut self, world: &mut World, id: &SessionId, from: Caller) {
        let mut options = self.tell_options(world, id, Some(from.conn));
        if let Some(live) = self.live.get(id) {
            super::picker::shown_to(world, from.conn, &live.cwd, &mut options);
        }
        world.answer(from.conn, from.req, Ok(json!({ "configOptions": options })));
    }

    /// Every watcher but `except` hears the session's options as the picker presents them now
    /// (`config_option_update`); they are returned for the answer.
    pub(super) fn tell_options(
        &mut self,
        world: &mut World,
        id: &SessionId,
        except: Option<ConnId>,
    ) -> Value {
        let options = self.state_of(world, id)["configOptions"].take();
        let update = json!({ "sessionUpdate": "config_option_update", "configOptions": options });
        self.broadcast(world, id, update, except);
        options
    }
}

impl Live {
    /// The option `raw` sets and what to, or why it cannot (the refusal's `data`): a select takes the
    /// values it offers now, and says them when asked another (a model was read against the picker,
    /// `own_model`).
    fn takes(&self, raw: &Value, own_model: bool) -> Result<(String, Choice), Value> {
        let config = &raw["configId"];
        let its = self
            .options
            .iter()
            .find(|option| option["configId"] == *config);
        let Some(option) = its else {
            return Err(json!({ "configId": config, "reason": "no such option" }));
        };
        let value = &raw["value"];
        if !own_model && option["type"] == "select" && !super::choices::offered(option, value) {
            return Err(
                json!({ "configId": config, "value": value, "reason": "not a value this option offers", "values": super::choices::values(option) }),
            );
        }
        let Some(choice) = choice_of(value) else {
            return Err(json!({ "configId": config, "reason": "not a value of an option" }));
        };
        Ok((config.as_str().unwrap_or_default().to_owned(), choice))
    }
}
