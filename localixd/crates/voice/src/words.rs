//! The words of one voice as text: those that stay and those that may change.

use tinyasr::{Event, Word};

/// What was heard so far.
#[derive(Default)]
pub(crate) struct Words {
    /// Words that only grow.
    pub(crate) settled: String,
    /// Words after them that may still change.
    pub(crate) open: String,
}

impl Words {
    /// Takes what the recogniser reports.
    pub(crate) fn take(&mut self, events: Vec<Event>) {
        for event in events {
            match event {
                Event::Commit(words) => {
                    join(&mut self.settled, &words);
                    self.open.clear();
                }
                Event::Replace(words) => {
                    self.settled.clear();
                    join(&mut self.settled, &words);
                }
                Event::Partial { open, tail } => {
                    self.open.clear();
                    join(&mut self.open, &open);
                    join(&mut self.open, &tail);
                }
                Event::Eou { .. } => {}
            }
        }
    }

    /// The whole text after the recogniser's last events. It may think better of a lone short word as
    /// it ends and give none at all: the person has seen that word and said it, so it stays.
    pub(crate) fn end(&mut self, last: Vec<Event>) -> String {
        let seen = self.whole();
        self.take(last);
        let text = self.whole();
        if text.is_empty() { seen } else { text }
    }

    /// The whole text once nothing more comes. The recogniser ends a thought that was cut off with
    /// three dots; the person said none, so they go.
    fn whole(&self) -> String {
        let text = format!("{} {}", self.settled, self.open);
        let text = text.trim();
        let said = text.strip_suffix("...").or_else(|| text.strip_suffix('…'));
        said.unwrap_or(text).trim_end().to_owned()
    }
}

fn join(text: &mut String, words: &[Word]) {
    for word in words {
        if !word.join && !text.is_empty() {
            text.push(' ');
        }
        text.push_str(&word.text);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_word_that_was_seen_is_not_taken_back_as_the_voice_ends() {
        let nothing = || {
            vec![Event::Partial {
                open: Vec::new(),
                tail: Vec::new(),
            }]
        };
        let mut words = Words {
            settled: String::new(),
            open: "Да...".to_owned(),
        };
        assert_eq!(words.end(nothing()), "Да");
        assert_eq!(Words::default().end(nothing()), "");
    }

    #[test]
    fn the_dots_of_a_thought_cut_off_are_not_the_persons() {
        for (settled, open, whole) in [
            ("open the", "door...", "open the door"),
            ("open the door…", "", "open the door"),
            ("Open the door.", "", "Open the door."),
            ("", "", ""),
        ] {
            let words = Words {
                settled: settled.to_owned(),
                open: open.to_owned(),
            };
            assert_eq!(words.whole(), whole);
        }
    }
}
