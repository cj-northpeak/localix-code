//! The person's choices set again in a session the harness has with other options (`choices.rs`):
//! as it opened the session (its own process started anew, or made anew there, `remade.rs`), once
//! another model was set, once a session moved there (`moves.rs`), and when a value it did not offer
//! comes back. One at a time, the model first, each once, and only where it differs.
//!
//! Meanwhile nothing else is asked of the session: what comes waits in its queue, a prompt too, so
//! no turn begins under an option the person did not choose. Nor is anything told: the options the
//! harness says on the way are held here ([`Again`]), and the clients are told, or answered, once,
//! with those that result. One that was shown the session as it was left sees nothing change.
//!
//! A choice the harness refuses is forgotten, with a line in the log, and what was asked goes on. One
//! it did not answer in time, or could not take as nobody is signed in, is kept for the next opening.

use std::collections::BTreeSet;

use localixd_contracts::acp::{Error, ErrorCode};
use localixd_contracts::ids::SessionId;
use localixd_contracts::store::{Choice, Mark};
use serde_json::{Value, json};

use super::choices::{Taken, after_set};
use super::live::Live;
use super::{Sessions, Wait, Waiting};
use crate::World;
use crate::effect::{Level, Log, StoreCall};
use crate::machine::{self, Caller};

/// Options being set in a session, as the harness last said them all.
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Again {
    pub(super) options: Vec<Value>,
    /// The options not to be set (again) in this round.
    pub(super) settled: BTreeSet<String>,
}

/// What goes on once every choice is set again.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum Then {
    /// The session is open, by the harness's answer: what waited for that goes on.
    Opened { replay: bool, answer: Value },
    /// The client that set an option is answered, the others told.
    Answered(Caller),
    /// The harness changed its options itself: every client is told.
    Told,
}

/// What is done of the options a harness said itself.
pub(super) enum Heard {
    /// The clients are told, as of any update.
    Told,
    /// Nobody is told yet: it is opening the session, or options are being set.
    Held,
    /// A choice is offered again: it is set again first.
    Again(Again),
}

/// A choice being set again.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct AgainWait {
    id: SessionId,
    config: String,
    choice: Choice,
    then: Then,
}

impl Sessions {
    /// The harness has the session with `again`'s options: each choice they differ from is set
    /// again, then `then` goes on with the options that result.
    pub(super) fn set_again(
        &mut self,
        world: &mut World,
        id: &SessionId,
        again: Again,
        then: Then,
    ) {
        let mut ended = false;
        if let Some(live) = self.live.get_mut(id) {
            live.chosen.guess(&live.harness, &again.options);
            if live.chosen.owns_guess() {
                live.keep_choices(world, id);
            }
            live.again = Some(again);
            // Its process ended meanwhile: the next one is asked nothing of the session, an option
            // or what waits, until it has it open.
            live.open &= world.pool().ready(&live.harness);
            ended = !live.open && !matches!(then, Then::Opened { .. });
        }
        while !ended
            && let Some(live) = self.live.get_mut(id)
            && let Some((params, wait)) = live.next_again(id, &then)
        {
            let harness = live.harness.clone();
            let waiting = machine::Waiting::Sessions(Waiting(Wait::Again(Box::new(wait))));
            match world.ask_harness(&harness, "session/set_config_option", params, waiting) {
                Ok(_) => return,
                Err(error) if !world.pool().ready(&harness) => {
                    // Its process ended. An option a client set was set: they are set again as the
                    // session is opened next.
                    if let Then::Opened { replay, .. } = then {
                        return self.not_opened(world, id, replay, error);
                    }
                    break;
                }
                Err(_) => {}
            }
        }
        let mut live = self.live.get_mut(id);
        let result = (live.as_mut()).and_then(|live| live.again.take());
        let from = match then {
            Then::Opened { replay, mut answer } => {
                if let Some(again) = result {
                    answer["configOptions"] = again.options.into();
                }
                return self.opened_with(world, id, replay, &answer);
            }
            Then::Answered(from) => Some(from),
            Then::Told => None,
        };
        let mut changed = false;
        let mut waited = false;
        if let (Some(live), Some(Again { options, .. })) = (live, result) {
            changed = live.options != options;
            waited = !live.queue.is_empty();
            live.options.clone_from(&options);
            let harness = live.harness.clone();
            self.learn_from_session(world, &harness, Some(&options.into()));
        }
        match from {
            Some(from) => self.answer_options(world, id, from),
            None if changed => drop(self.tell_options(world, id, None)),
            None => {}
        }
        self.pump(world, id);
        // Closed by everybody while it waited (`close.rs`): let go now.
        if !waited && self.live.get(id).is_some_and(Live::unneeded) {
            self.left(world, id, None);
        }
    }

