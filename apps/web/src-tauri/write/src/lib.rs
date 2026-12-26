//! What Localix Code asks a model about a text of any app, and what it takes of the answer: the text put right,
//! translated or gone on with, or replies to the window it is typed in. The model is reached through the person's
//! localixd, in sessions that are in no list and in which the agent may change nothing.
//!
//! [`Write`] is all of it: made as the person turns the feature on, dropped as they turn it off, with nothing running
//! before and nothing left after. Which module may know which is in the table `layers`.

mod answer;
mod contract;
mod daemon;
mod diff;
mod limits;
mod live;
mod place;
#[cfg(all(test, unix))]
mod stand;
mod talks;
mod task;
mod words;
mod write;

pub use contract::{Event, Now, Work};
pub use daemon::Daemon;
pub use diff::Piece;
pub use write::Write;
