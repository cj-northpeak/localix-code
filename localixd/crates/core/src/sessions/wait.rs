//! What each of the sessions' requests waits for: the rest of it once a harness, the store or a
//! client answers (`replies.rs` says where each answer goes).

use localixd_contracts::ids::{HarnessId, SessionId};
use localixd_contracts::meta::SessionKind;
use localixd_contracts::store::{Choice, SessionRecord};
use serde_json::Value;

use super::Waiting;
use super::choices::Chosen;
use super::folder::Then;
use super::unrecorded::ReadFor;
use crate::ConnId;
use crate::machine::Caller;

impl Waiting {
    /// The client a call passed to a harness under its session was made for (`passed.rs`).
    pub(crate) const fn passed_for(&self) -> Option<Caller> {
        if let Wait::Passed { from } = &self.0 {
            Some(*from)
        } else {
            None
        }
    }

    /// Whether this harness wait already manages its own `S6` deadline (`opening.rs` or
    /// `learning.rs`) or starts a turn (`Prompted`), so the pool's non-turn ask deadline is not
    /// armed beside it.
    pub(crate) const fn has_own_deadline(&self) -> bool {
        matches!(
            self.0,
            Wait::Resumed { .. }
                | Wait::Read { .. }
                | Wait::Remade { .. }
                | Wait::Learned { .. }
                | Wait::Prompted(_)
        )
    }
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct MadeWait {
    pub(super) from: Caller,
    pub(super) harness: HarnessId,
    pub(super) cwd: String,
    pub(super) mcp: Value,
    pub(super) initial: Vec<Value>,
    pub(super) kind: SessionKind,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct InitialWait {
    pub(super) making: super::initial::Making,
    pub(super) made: Value,
    /// The value being set.
    pub(super) set: (String, Choice),
    pub(super) initial: super::initial::Initial,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct ConfiguredWait {
    pub(super) from: Caller,
    pub(super) id: SessionId,
    pub(super) config: String,
    pub(super) choice: Choice,
    /// The session waits for it, as other choices may have to be set again after (`again.rs`).
    pub(super) holds: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct StoredWait {
    pub(super) from: Caller,
    pub(super) harness: HarnessId,
    pub(super) harness_session: String,
    pub(super) cwd: String,
    /// What the client chose for it (`initial.rs`).
    pub(super) chosen: Chosen,
    pub(super) answer: Value,
    pub(super) mcp: Value,
    pub(super) kind: SessionKind,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct PromptedWait {
    pub(super) by: super::prompt::By,
    pub(super) id: SessionId,
    pub(super) key: String,
    pub(super) keyed: bool,
    pub(super) fresh: bool,
    pub(super) prompt: Value,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct MovedWait {
    pub(super) from: Caller,
    pub(super) id: SessionId,
    pub(super) harness: HarnessId,
    pub(super) model: Option<String>,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct MoveSetWait {
    pub(super) from: Caller,
    pub(super) id: SessionId,
    pub(super) harness: HarnessId,
    pub(super) theirs: String,
    pub(super) made: Value,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct DeletedWait {
    pub(super) from: Caller,
    pub(super) id: SessionId,
    pub(super) harness: HarnessId,
    pub(super) harness_session: String,
    pub(super) cwd: String,
    /// It was an application's own dialog as it was asked.
    pub(super) aside: bool,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) struct SparedWait {
    pub(super) harness: HarnessId,
    pub(super) cwd: String,
    pub(super) mcp: Value,
}

#[derive(Debug, Clone, PartialEq)]
pub(super) enum Wait {
    /// The harness's answer to `session/new`; `initial` the client's initial option values,
    /// applied once it answers (`initial.rs`).
    Made(Box<MadeWait>),
    /// The harness's answer to one initial value set in a new session (`made` its answer to
    /// `session/new` so far).
    Initial(Box<InitialWait>),
    /// The store's id for the harness's new session.
    Stored(Box<StoredWait>),
    /// The store's record of a session to open, or whose options a client asked (`unrecorded.rs`).
    Record(ReadFor),
    /// What was chosen last in the harness of the session `record` is of, where nothing was recorded
    /// in it.
    LastChosen {
        read: ReadFor,
        record: Box<SessionRecord>,
    },
    /// The harness's answer to `session/resume`.
    Resumed { id: SessionId, replay: bool },
    /// The end of the history it was asked to read back (`read_back.rs`).
    Read { id: SessionId },
    /// The harness's answer to `session/prompt`.
    Prompted(Box<PromptedWait>),
    /// The harness's answer to `session/close`; the client's close is answered with it. `id` a
    /// session of the daemon's list, none for a spare or one moved away.
    Closed {
        from: Option<Caller>,
        id: Option<SessionId>,
    },
    /// The session's file printed before its harness lets it go (`let_go.rs`).
    LetGo {
        id: SessionId,
        then: super::let_go::LetGo,
    },
    /// The harness's answer to `session/set_config_option`.
    Configured(Box<ConfiguredWait>),
    /// The new harness's answer to `session/new` for a session moving to it (`moves.rs`).
    Moved(Box<MovedWait>),
    /// That harness's answer to `session/set_config_option` of the chosen model in its new session
    /// `theirs` (`made` its answer to `session/new`), before the session moves.
    MoveSet(Box<MoveSetWait>),
    /// The harness's answer to `session/new` for a session with no turn it no longer found
    /// (`remade.rs`).
    Remade {
        id: SessionId,
        harness: HarnessId,
        replay: bool,
    },
    /// The harness's answer to `session/set_config_option` of a choice set again (`again.rs`).
    Again(Box<super::again::AgainWait>),
    /// The store's record of a session to delete, and whether it is an application's own dialog.
    Deleting {
        from: Caller,
        id: SessionId,
        aside: bool,
    },
    /// The harness's answer to `session/delete`.
    Deleted(Box<DeletedWait>),
    /// A system session's harness was asked to delete it (`system.rs`).
    Cleared(Box<super::system::Leftover>),
    /// The harness's answer to what a client asked of one of its calls or terminals
    /// (`passed.rs`), passed back as it came.
    Passed { from: Caller },
    /// The harness's answer to `session/options` for a new session there (`options_of.rs`).
    Optioned {
        from: Caller,
        harness: HarnessId,
        cwd: String,
    },
    /// The harness's answer to what a session of it would offer, asked before any session
    /// (`learning.rs`): `session/options`, or a trial `session/new` when `trial`.
    Learned { harness: HarnessId, trial: bool },
    /// The harness's answer to a spare's `session/new` in `cwd` with the MCP servers `mcp`
    /// (`spare.rs`).
    Spared(Box<SparedWait>),
    /// The store wrote what the sessions told it; nothing waits.
    Written,
    /// The machine's read of a new or opened session's folder.
    Folder { from: Caller, then: Then },
    /// A client's answer to a question put to it.
    Answer { ask: u64, conn: ConnId },
    /// A client's answer to a question tied to a request made for it (`tied.rs`).
    Tied { number: u64 },
    /// A session file's print, or the file found, once the daemon's own work in it went quiet
    /// (`outside.rs`).
    Settled { id: SessionId },
    /// A session file's print at use: what is queued for the session waits for it.
    Checked { id: SessionId },
}
