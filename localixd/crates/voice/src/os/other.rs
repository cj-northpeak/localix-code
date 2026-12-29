//! A system the daemon records nothing on.

use std::sync::mpsc::SyncSender;

use localixd_contracts::ext::voice::VoiceEnd;

use super::{Microphone, OnFall};
use crate::hearing::Part;

/// Never made.
pub(crate) enum NoRecording {}

impl Microphone for NoRecording {
    fn present() -> bool {
        false
    }

    fn open(_: SyncSender<Part>, _: impl OnFall) -> Result<Self, VoiceEnd> {
        Err(VoiceEnd::NoMicrophone)
    }
}
