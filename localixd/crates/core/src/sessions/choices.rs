//! What the person chose among a session's options, and what of it is to be set again. The harness
//! keeps a session's history but not its options: opened again, a session has the harness's own
//! defaults. So the daemon remembers each option a person set (`session/set_config_option`, the
//! initial `configOptions` of `session/new`), once the harness took it, for each harness the session
//! was in, and the store keeps it with the session (D5). No option is known here by name; the
//! harness's model alone is told from the others (`picker::model_option`), for it decides which the
//! others are and what they offer.
//!
//! - A choice the harness offers and has otherwise as it opens the session, or once another model
//!   was set, is set again (`again.rs`).
//! - A choice it does not offer now (a level the model has not) stays remembered, and is set again
//!   once it is offered.
//! - Where the harness changes an option itself while it has the session open, or another option's
//!   setting changes it, the choice of that option is what it is now ([`Chosen::follow`]).
//!
//! A pure model, over the options as the harness says them; who asks and who is told is `again.rs`'s.

use std::collections::BTreeSet;

use localixd_contracts::ids::HarnessId;
use localixd_contracts::store::{CHOICE_BYTES, CHOICES_MOST, Choice, SessionChoices};
use serde_json::Value;

use super::picker::model_option;

/// What was chosen in a session.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct Chosen(SessionChoices);

/// One option set and what the harness then said: its options before and after.
pub(super) struct Taken<'a> {
    pub(super) config: &'a str,
    pub(super) choice: Choice,
    pub(super) before: &'a [Value],
    pub(super) after: &'a [Value],
}

impl Chosen {
    /// What the store kept.
    pub(super) const fn kept(kept: SessionChoices) -> Self {
        Self(kept)
    }

    /// What the store is to keep.
    pub(super) const fn to_keep(&self) -> &SessionChoices {
        &self.0
    }

    fn of(&self, harness: &HarnessId) -> impl Iterator<Item = (&String, &Choice)> {
        self.0.get(harness).into_iter().flatten()
    }

    /// The harness took an option set for a person, or set again for them: the choice is what it now
    /// says the option is, else what was asked. What the setting changed besides is followed, but for
    /// a model's: the others are the person's still.
    pub(super) fn took(&mut self, harness: &HarnessId, taken: Taken<'_>) {
        let Taken {
            config,
            choice,
            before,
            after,
        } = taken;
        if !is_model(after, config) {
            self.follow(harness, before, after);
        }
        let now = option_of(after, config).and_then(current);
        self.remember(harness, config, now.unwrap_or(choice));
    }

    /// One too long to keep, or past the most kept, is not remembered, nor is what was before it.
    fn remember(&mut self, harness: &HarnessId, config: &str, choice: Choice) {
        self.forget(harness, config);
        let bytes = match &choice {
            Choice::Id(value) => value.len(),
            Choice::Boolean(_) => 0,
        };
        let room = self.of(harness).count() < CHOICES_MOST;
        if room && config.len() <= CHOICE_BYTES && bytes <= CHOICE_BYTES {
            let chosen = self.0.entry(harness.clone()).or_default();
            chosen.insert(config.to_owned(), choice);
        }
    }

    /// The choice is not set again: the harness refused it.
    pub(super) fn forget(&mut self, harness: &HarnessId, config: &str) {
        if let Some(chosen) = self.0.get_mut(harness) {
            chosen.remove(config);
        }
        self.0.retain(|_, chosen| !chosen.is_empty());
    }

    /// The options went from `before` to `after` with no choice of a person's in it: a choice that
    /// stood and is still offered is what its option is now.
    pub(super) fn follow(&mut self, harness: &HarnessId, before: &[Value], after: &[Value]) {
        let Some(chosen) = self.0.get_mut(harness) else {
            return;
        };
        for (config, choice) in chosen {
            let stood = option_of(before, config).and_then(current).as_ref() == Some(choice);
            let now = option_of(after, config).filter(|option| offers(option, choice));
            if stood && let Some(now) = now.and_then(current) {
                *choice = now;
            }
        }
    }

