//! What a client asks of a session that waits for its opening: to watch it, a prompt, an option.

use localixd_contracts::access::DeviceGrant;
use localixd_contracts::stream::Cursor;
use serde_json::Value;

use super::book::Bounds;
use super::prompt::Prompt;
use crate::machine::Caller;

/// How a client opens a session: after its cursor, with the whole history or its newest part,
/// or from now on (ACP's resume without `replayFrom`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum How {
    /// No history: every update from now on, with the running turn from its start.
    Now,
    /// The whole history, or its newest part within the bounds (`_ai.localix/tail`).
    Start(Option<Bounds>),
    /// The updates after the cursor; when it cannot be resumed, the history (its tail if said).
    After(Cursor, Option<Bounds>),
}

impl How {
    /// The bounds of the newest part it asks for; none when it asks for the whole history or for
    /// no history.
    pub(crate) const fn tail(&self) -> Option<Bounds> {
        match self {
            Self::Start(tail) | Self::After(_, tail) => *tail,
            Self::Now => None,
        }
    }
}

/// A client's opening of a session (`session/resume`).
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Opened {
    /// Who asked.
    pub(crate) from: Caller,
    /// From where.
    pub(crate) how: How,
    /// The folder it asked with.
    pub(crate) cwd: String,
    /// The MCP servers it asked with.
    pub(crate) mcp: Value,
    /// It takes the history in the answer (`_ai.localix/page`, `page.rs`).
    pub(crate) page: bool,
    /// What its device may do now.
    pub(crate) grant: Option<DeviceGrant>,
}

/// What waits for the session's opening. Each a client asked for carries its device's grant, kept
/// as `access.toml` has it now ([`Work::regrant`]; none once the device is let in no more): the
/// work is decided on it as it is taken up, when the connection that asked may be gone.
#[derive(Debug, Clone, PartialEq)]
pub(crate) enum Work {
    /// A client opens it, answered with the session's state.
    Open(Opened),
    /// A prompt from a client not watching it yet, or of its queue: opened from now on, then put.
    Prompt(Prompt),
    /// An option set in a session its harness has not open now: opened, then set.
    Configure {
        /// Who asked.
        from: Caller,
        /// The request's params as sent.
        raw: Value,
        /// What its device may do now.
        grant: Option<DeviceGrant>,
    },
    /// Opened behind clients already answered from memory (`remembered.rs`): nobody waits for it.
    Behind {
        /// The folder its client asked with.
        cwd: String,
        /// The MCP servers its client asked with.
        mcp: Value,
        /// The session's state as its client was told it.
        told: Value,
    },
}

impl Work {
    /// Who waits for it.
    pub(crate) const fn from(&self) -> Option<Caller> {
        match self {
            Self::Open(Opened { from, .. }) | Self::Configure { from, .. } => Some(*from),
            Self::Prompt(prompt) => prompt.by.client(),
            Self::Behind { .. } => None,
        }
    }

    /// `access.toml` holds `grants` now: the work keeps its device's, or none when it is not
    /// among them.
    pub(crate) fn regrant(&mut self, grants: &[DeviceGrant]) {
        if let Self::Open(Opened { grant, .. })
        | Self::Prompt(Prompt { grant, .. })
        | Self::Configure { grant, .. } = self
        {
            *grant = grant.take().and_then(|had| {
                let now = grants.iter().find(|now| now.device == had.device);
                now.cloned()
            });
        }
    }
}
