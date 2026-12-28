//! What the machine's devices need before one can be made (`_ai.localix/screens/setup`), and what
//! is wrong with those there are (`_ai.localix/screens/mend`). A device of a system needs what is
//! not on every machine: an image, an emulator, the maker's own tools. The program that runs the
//! devices knows what is here and brings the rest, step by step; a client shows a person what
//! will come and how much of it, asks once, and then draws the steps as they are told. The same
//! steps, looked at again, say what has gone missing since.

use serde::{Deserialize, Serialize};

use crate::ext::screens::{ScreenId, ScreenOs};
use crate::wire::{Count, Meta, Open, Variant, present};

/// How far a step is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SetupState {
    /// Its turn has not come.
    Waiting,
    /// It is being done.
    Running,
    /// What it is for is here.
    Done,
    /// It waits for what only a person can do: `act` takes them there.
    Person,
    /// It was not done, and `said` tells why.
    Failed,
}

impl Variant for SetupState {}

/// What takes a person to what only they can do.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct SetupAct {
    /// The words of its button.
    pub label: String,
    /// The address it opens. None: it is `screens/setup` asked again, which brings up the
    /// system's own dialog on the machine.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// One step of what a system needs.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct SetupStep {
    /// Its name for a program, one among its system's.
    pub id: String,
    /// Its name for a person.
    pub name: String,
    /// How far it is.
    pub state: Open<SetupState>,
    /// How many bytes of it came, once some have.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub received: Option<Count>,
    /// How many bytes it downloads, where it downloads and that is known.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<Count>,
    /// What it does now, why it was not done, or what the person is to do, for a person.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub said: Option<String>,
    /// What takes the person there, when it waits for one.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub act: Option<SetupAct>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// Terms a person accepts before what they are for is brought.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct SetupLicense {
    /// What they are called.
    pub name: String,
    /// Where to read them.
    pub url: String,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// Everything the devices of one system need on this machine.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct ScreenSetup {
    /// The system.
    pub os: Open<ScreenOs>,
    /// Whether a device of it can be made with nothing more to bring.
    pub ready: bool,
    /// Whether it is being set up now, as a client asked.
    pub running: bool,
    /// How many bytes are still to come, over all the steps, where that is known.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub download: Option<Count>,
    /// The terms the person accepts by asking for it; none when there are none.
    pub licenses: Vec<SetupLicense>,
    /// The steps, in the order they are done.
    pub steps: Vec<SetupStep>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// What mends a problem.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScreenFix {
    /// The device stopped and started again, by `screens/mend`.
    Restart,
    /// What its system needs brought again, by `screens/setup`.
    Setup,
    /// A newer program, which comes with a newer daemon.
    Update,
}

impl Variant for ScreenFix {}

/// Something wrong with the machine's devices.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct ScreenProblem {
    /// Its name, the same at every look.
    pub id: String,
    /// The device it is about, where it is about one.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub device: Option<ScreenId>,
    /// The system it is about, as a device's `os` names it, where that is known.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub os: Option<String>,
    /// What is wrong, for a person.
    pub said: String,
    /// What mends it; none where nothing here would.
    #[serde(default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<Open<ScreenFix>>,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// The system `_ai.localix/screens/setup` sets up.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self", rename_all = "camelCase")]
pub struct ScreensSetupParams {
    /// The system.
    pub os: ScreenOs,
    /// Whether the person accepted its `licenses`. Without it a system that has any is refused.
    #[serde(default)]
    pub accept_licenses: bool,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

/// The problem `_ai.localix/screens/mend` mends.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
pub struct ScreensMendParams {
    /// The problem, by its `id`.
    pub problem: String,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

crate::wire::objects!(
    SetupAct,
    SetupStep,
    SetupLicense,
    ScreenSetup,
    ScreenProblem,
    ScreensSetupParams,
    ScreensMendParams,
);
