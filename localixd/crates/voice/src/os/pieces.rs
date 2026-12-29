//! What a microphone gives, on the system's thread that may not wait, made into a voice's parts: its
//! own rate brought to 16 kHz and cut into tenths of a second. As the microphone is let go the last
//! piece goes too, however short, for a short last word may be in it.

use std::sync::mpsc::{SyncSender, TrySendError};

use localixd_contracts::ext::voice::VoiceEnd;

use super::OnFall;
use super::resample::Resample;
use crate::hearing::Part;

/// Samples in one part: a tenth of a second, as a client sends its own.
const PART: usize = 1_600;

/// The way from a microphone to its voice; dropped, it says the last of what it heard.
pub(super) struct Pieces<F: OnFall> {
    resample: Resample,
    /// What is no whole part yet.
    held: Vec<f32>,
    to: SyncSender<Part>,
    fell: F,
}

impl<F: OnFall> Pieces<F> {
    /// Of a microphone that gives `rate` samples a second, to `to`; `fell` is told when nobody takes
    /// them.
    pub(super) fn new(rate: u32, to: SyncSender<Part>, fell: F) -> Self {
        Self {
            resample: Resample::new(rate),
            held: Vec::with_capacity(2 * PART),
            to,
            fell,
        }
    }

    /// The next samples of the microphone.
    pub(super) fn hear(&mut self, sound: impl Iterator<Item = f32>) {
        self.resample.push(sound, &mut self.held);
        while self.held.len() >= PART {
            let part = self.held.drain(..PART).collect();
            self.give(part);
        }
    }

    /// A voice that takes no more for the whole of its line stands still, and is ended.
    fn give(&self, part: Vec<f32>) {
        if let Err(TrySendError::Full(_)) = self.to.try_send(Part::Sound(part)) {
            (self.fell)(VoiceEnd::Broken);
        }
    }
}

impl<F: OnFall> Drop for Pieces<F> {
    fn drop(&mut self) {
        self.resample.end(&mut self.held);
        let last = std::mem::take(&mut self.held);
        if !last.is_empty() {
            self.give(last);
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::sync_channel;

    use super::*;

    #[test]
    fn a_microphone_let_go_gives_all_it_heard_to_the_last_sample() {
        for (rate, heard, whole) in [(16_000, 2_390, 2_390), (48_000, 7_170, 2_390)] {
            let (to, parts) = sync_channel(16);
            let mut pieces = Pieces::new(rate, to, |_| {});
            for sound in vec![0.5; heard].chunks(512) {
                pieces.hear(sound.iter().copied());
            }
            drop(pieces);
            let parts = parts.iter().map(|part| match part {
                Part::Sound(sound) => sound.len(),
                Part::Finish => 0,
            });
            let parts: Vec<usize> = parts.collect();
            assert_eq!(parts.iter().sum::<usize>(), whole, "{rate}: {parts:?}");
            assert_eq!(parts.first(), Some(&PART), "a tenth of a second at a time");
        }
    }
}
