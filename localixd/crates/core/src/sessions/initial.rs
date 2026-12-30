//! `session/new`'s initial `configOptions` (unstable ACP v2, advertised under `session.options`):
//! applied in list order once the harness has made the session, "as if the Client had called
//! `session/set_config_option` for each entry after the session was set up", before the answer,
//! whose options are the values the session then has. An entry whose `configId` the session does
//! not have, whose `type` does not match, or whose value it does not offer is ignored, as ACP asks
//! of an agent; so is one the harness refuses. The daemon's picker (`model`, `<harness>/<model>`)
//! is set as the harness's own model option; a model of another harness is not offered here (the
//! session starts in the harness `_meta` picked) and is ignored. One a later entry changed (a model put
//! a level at its own default) is set again once all are set, as it would be for a client that set each. Each entry goes to the harness as
//! `session/set_config_option`, so a harness that has no initial values of its own takes them too.

use std::collections::{BTreeSet, VecDeque};

use localixd_contracts::ids::HarnessId;
use localixd_contracts::meta::SessionKind;
use localixd_contracts::store::Choice;
use serde_json::{Value, json};

use super::choices::{self, Chosen, Taken, after_set, choice_of};
use super::wait::InitialWait;
use super::{Sessions, Wait, Waiting, picker};
use crate::World;
use crate::effect::{Level, Log};
use crate::machine::{self, Caller};

/// A new session on its way: who asked, its harness, folder and MCP servers, and what it is for.
pub(super) type Making = (Caller, HarnessId, String, Value, SessionKind);

/// The initial values of a session being made: those still to set, and those its harness took, which
/// are choices as any other (`choices.rs`).
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct Initial {
    rest: VecDeque<Value>,
    chosen: Chosen,
    /// Those set again once all were set, a later one (a model) having changed them.
    again: BTreeSet<String>,
}

impl Initial {
    pub(super) fn of(entries: Vec<Value>) -> Self {
        Self {
            rest: entries.into(),
            ..Self::default()
        }
    }

    /// The next value to set in a session made with `options`.
    fn next(
        &mut self,
        world: &mut World,
        harness: &HarnessId,
        options: &Value,
    ) -> Option<(String, Choice)> {
        while let Some(entry) = self.rest.pop_front() {
            let set = applicable(harness, options, &entry);
            if set.is_some() {
                return set;
            }
            world.log(Log::new(Level::Debug, "session.initial_option_ignored"));
        }
        let options = options.as_array().map_or(&[][..], Vec::as_slice);
        let set = self.chosen.next(harness, options, &self.again)?;
        self.again.insert(set.0.clone());
        Some(set)
    }
}

impl Sessions {
    /// Applies the next initial value the session takes, or, with none left, goes on as any made
    /// session does (`made`).
    pub(super) fn apply_initial(
        world: &mut World,
        making: Making,
        made: Value,
        mut initial: Initial,
    ) {
        while let Some((config, choice)) = initial.next(world, &making.1, &made["configOptions"]) {
            let params = json!({ "sessionId": made["sessionId"], "configId": config, "type": choice.kind(), "value": choice.value() });
            let harness = making.1.clone();
            let waiting = Wait::Initial(Box::new(InitialWait {
                making: making.clone(),
                made: made.clone(),
                set: (config, choice),
                initial: initial.clone(),
            }));
            let waiting = machine::Waiting::Sessions(Waiting(waiting));
            match world.ask_harness(&harness, "session/set_config_option", params, waiting) {
                Ok(_) => return,
                Err(error) if !world.pool().ready(&harness) => {
                    return world.answer(making.0.conn, making.0.req, Err(error));
                }
                Err(_) => {}
            }
        }
        Self::made(world, making, made, initial.chosen);
    }

    /// The harness set an initial value, or refused it (ignored): the next one is applied.
    pub(super) fn initial_set(
        world: &mut World,
        waited: InitialWait,
        result: Result<Value, localixd_contracts::acp::Error>,
    ) {
        let InitialWait {
            making,
            mut made,
            set: (config, choice),
            mut initial,
        } = waited;
        match result {
            Ok(set) => {
                let before = made["configOptions"].as_array().cloned();
                let before = before.unwrap_or_default();
                let after = after_set(&before, &set, (&config, &choice));
                let taken = Taken {
                    config: &config,
                    choice,
                    before: &before,
                    after: &after,
                };
                initial.chosen.took(&making.1, taken);
                made["configOptions"] = after.into();
            }
            Err(error) if !world.pool().ready(&making.1) => {
                return world.answer(making.0.conn, making.0.req, Err(error));
            }
            Err(error) => world.log(
                Log::new(Level::Debug, "session.initial_option_refused")
                    .with("code", i32::from(error.code)),
            ),
        }
        Self::apply_initial(world, making, made, initial);
    }
}

/// The `session/set_config_option` an entry stands for in a session made with `options`: its
/// option and the value; none when the session would not take it.
fn applicable(harness: &HarnessId, options: &Value, entry: &Value) -> Option<(String, Choice)> {
    let options = options.as_array().map_or(&[][..], Vec::as_slice);
    let (config, value) = if entry["configId"] == picker::PICKER_ID
        && let Some(picked) = entry["value"].as_str()
    {
        let (of, model) = picker::split(picked);
        if of != harness.as_str() {
            return None;
        }
        let option = picker::model_option(options)?;
        (option["configId"].clone(), Value::from(model?))
    } else {
        (entry["configId"].clone(), entry["value"].clone())
    };
    let option = options.iter().find(|option| option["configId"] == config)?;
    let choice = match (option["type"].as_str()?, entry["type"].as_str()?) {
        ("select", "id") if choices::offered(option, &value) => choice_of(&value)?,
        ("boolean", "boolean") if value.is_boolean() => choice_of(&value)?,
        _ => return None,
    };
    Some((config.as_str()?.to_owned(), choice))
}

#[cfg(test)]
mod tests {
    use super::applicable;
    use localixd_contracts::ids::HarnessId;
    use localixd_contracts::store::Choice;
    use serde_json::json;

    fn options() -> serde_json::Value {
        json!([
            { "configId": "llm", "category": "model", "type": "select", "currentValue": "fast", "options": [{ "value": "fast", "name": "Fast" }, { "value": "deep", "name": "Deep" }] },
            { "configId": "plan", "type": "boolean", "currentValue": false },
        ])
    }

    #[test]
    fn the_picker_is_the_harnesss_model_and_what_it_does_not_offer_is_ignored() {
        let fake = HarnessId::try_from("fake".to_owned()).unwrap();
        let entry = |config: &str, kind: &str, value: serde_json::Value| json!({ "configId": config, "type": kind, "value": value });
        assert_eq!(
            applicable(&fake, &options(), &entry("model", "id", json!("fake/deep"))),
            Some(("llm".to_owned(), Choice::Id("deep".to_owned())))
        );
        assert_eq!(
            applicable(
                &fake,
                &options(),
                &entry("model", "id", json!("other/deep"))
            ),
            None
        );
        assert_eq!(
            applicable(&fake, &options(), &entry("model", "id", json!("fake"))),
            None
        );
        assert_eq!(
            applicable(&fake, &options(), &entry("llm", "id", json!("slow"))),
            None
        );
        assert_eq!(
            applicable(&fake, &options(), &entry("plan", "id", json!(true))),
            None
        );
        assert_eq!(
            applicable(&fake, &options(), &entry("plan", "boolean", json!(true))),
            Some(("plan".to_owned(), Choice::Boolean(true)))
        );
        assert_eq!(
            applicable(&fake, &options(), &entry("nothing", "id", json!("x"))),
            None
        );
    }
}
