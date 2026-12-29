//! This machine's microphone as a port (AGENTS.md R6): opened while a voice is recorded here and
//! let go as it is dropped. A Mac has one; on other systems the client records.

use std::sync::mpsc::SyncSender;

use localixd_contracts::ext::voice::VoiceEnd;

use crate::hearing::Part;

#[cfg(target_os = "macos")]
mod macos;
#[cfg(not(target_os = "macos"))]
mod other;
#[cfg(any(target_os = "macos", test))]
mod pieces;
#[cfg(any(target_os = "macos", test))]
mod resample;

/// This system's microphone.
#[cfg(target_os = "macos")]
pub(crate) type Native = macos::Recording;
/// This system's microphone.
#[cfg(not(target_os = "macos"))]
pub(crate) type Native = other::NoRecording;

/// Told, on a thread that may not wait, why a voice cannot go on.
pub(crate) trait OnFall: Fn(VoiceEnd) + Clone + Send + 'static {}

impl<F: Fn(VoiceEnd) + Clone + Send + 'static> OnFall for F {}

/// A microphone while it is open.
pub(crate) trait Microphone: Sized {
    /// Whether there is one; nothing is opened.
    fn present() -> bool;

    /// Opens the one the person chose: what it hears goes to `to`, 16 kHz, the last of it as it is
    /// dropped, and `fell` is told when it cannot go on.
    ///
    /// # Errors
    /// Why there is nothing to record with.
    fn open(to: SyncSender<Part>, fell: impl OnFall) -> Result<Self, VoiceEnd>;
}