    /// The harness set a choice again, or did not: the next one goes.
    pub(super) fn was_again(
        &mut self,
        world: &mut World,
        waited: AgainWait,
        result: Result<Value, Error>,
    ) {
        let (id, then) = (waited.id.clone(), waited.then.clone());
        let live = self.live.get_mut(&id);
        let Some((live, again)) =
            live.and_then(|live| live.again.take().map(|again| (live, again)))
        else {
            // Deleted meanwhile: whoever waited for its opening was told then.
            return self.set_again(world, &id, Again::default(), then);
        };
        let again = match result {
            Err(error) if !world.pool().ready(&live.harness) => {
                if let Then::Opened { replay, .. } = then {
                    return self.not_opened(world, &id, replay, error);
                }
                again
            }
            result => live.after_again(world, waited, again, result),
        };
        self.set_again(world, &id, again, then);
    }
}

impl Live {
    /// The next choice to set again, as the harness is asked for it.
    fn next_again(&mut self, id: &SessionId, then: &Then) -> Option<(Value, AgainWait)> {
        let again = self.again.as_mut()?;
        let (config, choice) = (self.chosen).next(&self.harness, &again.options, &again.settled)?;
        again.settled.insert(config.clone());
        let params = json!({ "sessionId": self.harness_session, "configId": config, "type": choice.kind(), "value": choice.value() });
        let wait = AgainWait {
            id: id.clone(),
            config,
            choice,
            then: then.clone(),
        };
        Some((params, wait))
    }

    /// The options once the harness answered `waited`. One it refused is forgotten, unless it was
    /// late or nobody is signed in.
    fn after_again(
        &mut self,
        world: &mut World,
        waited: AgainWait,
        mut again: Again,
        result: Result<Value, Error>,
    ) -> Again {
        let AgainWait {
            id, config, choice, ..
        } = waited;
        match result {
            Ok(answer) => {
                let after = after_set(&again.options, &answer, (&config, &choice));
                let taken = Taken {
                    config: &config,
                    choice,
                    before: &again.options,
                    after: &after,
                };
                self.chosen.took(&self.harness, taken);
                again.options = after;
            }
            Err(error) => {
                let late = crate::harnesses::is_late(&error);
                let kept = late || error.code == ErrorCode::AuthRequired;
                if late {
                    // Each of the others would keep whoever waits as long.
                    let others = self.chosen.offered_in(&self.harness, &again.options);
                    again.settled.extend(others);
                }
                if !kept {
                    self.chosen.forget(&self.harness, &config);
                }
                world.log(
                    Log::new(Level::Info, "session.choice_refused")
                        .with("harness", self.harness.as_str())
                        .with("session", id.as_str())
                        .with("option", &config)
                        .with("code", i32::from(error.code))
                        .with("kept", kept),
                );
            }
        }
        self.keep_choices(world, &id);
        again
    }

    /// The harness said the session's options itself.
    pub(super) fn hears_options(
        &mut self,
        world: &mut World,
        id: &SessionId,
        said: &Value,
    ) -> Heard {
        // History given back says what the options were.
        if self.replay.is_some() && !self.replay_joined {
            return Heard::Told;
        }
        let options = said["configOptions"].as_array().cloned();
        let options = options.unwrap_or_default();
        if self.again.is_some() || (self.opening && !self.open) {
            self.again.get_or_insert_default().options = options;
            return Heard::Held;
        }
        if !self.open {
            return Heard::Told;
        }
        let again = self.changed_itself(world, id, options);
        match (self.chosen).next(&self.harness, &again.options, &again.settled) {
            Some(_) => Heard::Again(again),
            None => Heard::Told,
        }
    }

    /// The harness has other options with nobody setting any: a choice that stood is followed, and
    /// one it did not offer until now is to be set again.
    pub(super) fn changed_itself(
        &mut self,
        world: &mut World,
        id: &SessionId,
        options: Vec<Value>,
    ) -> Again {
        let settled = self.chosen.offered_in(&self.harness, &self.options);
        let was = self.chosen.clone();
        (self.chosen).follow(&self.harness, &self.options, &options);
        self.chosen.guess(&self.harness, &options);
        if self.chosen.owns_guess() || self.chosen != was {
            self.keep_choices(world, id);
        }
        Again { options, settled }
    }

    /// The store keeps what was chosen in the session; one that is gone with its connection has
    /// nothing to keep.
    pub(super) fn keep_choices(&self, world: &mut World, id: &SessionId) {
        if self.owner.is_some() {
            return;
        }
        let call = StoreCall::Mark {
            id: id.clone(),
            mark: Mark::Chose(self.chosen.to_keep().clone()),
        };
        world.store(call, machine::Waiting::Sessions(Waiting(Wait::Written)));
    }
}
