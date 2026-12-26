//! The pieces of a correction, by example and on texts made at random against the plainest count of what can stay.

use super::{Piece, pieces, read, words};

fn typed(all: &[Piece]) -> String {
    all.iter().map(|one| one.typed.as_str()).collect()
}

fn put(all: &[Piece]) -> String {
    all.iter().map(|one| one.put.as_str()).collect()
}

fn open(all: &[Piece]) -> Vec<(&str, &str)> {
    let open = all.iter().filter(|one| one.open());
    open.map(|one| (one.typed.as_str(), one.put.as_str()))
        .collect()
}

#[test]
fn each_word_that_changed_is_a_piece_of_its_own() {
    let all = pieces("i cant go", "I can't go");
    assert_eq!(open(&all), [("i", "I"), (" cant", " can't")]);
    assert_eq!(put(&all), "I can't go");
    let all = pieces("see you tomorow at at home", "see you tomorrow at home");
    assert_eq!(open(&all), [(" tomorow", " tomorrow"), (" at", "")]);
}

#[test]
fn the_blanks_around_the_text_stay() {
    assert_eq!(put(&pieces(" helo\n", "Hello")), " Hello\n");
    assert_eq!(put(&pieces("helo", "\nHello\n")), "Hello");
}

#[test]
fn a_change_nobody_can_see_is_none() {
    // The one letter as two signs, and a space that does not break.
    let text = "мои\u{306}\u{a0}дом";
    let all = pieces(text, "мой дом");
    assert_eq!(open(&all), []);
    assert_eq!(put(&all), text, "it stays as it was typed");
}

#[test]
fn another_text_altogether_is_one_piece() {
    let (long, other) = ("a ".repeat(3000), "b ".repeat(4000));
    assert_eq!(pieces(&long, &other).len(), 1);
}

/// The most words that stay in their order, counted the plain way.
fn most(was: &[&str], now: &[&str]) -> usize {
    match (was, now) {
        ([old, was @ ..], [new, now @ ..]) if old == new => 1 + most(was, now),
        ([_, olds @ ..], [_, news @ ..]) => most(olds, now).max(most(was, news)),
        _ => 0,
    }
}

#[test]
fn the_pieces_give_both_texts_and_leave_all_that_can_be_left() {
    // Numbers of its own kind, the same at every run.
    let mut seed = 7_u64;
    let mut some = |below: u64| {
        seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
        (seed >> 33) % below
    };
    for _ in 0..3000 {
        let mut text = || {
            let words = (0..some(8)).map(|_| match some(6) {
                0 => "и\u{306} ",
                1 => "й ",
                2 => "a\n",
                3 => "b  ",
                4 => "a ",
                _ => "c\u{a0}",
            });
            words.collect::<String>()
        };
        let (was, now) = (text(), text());
        let all = pieces(&was, &now);
        assert_eq!(typed(&all), was);
        let (lead, body) = (was.len() - was.trim_start().len(), was.trim());
        let framed = [&was[..lead], now.trim(), &was[lead + body.len()..]].concat();
        assert_eq!(read(&put(&all)), read(&framed), "{was:?} {now:?}");
        let (olds, news) = (read(&was), read(&framed));
        let stay = all
            .iter()
            .filter(|one| !one.open() && !one.typed.is_empty());
        // Two that changed into each other's place may read alike too, so there may be more.
        assert!(stay.count() >= most(&words(&olds), &words(&news)));
    }
}
