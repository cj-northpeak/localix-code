//! A start of a word or two, mostly an answer: too little speech to tell its language by, which is named
//! wrong for one word in three. It is heard in each language that may be spoken, and the one it is a
//! word in is the person's.

use localixd_contracts::ext::voice::VoicePhrase;
use localixd_contracts::hearing::Spoken;

use crate::fault::Fell;
use crate::hearing::Voice;
use crate::words::Words;

/// In so many languages at most: each is some 50 ms of work.
const TRIED: usize = 4;

/// How well what was heard in a language stands for it, the best the greatest: one of what was likely
/// to be said; a word, in the likeliest language and then in another; nothing at all.
fn stands(text: &str, phrases: &[VoicePhrase], likeliest: bool) -> (bool, bool, bool) {
    let said = bare(text);
    let expected = phrases.iter().any(|phrase| bare(phrase.as_str()) == said);
    (!said.is_empty() && expected, !said.is_empty(), likeliest)
}

/// The words alone, as they are compared.
fn bare(text: &str) -> String {
    let words = text.split(|sign: char| !sign.is_alphanumeric());
    let words: Vec<String> = words
        .filter(|word| !word.is_empty())
        .map(str::to_lowercase)
        .collect();
    words.join(" ")
}

impl Voice<'_> {
    /// The language `sound` is a word in; none, where it is a word in none.
    pub(crate) fn answers<'s>(
        &'s self,
        sound: &[f32],
        likeliest: &'s Spoken,
    ) -> Result<Option<&'s Spoken>, Fell> {
        let phrases = &self.asked.phrases;
        let mut best = (stands("", phrases, true), None);
        let others = self
            .asked
            .languages
            .iter()
            .filter(|spoken| *spoken != likeliest);
        for spoken in std::iter::once(likeliest).chain(others).take(TRIED) {
            let mut session = self.session(spoken)?;
            let mut words = Words::default();
            words.take(session.push(sound));
            let text = words.end(session.finish());
            let stood = stands(&text, phrases, spoken == likeliest);
            if stood > best.0 {
                best = (stood, Some(spoken));
            }
        }
        Ok(best.1)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_expected_word_stands_before_a_likelier_language_and_any_word_before_none() {
        let phrases = [VoicePhrase::try_from("Yes".to_owned()).unwrap()];
        let of = |text, likeliest| stands(text, &phrases, likeliest);
        assert!(of("Yes.", false) > of("Я.", true));
        assert!(of("Стоп", true) > of("Stop", false));
        assert!(of("Stop", false) > of("", true));
        assert_eq!(of("…", true), of("", true));
    }
}
