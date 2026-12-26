//! How much and how long: every bound of the crate, each in this one place.

use std::time::Duration;

/// Two texts are compared word by word up to so many pairs of words.
pub(crate) const COMPARED: usize = 8_000_000;

/// How many replies are offered, and the same in a word, for the prompts.
pub(crate) const REPLIES: usize = 3;
pub(crate) const REPLIES_WORD: &str = "three";
/// So many words that are the end of the text itself are no chance: what goes on after it has begun by repeating it.
pub(crate) const REPEATED: usize = 3;

/// Longer than this the person has gone on.
pub(crate) const PATIENCE: Duration = Duration::from_secs(60);
/// How long an agent may look before it replies: then it is to say what it can from what it has.
pub(crate) const LOOKS: Duration = Duration::from_secs(if cfg!(test) { 2 } else { 45 });
/// How long localixd and an agent have to start.
pub(crate) const STARTS: Duration = Duration::from_secs(if cfg!(test) { 4 } else { 45 });
/// A session begun ahead that is not there by then may be a hung localixd's: another is begun beside it.
pub(crate) const JOINS: Duration = Duration::from_secs(if cfg!(test) { 2 } else { 10 });
/// How long an agent that is stopped has to stop: then its session is let go.
pub(crate) const STOPS: Duration = Duration::from_secs(3);
/// What is open rests for so long before sessions are begun for it: a person goes through chats faster.
pub(crate) const RESTS: Duration = Duration::from_millis(if cfg!(test) { 200 } else { 1000 });
/// The answers of the card whose sessions are held, to be changed: each a process too.
pub(crate) const CARD: usize = 4;
