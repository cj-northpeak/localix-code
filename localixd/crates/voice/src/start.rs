//! The sound a voice begins with, held until its language is known: how much of it is kept, when a
//! pause ends a short one, and whether the microphone gives any sound at all.

use localixd_contracts::ext::voice::VoiceEnd;

use crate::fault::Fell;

/// Samples in a second of what the models hear.
pub(crate) const SECOND: usize = 16_000;
/// Silence that ends a start too short for that: an answer is often one word.
const PAUSE: usize = 2 * SECOND / 5;
/// Silence a short start begins with.
const BEFORE: usize = SECOND / 2;
/// Sound held at most while nobody speaks: what is older than this is no start of a sentence.
pub(crate) const HELD: usize = 30 * SECOND;
/// Of a start nobody has spoken in, this much: who waits for a word for minutes looks through no more
/// sound for it each time.
const QUIET: usize = 2 * SECOND;
/// A microphone the system keeps silent gives exact zeros; a real one never does for this long.
const REFUSED: usize = SECOND;

/// What a voice began with.
pub(crate) struct Start {
    /// Its sound, kept until the language is sure.
    pub(crate) sound: Vec<f32>,
    pub(crate) sure: bool,
    /// Nothing comes after it.
    pub(crate) finishing: bool,
    /// How much speech was in it when there was last more, and how much sound had come by then.
    speech: (usize, usize),
    /// Where the speech began.
    begins: usize,
    /// The exact zeros this machine's microphone began with; none once it gave a sound, or for a
    /// voice its client records.
    zeros: Option<usize>,
}

impl Start {
    /// `sure`: its language is known; `recorded`: by this machine's own microphone.
    pub(crate) fn new(sure: bool, recorded: bool) -> Self {
        Self {
            sound: Vec::new(),
            sure,
            finishing: false,
            speech: (0, 0),
            begins: 0,
            zeros: recorded.then_some(0),
        }
    }

    /// What was in it was no word: it begins again.
    pub(crate) fn anew(&mut self) {
        self.sound.clear();
        (self.speech, self.begins) = ((0, 0), 0);
    }

    pub(crate) fn hold(&mut self, sound: &[f32]) -> Result<(), Fell> {
        self.refused(sound)?;
        self.sound.extend_from_slice(sound);
        let old = self.sound.len().saturating_sub(HELD);
        self.sound.drain(..old);
        Ok(())
    }

    /// Whether somebody has spoken, `speech` of it all, and is silent now.
    pub(crate) const fn paused(&mut self, speech: usize) -> bool {
        if self.speech.0 == 0 {
            self.begins = self.sound.len().saturating_sub(speech);
        }
        if speech > self.speech.0 {
            self.speech = (speech, self.sound.len());
        }
        self.speech.0 > 0 && self.sound.len() >= self.speech.1 + PAUSE
    }

    /// Lets go of sound nobody has spoken in, but for what a word may have begun in.
    pub(crate) fn rest(&mut self) {
        if self.speech.0 == 0 {
            let old = self.sound.len().saturating_sub(QUIET);
            self.sound.drain(..old);
        }
    }

    /// Leaves of the silence before a short start as much as the recogniser needs to hear one word:
    /// with less it mostly hears nothing, and what is missing is added.
    pub(crate) fn short(&mut self) {
        let old = self.begins.saturating_sub(BEFORE);
        self.sound.drain(..old);
        let missing = BEFORE.saturating_sub(self.begins);
        self.sound.splice(..0, std::iter::repeat_n(0.0, missing));
    }

    /// Fails where the system lets the microphone be opened and gives nothing of it.
    pub(crate) fn refused(&mut self, sound: &[f32]) -> Result<(), Fell> {
        let Some(zeros) = self.zeros else {
            return Ok(());
        };
        let silent = sound.iter().all(|sample| *sample == 0.0);
        self.zeros = silent.then_some(zeros + sound.len());
        if silent && zeros + sound.len() >= REFUSED {
            return Err(VoiceEnd::MicrophoneRefused.into());
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_microphone_that_gives_exact_zeros_for_a_second_is_refused() {
        let (silence, sound) = (vec![0.0; SECOND / 2], [0.0, 1e-5]);
        let mut refused = Start::new(false, true);
        assert_eq!(refused.refused(&silence), Ok(()));
        let why = refused.refused(&silence).unwrap_err().why;
        assert_eq!(why, VoiceEnd::MicrophoneRefused);
        // One that gave a sound is a quiet room after, and a client's silence is its own.
        let mut quiet = Start::new(false, true);
        assert_eq!(quiet.refused(&sound), Ok(()));
        let mut client = Start::new(false, false);
        for _ in 0..4 {
            assert_eq!(quiet.refused(&silence), Ok(()));
            assert_eq!(client.refused(&silence), Ok(()));
        }
    }

    #[test]
    fn a_short_start_is_over_once_the_silence_after_it_is_a_pause() {
        let mut start = Start::new(false, false);
        let mut paused = |sound, speech| {
            start.hold(&vec![0.1; sound]).unwrap();
            start.paused(speech)
        };
        assert!(!paused(5 * SECOND, 0), "nobody has spoken");
        assert!(!paused(SECOND / 4, SECOND / 4));
        assert!(!paused(PAUSE - 1, SECOND / 4));
        assert!(!paused(SECOND / 4, SECOND / 2), "they go on");
        assert!(paused(PAUSE, SECOND / 2));
        start.short();
        assert_eq!(start.sound.len(), BEFORE + SECOND / 2 + 2 * PAUSE - 1);
    }

    #[test]
    fn little_is_held_until_somebody_speaks_and_then_all_of_it() {
        let mut start = Start::new(false, false);
        for _ in 0..20 {
            start.hold(&vec![0.0; SECOND]).unwrap();
            assert!(!start.paused(0));
            start.rest();
        }
        assert_eq!(start.sound.len(), QUIET);
        for spoken in 1..=4 {
            start.hold(&vec![0.1; SECOND]).unwrap();
            start.paused(spoken * SECOND);
            start.rest();
        }
        assert_eq!(start.sound.len(), QUIET + 4 * SECOND);
    }
}
