//! One voice from its first sound to its final words. The recogniser hears in one language, so the
//! start is held until enough speech tells which, or until a pause ends a short one; it is asked once
//! more a little later, and a start heard in the wrong one is heard again from its beginning.

use std::sync::mpsc::Receiver;
use std::sync::{Arc, OnceLock};

use localixd_contracts::ext::voice::{VoiceEnd, VoicePhrase, VoiceSource};
use localixd_contracts::hearing::{Asked, Said, Spoken};
use localixd_contracts::wire::Share;
use tinyasr::Session;

use crate::fault::Fell;
use crate::models::Models;
use crate::start::{HELD, SECOND, Start};
use crate::words::Words;

/// Speech enough to name the language at first, and to be sure of it.
const FIRST: usize = SECOND;
const SURE: usize = 3 * SECOND;
/// Another language has to be this likely to take the first one's place.
const CLEARLY: f32 = 0.6;

/// What reaches a voice, in order.
pub(crate) enum Part {
    /// More sound, 16 kHz.
    Sound(Vec<f32>),
    /// Say the final words.
    Finish,
}

/// Whether a voice is to be heard no further, whatever still waits for it. Said once: who says it
/// after is not heard.
#[derive(Clone, Default)]
pub(crate) struct Over(Arc<OnceLock<Option<VoiceEnd>>>);

impl Over {
    /// Nobody wants to hear of it any more.
    pub(crate) fn forget(&self) {
        self.0.get_or_init(|| None);
    }

    /// It cannot go on.
    pub(crate) fn fell(&self, why: VoiceEnd) {
        self.0.get_or_init(|| Some(why));
    }
}

/// How a stretch of hearing came to its end.
enum End {
    /// Finished or forgotten: what there was to say is said.
    Over,
    /// The person speaks this one: hear the start again in it.
    Speaks(Spoken),
}

/// A voice being heard, and everything it is heard by.
pub(crate) struct Voice<'a> {
    pub(crate) asked: &'a Asked,
    pub(crate) models: &'a Models,
    pub(crate) parts: &'a Receiver<Part>,
    pub(crate) over: &'a Over,
    pub(crate) say: &'a dyn Fn(Said),
}

