//! A voice heard on this machine (`docs/protocol.md`, "`_ai.localix/voice/*`"): the port
//! [`Hearing`](localixd_contracts::hearing::Hearing) carried out by [`Voices`], over the models in
//! the daemon's folder `voice/`. The one crate that knows the recogniser (`tinyasr`) and, on a Mac,
//! the microphone (`cpal`, in `os`).
//!
//! The recogniser works for tenths of a second at a time, so each voice is heard on a thread of its
//! own, never on the shell's nor a worker of the runtime's (`voices.rs`). A voice's start is held
//! until its language is known (`hearing.rs`); a model is read by the first voice that needs it and
//! shared by the others until they are let go (`models.rs`). A panic ends its voice alone, and what
//! it would have printed is never written, for it may hold the person's words (`fault.rs`, S7).

mod fault;
mod hearing;
mod models;
mod os;
mod short;
mod speech;
mod start;
mod voices;
mod words;

pub use voices::Voices;

/// Whether this machine can record a voice itself: a Mac with a microphone. Asking opens nothing.
#[must_use]
pub fn records() -> bool {
    <os::Native as os::Microphone>::present()
}