    /// The options whose choice `options` offers: not to be set again where nothing of it is new.
    pub(super) fn offered_in(&self, harness: &HarnessId, options: &[Value]) -> BTreeSet<String> {
        self.of(harness)
            .filter(|(config, choice)| {
                option_of(options, config).is_some_and(|option| offers(option, choice))
            })
            .map(|(config, _)| config.clone())
            .collect()
    }

    /// The next choice to set again: one `options` offers and has otherwise, not among the `settled`;
    /// the model's before any other, as it decides what they offer.
    pub(super) fn next(
        &self,
        harness: &HarnessId,
        options: &[Value],
        settled: &BTreeSet<String>,
    ) -> Option<(String, Choice)> {
        self.of(harness)
            .filter(|(config, _)| !settled.contains(*config))
            .filter(|(config, choice)| {
                option_of(options, config).is_some_and(|option| {
                    offers(option, choice) && current(option).as_ref() != Some(*choice)
                })
            })
            .min_by_key(|(config, _)| !is_model(options, config))
            .map(|(config, choice)| (config.clone(), choice.clone()))
    }

    /// `options` as the session is to have them: each choice they offer in place.
    pub(super) fn over(&self, harness: &HarnessId, options: &[Value]) -> Vec<Value> {
        let mut options = options.to_vec();
        for (config, choice) in self.of(harness) {
            let its = options.iter_mut().find(|one| one["configId"] == **config);
            if let Some(option) = its
                && offers(option, choice)
            {
                option["currentValue"] = choice.value();
            }
        }
        options
    }
}

/// A value as `session/set_config_option` carries it; none for one of no kind known.
pub(super) fn choice_of(value: &Value) -> Option<Choice> {
    match value {
        Value::String(value) => Some(Choice::Id(value.clone())),
        Value::Bool(on) => Some(Choice::Boolean(*on)),
        Value::Null | Value::Number(_) | Value::Array(_) | Value::Object(_) => None,
    }
}

/// The options once `config` was set to `choice`: as the harness's `answer` says, else, where it
/// says none, `before` with that one changed.
pub(super) fn after_set(
    before: &[Value],
    answer: &Value,
    (config, choice): (&str, &Choice),
) -> Vec<Value> {
    if let Some(options) = answer["configOptions"].as_array() {
        return options.clone();
    }
    let mut options = before.to_vec();
    if let Some(option) = options.iter_mut().find(|one| one["configId"] == *config) {
        option["currentValue"] = choice.value();
    }
    options
}

/// Whether `config` is the harness's own model option.
pub(super) fn is_model(options: &[Value], config: &str) -> bool {
    model_option(options).is_some_and(|option| option["configId"] == *config)
}

fn option_of<'a>(options: &'a [Value], config: &str) -> Option<&'a Value> {
    options.iter().find(|option| option["configId"] == *config)
}

/// What an option is now.
fn current(option: &Value) -> Option<Choice> {
    choice_of(&option["currentValue"])
}

/// Whether an option can be `choice`.
fn offers(option: &Value, choice: &Choice) -> bool {
    match choice {
        Choice::Id(_) => option["type"] == "select" && offered(option, &choice.value()),
        Choice::Boolean(_) => option["type"] == "boolean",
    }
}

/// Whether a select offers `value`, its values flat or in groups.
pub(super) fn offered(select: &Value, value: &Value) -> bool {
    entries(select).any(|entry| entry["value"] == *value)
}

/// The values a select offers, in order, its groups flattened.
pub(super) fn values(select: &Value) -> Vec<Value> {
    entries(select)
        .map(|entry| entry["value"].clone())
        .collect()
}

/// A select's entries, its groups flattened.
fn entries(select: &Value) -> impl Iterator<Item = &Value> {
    select["options"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|entry| match entry["options"].as_array() {
            Some(group) => group.iter().collect::<Vec<_>>(),
            None => vec![entry],
        })
}