impl Voice<'_> {
    /// Hears it until it is finished or forgotten.
    ///
    /// # Errors
    /// Why it cannot go on.
    pub(crate) fn hear(&self) -> Result<(), Fell> {
        let sure = self.asked.languages.len() < 2;
        let mut start = Start::new(sure, self.asked.source == VoiceSource::Machine);
        let mut end = self.language(&mut start)?;
        while let End::Speaks(spoken) = end {
            end = self.words(&mut start, &spoken)?;
        }
        Ok(())
    }

    /// The next part; none once nobody wants to hear more.
    fn next(&self) -> Result<Option<Part>, Fell> {
        let part = self.parts.recv().ok();
        match self.over.0.get() {
            Some(Some(why)) => Err((*why).into()),
            Some(None) => Ok(None),
            None => Ok(part),
        }
    }

    /// Holds the sound until its language is known.
    fn language(&self, start: &mut Start) -> Result<End, Fell> {
        let first = self.asked.languages.first();
        let first = first.ok_or_else(|| Fell::broken("a voice in no language"))?;
        if start.sure {
            return Ok(End::Speaks(first.clone()));
        }
        let listener = self.models.listener()?;
        while let Some(part) = self.next()? {
            match part {
                Part::Finish => start.finishing = true,
                Part::Sound(sound) => {
                    start.hold(&sound)?;
                    self.heard(&Words::default(), None, level(&sound));
                }
            }
            let speech = listener.speech(&start.sound).unwrap_or_default();
            let paused = start.paused(speech.len());
            start.rest();
            if start.finishing || speech.len() >= FIRST || paused {
                let likeliest = self.likeliest(&speech)?.map(|(spoken, _)| spoken);
                let spoken = likeliest.unwrap_or(first);
                if speech.len() >= FIRST {
                    return Ok(End::Speaks(spoken.clone()));
                }
                start.short();
                if let Some(spoken) = self.answers(&start.sound, spoken)? {
                    return Ok(End::Speaks(spoken.clone()));
                }
                if start.finishing {
                    return Ok(End::Speaks(spoken.clone()));
                }
                // A cough, a door: a word that comes after it may be in any language still.
                start.anew();
            }
        }
        Ok(End::Over)
    }

    /// Hears the start and all that follows in `spoken`.
    fn words(&self, start: &mut Start, spoken: &Spoken) -> Result<End, Fell> {
        let mut session = self.session(spoken)?;
        let mut words = Words::default();
        words.take(session.push(&start.sound));
        self.heard(&words, Some(spoken), level(&start.sound));
        while !start.finishing {
            let sound = match self.next()? {
                None => return Ok(End::Over),
                Some(Part::Finish) => break,
                Some(Part::Sound(sound)) => sound,
            };
            start.refused(&sound)?;
            if let Some(other) = self.other(start, &sound, spoken)? {
                return Ok(End::Speaks(other));
            }
            words.take(session.push(&sound));
            self.heard(&words, Some(spoken), level(&sound));
        }
        let text = words.end(session.finish());
        let language = (!text.is_empty()).then(|| spoken.code.clone());
        (self.say)(Said::Finished {
            voice: self.asked.voice,
            text,
            language,
        });
        Ok(End::Over)
    }

    /// A recogniser of `spoken`, told what is likely to be said.
    pub(crate) fn session(&self, spoken: &Spoken) -> Result<Session<'_>, Fell> {
        let recognizer = self.models.recognizer(spoken)?;
        let options = tinyasr::Options::default();
        let mut session =
            Session::new(recognizer, spoken.code.as_str(), options).map_err(Fell::broken)?;
        let phrases = self.asked.phrases.iter().map(VoicePhrase::as_str);
        let phrases: Vec<&str> = phrases.collect();
        session.set_context_phrases(&phrases, tinyasr::DEFAULT_CONTEXT_SCORE);
        Ok(session)
    }

    /// Asked once more with three seconds of speech: the language, where it is clearly another.
    fn other(
        &self,
        start: &mut Start,
        sound: &[f32],
        now: &Spoken,
    ) -> Result<Option<Spoken>, Fell> {
        if start.sure {
            return Ok(None);
        }
        start.sound.extend_from_slice(sound);
        let listener = self.models.listener()?;
        let speech = listener.speech(&start.sound).unwrap_or_default();
        if speech.len() < SURE && start.sound.len() < HELD {
            return Ok(None);
        }
        start.sure = true;
        let likeliest = self.likeliest(&speech)?;
        let other = likeliest.filter(|(spoken, share)| *spoken != now && *share >= CLEARLY);
        if other.is_none() {
            start.sound = Vec::new();
        }
        Ok(other.map(|(spoken, _)| spoken.clone()))
    }

    /// The language of those that may be spoken `speech` is likeliest in, and how likely.
    fn likeliest(&self, speech: &[f32]) -> Result<Option<(&Spoken, f32)>, Fell> {
        let languages = self.asked.languages.iter();
        let codes: Vec<&str> = languages.map(|spoken| spoken.code.as_str()).collect();
        let Some((code, share)) = self.models.listener()?.detect(speech, &codes) else {
            return Ok(None);
        };
        // The model may name a language by its script too (`uz-Cyrl`): ours are plain.
        let plain = code.split(['-', '_']).next().unwrap_or(&code);
        let mut languages = self.asked.languages.iter();
        let known = languages.find(|spoken| spoken.code.as_str().eq_ignore_ascii_case(plain));
        Ok(known.map(|spoken| (spoken, share)))
    }

    fn heard(&self, words: &Words, spoken: Option<&Spoken>, level: Share) {
        (self.say)(Said::Heard {
            voice: self.asked.voice,
            settled: words.settled.clone(),
            open: words.open.clone(),
            level,
            language: spoken.map(|spoken| spoken.code.clone()),
        });
    }
}

/// How loud `sound` is, over the 50 dB a voice moves in.
fn level(sound: &[f32]) -> Share {
    let (sum, count) = sound.iter().fold((0.0, 0.0), |(sum, count), sample| {
        let sample = f64::from(*sample);
        (sum + sample * sample, count + 1.0_f64)
    });
    let mean: f64 = sum / count.max(1.0);
    Share::capped(mean.max(1e-10).log10().mul_add(10.0, 60.0) / 50.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_level_is_none_in_silence_and_grows_with_the_sound() {
        let of = |sample: f32| level(&[sample; 160]);
        assert_eq!(level(&[]), Share::capped(0.0));
        assert_eq!(of(0.0), Share::capped(0.0));
        assert_eq!(of(1.0), Share::capped(1.0));
        let tenth = of(0.1);
        assert!(tenth > Share::capped(0.79) && tenth < Share::capped(0.81));
    }
}
