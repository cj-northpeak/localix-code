//! The store's record of a session to open, or whose options a client asked, and what goes on once
//! it is read. Of a session made before the daemon kept choices the store says that nothing was
//! recorded, which is not the same as nothing chosen: then it is asked too what the person chose last
//! in that harness, and the session's level is guessed from that (`choices.rs`, `Chosen::guess`).

use localixd_contracts::ids::SessionId;
use localixd_contracts::store::{Choices, SessionRecord};

use super::asked::Work;
use super::choices::Chosen;
use super::{Sessions, Wait, Waiting};
use crate::World;
use crate::effect::{Level, Log, StoreCall};
use crate::input::StoreAnswer;
use crate::machine::{self, Caller, Reply};

/// What a session's record is read for.
#[derive(Debug, Clone, PartialEq)]
pub(super) enum ReadFor {
    /// The session is opened, for `work` (`open.rs`).
    Open { id: SessionId, work: Box<Work> },
    /// A client asked its options (`options_of.rs`).
    Options { from: Caller, id: SessionId },
}

impl ReadFor {
    /// Who waits for it, when a client does.
    pub(super) fn caller(&self) -> Option<Caller> {
        match self {
            Self::Open { work, .. } => work.from(),
            Self::Options { from, .. } => Some(*from),
        }
    }

    /// The record is read, or the store has none: what it was read for goes on.
    fn go_on(self, sessions: &mut Sessions, world: &mut World, record: Option<Read>) {
        match self {
            Self::Open { id, work } => sessions.found(world, id, *work, record),
            Self::Options { from, id } => sessions.options_of_record(world, from, &id, record),
        }
    }
}

/// A session's record, and what was chosen in it.
pub(super) type Read = (SessionRecord, Chosen);

/// The store answered for a session's record, or for what was chosen last; any other answer is
/// handed back.
pub(super) fn answered(
    sessions: &mut Sessions,
    world: &mut World,
    (wait, reply): (Wait, Reply),
) -> Option<(Wait, Reply)> {
    match (wait, reply) {
        (Wait::Record(read), Reply::Store(StoreAnswer::Record(Some(record))))
            if record.choices.is_none() =>
        {
            let call = StoreCall::LastChosen(record.harness.clone());
            let waiting = Waiting(Wait::LastChosen { read, record });
            world.store(call, machine::Waiting::Sessions(waiting));
        }
        (Wait::Record(read), Reply::Store(StoreAnswer::Record(record))) => {
            let record = record.map(|record| with_choices(*record, Choices::new()));
            read.go_on(sessions, world, record);
        }
        (Wait::LastChosen { read, record }, Reply::Store(answer)) => {
            let last = if let StoreAnswer::Choices(last) = answer {
                last
            } else {
                // The session is opened all the same, at its harness's own level.
                let log = Log::new(Level::Warn, "session.last_chosen_unread");
                world.log(log.with("error", answer.why()));
                Choices::new()
            };
            read.go_on(sessions, world, Some(with_choices(*record, last)));
        }
        other => return Some(other),
    }
    None
}

fn with_choices(mut record: SessionRecord, last: Choices) -> Read {
    let chosen = Chosen::recorded(record.choices.take(), (&record.harness, last));
    (record, chosen)
}
