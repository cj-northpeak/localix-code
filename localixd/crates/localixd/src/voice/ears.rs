//! What hears a voice, chosen when the daemon is built: `localixd-voice` with the feature `voice`,
//! nothing without it. A test gives its own in its place ([`super::Voice::start`]).

use std::path::Path;

use localixd_contracts::hearing::{Hearing, Said};

use super::Lines;

/// Where what is said of a voice goes: called on a thread that may wait, never on the runtime's.
pub type Say = Box<dyn Fn(Said) + Send + Sync>;

/// What hears, made.
pub struct Ears {
    /// The port.
    pub hearing: Box<dyn Hearing>,
    /// Whether this machine records a voice itself.
    pub microphone: bool,
}

impl std::fmt::Debug for Ears {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(formatter, "Ears(microphone: {})", self.microphone)
    }
}

/// This build's own, over the models in `folder`; why a voice fell is a line of `log`.
#[cfg(feature = "voice")]
#[must_use]
pub fn ears(folder: &Path, say: Say, log: Lines) -> Option<Ears> {
    use localixd_core::{Level, Log};

    let trouble = move |why| log.write(&Log::new(Level::Warn, "voice.fell").with("why", why));
    Some(Ears {
        hearing: Box::new(localixd_voice::Voices::new(folder.to_owned(), say, trouble)),
        microphone: localixd_voice::records(),
    })
}

/// None: this daemon was built without hearing.
#[cfg(not(feature = "voice"))]
#[must_use]
pub fn ears(_: &Path, _: Say, _: Lines) -> Option<Ears> {
    None
}
