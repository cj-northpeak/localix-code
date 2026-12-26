//! A corrected text against the text as typed: the pieces it is made of, each as it would be and as typed, so that a
//! person may take one correction and leave another.

use serde::Serialize;
use unicode_normalization::UnicodeNormalization as _;

use crate::limits::COMPARED;

/// A word with the space before it, or where words came or went, all of them together.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Piece {
    /// What was typed.
    pub typed: String,
    /// What stands there once it is right; the same, where nothing is to be changed.
    pub put: String,
}

impl Piece {
    /// There is something to choose.
    #[must_use]
    pub fn open(&self) -> bool {
        self.typed != self.put
    }
}

/// Word by word: words that are alike stay as they were typed, and what stands between two such is a piece a word where
/// there are as many of them, else one. The spaces and line ends around the text stay too.
pub(crate) fn pieces(typed: &str, answer: &str) -> Vec<Piece> {
    let rest = typed.trim_start();
    let before = typed.strip_suffix(rest).unwrap_or_default();
    let after = rest.strip_prefix(rest.trim_end()).unwrap_or_default();
    let answer = [before, answer.trim(), after].concat();
    let (was, now) = (words(typed), words(&answer));
    let same = same(&was, &now);
    let (mut was, mut now) = (was.into_iter(), now.into_iter());
    let mut pieces = Vec::new();
    for (gone, come) in same {
        let old: Vec<_> = was.by_ref().take(gone).collect();
        let new: Vec<_> = now.by_ref().take(come).collect();
        if gone == come {
            pieces.extend(old.into_iter().zip(new).map(|(old, new)| piece(old, new)));
        } else {
            pieces.push(piece(&old.concat(), &new.concat()));
        }
        // The two that are alike.
        if let (Some(word), Some(_)) = (was.next(), now.next()) {
            pieces.push(piece(word, word));
        }
    }
    pieces
}

fn piece(typed: &str, put: &str) -> Piece {
    Piece {
        typed: typed.to_owned(),
        put: put.to_owned(),
    }
}

/// Each word with the space before it; the space after the last by itself.
fn words(text: &str) -> Vec<&str> {
    let (mut all, mut rest) = (Vec::new(), text);
    while !rest.is_empty() {
        let blank = rest.len() - rest.trim_start().len();
        let mut ends = rest.char_indices().skip_while(|(at, _)| *at < blank);
        let end = ends.find(|(_, letter)| letter.is_whitespace());
        let (word, left) = rest.split_at(end.map_or(rest.len(), |(at, _)| at));
        all.push(word);
        rest = left;
    }
    all
}

/// How many words go and how many come before each that is alike in both, and after the last. The most stay that can.
fn same(was: &[&str], now: &[&str]) -> Vec<(usize, usize)> {
    let was: Vec<_> = was.iter().map(|word| read(word)).collect();
    let now: Vec<_> = now.iter().map(|word| read(word)).collect();
    let wide = now.len() + 1;
    // Another text altogether is one piece, and not worth the room it takes to compare.
    if was.len().saturating_mul(wide) > COMPARED {
        return vec![(was.len(), now.len())];
    }
    // How many can stay of what begins at a word of one and a word of the other, found from the end.
    let mut stay = vec![0_u32; (was.len() + 1) * wide];
    let at = |stay: &[u32], i: usize, j: usize| stay.get(i * wide + j).copied().unwrap_or(0);
    for (i, old) in was.iter().enumerate().rev() {
        for (j, new) in now.iter().enumerate().rev() {
            let most = if old == new {
                at(&stay, i + 1, j + 1) + 1
            } else {
                at(&stay, i + 1, j).max(at(&stay, i, j + 1))
            };
            if let Some(cell) = stay.get_mut(i * wide + j) {
                *cell = most;
            }
        }
    }
    let (mut all, mut run) = (Vec::new(), (0, 0));
    let (mut i, mut j) = (0, 0);
    while let (Some(old), Some(new)) = (was.get(i), now.get(j)) {
        let (goes, comes) = (at(&stay, i + 1, j), at(&stay, i, j + 1));
        if old == new {
            all.push(std::mem::take(&mut run));
            (i, j) = (i + 1, j + 1);
        // Where either will do, a word goes for each that comes: it is that word put right.
        } else if goes > comes || goes == comes && run.0 <= run.1 {
            (i, run.0) = (i + 1, run.0 + 1);
        } else {
            (j, run.1) = (j + 1, run.1 + 1);
        }
    }
    let last = (run.0 + was.len() - i, run.1 + now.len() - j);
    if last != (0, 0) {
        all.push(last);
    }
    all
}

/// A word as a person reads it: a letter written as one sign or as two is one letter, and a space that does not break,
/// which a page keeps beside its tags, is a space.
fn read(word: &str) -> String {
    word.replace('\u{a0}', " ").nfc().collect()
}

#[cfg(test)]
#[path = "diff_tests.rs"]
mod tests;
