//! What a person chose among a session's options, as the store keeps it with the session: each
//! option by the harness's own id of it, for each harness the session was in, since an option of one
//! means nothing to another. The daemon sets them again when the harness opens the session anew.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ids::HarnessId;

/// The most options of one harness whose choices are kept for a session (S6).
pub const CHOICES_MOST: usize = 64;

/// The most bytes of an option's id, and of a value, that is kept (S6).
pub const CHOICE_BYTES: usize = 1024;

/// The most sessions read to tell what the person chose last in a harness (S6).
pub const CHOSEN_READ: usize = 1000;

/// A value chosen, as `session/set_config_option` carries it: one a select offers, or a switch.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", content = "value", rename_all = "lowercase")]
pub enum Choice {
    /// A select's value, by its id.
    Id(String),
    /// A switch, on or off.
    Boolean(bool),
}

impl Choice {
    /// The type `session/set_config_option` names it by.
    #[must_use]
    pub const fn kind(&self) -> &'static str {
        match self {
            Self::Id(_) => "id",
            Self::Boolean(_) => "boolean",
        }
    }

    /// The value itself.
    #[must_use]
    pub fn value(&self) -> Value {
        match self {
            Self::Id(value) => value.as_str().into(),
            Self::Boolean(on) => (*on).into(),
        }
    }
}

/// What was chosen in one harness, by the option's id.
pub type Choices = BTreeMap<String, Choice>;

/// What was chosen in a session, by harness.
pub type SessionChoices = BTreeMap<HarnessId, Choices>;
