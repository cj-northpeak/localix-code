//! What is asked in words, and what is taken of an answer.

use super::{
    bare, blind, change, continuation, correction, goes_on, replies, suggestion, translation,
};

#[test]
fn the_marks_around_a_text_are_no_part_of_the_answer() {
    assert_eq!(
        bare("<text>\nHello, world.\n</text>\n", "helo"),
        "Hello, world."
    );
    assert_eq!(bare("a <text> b", ""), "a <text> b");
    let own = "<text>hello</text>";
    assert_eq!(bare(own, "<text>helo</text>"), own, "the text's own stay");
    assert!(correction("helo").ends_with("<text>\nhelo\n</text>"));
}

#[test]
fn a_translation_names_its_language_and_keeps_the_text_between_the_marks() {
    let asked = translation("привет", "English");
    assert!(asked.contains("into English") && asked.ends_with("<text>\nпривет\n</text>"));
}

#[test]
fn a_line_is_a_reply_once_it_is_whole() {
    assert_eq!(replies("да, в 11\nлучше в 16", false), ["да, в 11"]);
    assert_eq!(
        replies("да, в 11\nлучше в 16", true),
        ["да, в 11", "лучше в 16"]
    );
}

#[test]
fn numbers_dashes_and_quotes_around_a_reply_are_no_part_of_it() {
    let said = "1. \"Sure\"\n\n- See you\n3) «Нет»\n4 more";
    assert_eq!(replies(said, true), ["Sure", "See you", "Нет"]);
    assert_eq!(
        replies("11 is fine\n\"A\" or \"B\"", true),
        ["11 is fine", "\"A\" or \"B\""]
    );
}

#[test]
fn a_model_that_saw_no_picture_says_so_with_one_word() {
    assert!(blind(&replies("NONE", true)));
    assert!(!blind(&replies("None of them\nYes", true)));
}

#[test]
fn what_is_typed_goes_with_the_question() {
    assert!(!suggestion(" \n", false).contains("<typed>"));
    assert!(suggestion("откажи вежливо", false).ends_with("<typed>\nоткажи вежливо\n</typed>"));
    assert!(continuation("We could", false).ends_with("<text>\nWe could\n</text>"));
}

#[test]
fn an_agent_uses_tools_only_where_it_is_to_look_first() {
    for asked in [suggestion, continuation] {
        assert!(asked("a", false).contains("Use no tools"));
        let project = asked("a", true);
        assert!(!project.contains("Use no tools") && project.contains("Change nothing"));
    }
    assert!(suggestion("", false).contains("Never give them an experience"));
}

#[test]
fn an_answer_is_changed_by_a_wish_or_made_anew() {
    assert!(change("shorter", true).ends_with("<wish>\nshorter\n</wish>"));
    assert!(change(" ", false).contains("differently"));
}

#[test]
fn what_goes_on_begins_with_a_space_only_where_the_text_needs_one() {
    for (text, next, put) in [
        ("We could meet", "on Friday.", " on Friday."),
        ("We could meet ", "on Friday.", "on Friday."),
        ("We could meet.\n", "Friday?", "Friday?"),
        ("We could meet", ", or call.", ", or call."),
        ("See the notes (", "page 2)", "page 2)"),
        ("She said \"no\"", "and left.", " and left."),
        ("She said \"", "no\" and left.", "no\" and left."),
        ("明日は", "会議です。", "会議です。"),
        ("Завтра", "встретимся.", " встретимся."),
        ("", "Hello.", "Hello."),
    ] {
        assert_eq!(goes_on(text, next), put, "{text:?}");
    }
}

#[test]
fn what_the_model_repeats_of_the_text_is_no_part_of_what_goes_on() {
    let text = "Hi Ana,\nwe could meet on";
    assert_eq!(goes_on(text, "we could meet on Friday."), " Friday.");
    assert_eq!(goes_on(text, "Friday."), " Friday.");
    assert_eq!(
        goes_on("No", "No way."),
        " No way.",
        "one word may be meant"
    );
    assert_eq!(
        goes_on("I like the car", "I like the carpet too."),
        " I like the carpet too."
    );
}
