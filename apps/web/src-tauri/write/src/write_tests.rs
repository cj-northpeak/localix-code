//! What is asked as a shell asks it and what it hears, against a localixd that stands in.

use std::path::Path;
use std::sync::mpsc::{Receiver, channel};
use std::thread::sleep;
use std::time::{Duration, Instant};

use tokio::runtime::Runtime;

use super::Write;
use crate::contract::{Event, Now, Work};
use crate::daemon::Daemon;
use crate::limits::{RESTS, STARTS};
use crate::stand::Stand;

const MOMENT: Duration = Duration::from_millis(20);
const SECOND: Duration = Duration::from_secs(1);
const STOPPED: &str = "The question was stopped";

/// It over a localixd that stands in, for as long as its threads are held.
fn write(on: &Stand) -> (Runtime, Write) {
    by(on.daemon(), &on.folder)
}

fn by(daemon: Daemon, folder: &Path) -> (Runtime, Write) {
    let threads = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build();
    let Ok(threads) = threads else { unreachable!() };
    let write = Write::new(threads.handle().clone(), daemon, folder.to_owned());
    (threads, write)
}

fn all() -> [Work; 4] {
    let into = "Greek".to_owned();
    [
        Work::Correct,
        Work::Translate { into },
        Work::Continue,
        Work::Reply,
    ]
}

fn ask(write: &Write, work: Work) -> Receiver<Event> {
    let (said, heard) = channel();
    let text = "helo".to_owned();
    write.ask(work, text, Some(vec![1]), move |one| drop(said.send(one)));
    heard
}

fn change(write: &Write, work: Work) -> Receiver<Event> {
    let (said, heard) = channel();
    write.change(work, "shorter".to_owned(), move |one| drop(said.send(one)));
    heard
}

/// How a question ends.
fn last(heard: &Receiver<Event>) -> Option<Event> {
    let end = Instant::now() + 3 * STARTS;
    loop {
        let left = end.saturating_duration_since(Instant::now());
        match heard.recv_timeout(left).ok()? {
            Event::Part { .. } | Event::Replies { .. } | Event::Does { .. } => {}
            last => return Some(last),
        }
    }
}

fn why(came: Option<Event>) -> String {
    match came {
        Some(Event::Problem { why, .. }) => why,
        other => format!("{other:?}"),
    }
}

/// Waits for it to be so.
fn soon(so: impl Fn() -> bool) -> bool {
    within(STARTS, so)
}

fn within(time: Duration, so: impl Fn() -> bool) -> bool {
    let end = Instant::now() + time;
    while !so() && Instant::now() < end {
        sleep(MOMENT);
    }
    so()
}

fn project(on: &Stand) -> Now {
    Now {
        project: Some(on.folder.display().to_string()),
        ..Now::default()
    }
}

#[test]
fn every_question_ends_once_whatever_localixd_does() {
    for how in ["", "silent", "dies", "alone"] {
        let on = Stand::new(how);
        let (_threads, write) = write(&on);
        let mut heard: Vec<_> = all().map(|work| ask(&write, work)).into();
        heard.push(change(&write, Work::Correct));
        for one in &heard {
            assert!(last(one).is_some(), "{how}");
        }
        sleep(Duration::from_millis(200));
        for one in &heard {
            assert_eq!(one.try_iter().count(), 0, "{how}");
        }
    }
}

#[test]
fn each_work_has_its_answer() {
    let on = Stand::new("");
    on.says("hello");
    let (_threads, write) = write(&on);
    let answers = all().map(|work| last(&ask(&write, work)));
    let [corrected, translated, continued, replied] = answers;
    let Some(Event::Corrected { pieces }) = corrected else {
        unreachable!("{corrected:?}")
    };
    assert_eq!(pieces[0].put, "hello");
    let text = "hello".to_owned();
    assert_eq!(translated, Some(Event::Translated { text }));
    let some = |one: &str| {
        Some(Event::Replied {
            replies: vec![one.to_owned()],
        })
    };
    assert_eq!(continued, some(" hello"), "behind the text");
    assert_eq!(replied, some("hello"));
}

#[test]
fn only_a_reply_takes_the_picture_and_there_is_none_without() {
    let on = Stand::new("");
    let (_threads, write) = write(&on);
    assert!(last(&ask(&write, Work::Continue)).is_some());
    assert_eq!(on.heard("image/jpeg").len(), 0);
    assert!(last(&ask(&write, Work::Reply)).is_some());
    assert_eq!(on.heard("image/jpeg").len(), 1);
    let (said, heard) = channel();
    let text = String::new();
    write.ask(Work::Reply, text, None, move |one| drop(said.send(one)));
    assert_eq!(why(last(&heard)), "This window cannot be seen");
}

#[test]
fn an_empty_answer_is_none() {
    let on = Stand::new("");
    on.says("<text></text>");
    let (_threads, write) = write(&on);
    let into = "Greek".to_owned();
    for work in [Work::Correct, Work::Translate { into }] {
        assert_eq!(why(last(&ask(&write, work))), "The model gave no answer");
    }
}

#[test]
fn a_question_that_is_given_up_ends_as_stopped() {
    let on = Stand::new("waits");
    let (_threads, write) = write(&on);
    let heard = ask(&write, Work::Correct);
    assert!(soon(|| !on.heard("session/prompt").is_empty()));
    write.stop();
    assert_eq!(why(last(&heard)), STOPPED);
    // And so does one that another takes the place of.
    let heard = ask(&write, Work::Correct);
    drop(ask(&write, Work::Continue));
    assert_eq!(why(last(&heard)), STOPPED);
}

#[test]
fn what_localixd_refuses_is_told_in_words_for_a_person() {
    for (how, told) in [
        ("refuses-to-begin", "Codex stopped 3 times in a minute"),
        ("alone", "No agent was found on this computer"),
    ] {
        let on = Stand::new(how);
        let (_threads, write) = write(&on);
        assert_eq!(why(last(&ask(&write, Work::Correct))), told);
    }
}

#[test]
fn each_answer_of_the_card_is_changed_by_itself_until_it_is_left() {
    let on = Stand::new("");
    let (_threads, write) = write(&on);
    let gone = "That answer is gone: ask again";
    let changed = |work| last(&change(&write, work));
    assert_eq!(why(changed(Work::Correct)), gone, "nothing was asked yet");
    assert!(last(&ask(&write, Work::Correct)).is_some());
    assert!(last(&ask(&write, Work::Continue)).is_some());
    let went_on = changed(Work::Continue);
    assert!(
        matches!(went_on, Some(Event::Replied { .. })),
        "{went_on:?}"
    );
    // Come back to, the first is still there to be changed.
    let corrected = changed(Work::Correct);
    assert!(
        matches!(corrected, Some(Event::Corrected { .. })),
        "{corrected:?}"
    );
    write.leave();
    assert_eq!(why(changed(Work::Correct)), gone);
}

#[test]
fn a_question_is_asked_where_the_window_is() {
    let on = Stand::new("");
    let (_threads, write) = write(&on);
    write.now(Now {
        project: Some("/the/project".to_owned()),
        model: Some("a/chosen".to_owned()),
        thinks: None,
    });
    // At once, whatever is begun ahead for it.
    assert!(last(&ask(&write, Work::Reply)).is_some());
    let there = |one: &String| one.contains("/the/project") && one.contains("a/chosen");
    assert!(on.heard("session/new").iter().any(there));
    let asked = on.heard("session/prompt");
    assert!(asked[0].contains("First look in the files"));
    assert!(last(&ask(&write, Work::Correct)).is_some());
    let asked = on.heard("session/prompt").pop().unwrap_or_default();
    let quick = |one: &String| !one.contains("/the/project") && one.contains("a/chosen");
    assert!(asked.contains("Put right") && on.heard("session/new").iter().any(quick));
}

#[test]
fn sessions_are_begun_for_what_is_open_once_it_rests() {
    let on = Stand::new("");
    let (_threads, write) = write(&on);
    sleep(2 * RESTS);
    assert_eq!(
        on.ran(),
        0,
        "nothing is begun before it is told what is open"
    );
    for chat in ["a/1", "a/2", "a/3", "a/4"] {
        write.now(Now {
            model: Some(chat.to_owned()),
            ..project(&on)
        });
        sleep(MOMENT);
    }
    assert!(soon(|| on.begun().len() == 2));
    write.now(Now {
        model: Some("a/4".to_owned()),
        ..project(&on)
    });
    sleep(2 * RESTS);
    let begun = on.heard("session/new");
    assert!(begun.len() == 2 && begun.iter().all(|one| one.contains("a/4")));
}

#[test]
fn turned_off_nothing_of_it_runs_whatever_it_was_at() {
    for how in ["", "slow", "waits", "silent"] {
        let on = Stand::new(how);
        let (_threads, write) = write(&on);
        write.now(project(&on));
        assert!(soon(|| on.ran() == 2), "{how}");
        let mut heard = vec![ask(&write, Work::Correct)];
        if how.is_empty() {
            // An answer whose session is kept to be changed.
            assert!(last(&heard[0]).is_some());
            heard.clear();
        }
        // One given up whose agent has not stopped yet, and one under way.
        if how == "waits" {
            assert!(soon(|| !on.heard("session/prompt").is_empty()));
        }
        heard.push(ask(&write, Work::Reply));
        if how == "waits" {
            assert!(soon(|| on.heard("session/prompt").len() == 2));
        }
        assert!(!on.runs().is_empty(), "{how}");
        drop(write);
        for one in &heard {
            let came = why(last(one));
            assert!(how.is_empty() || came == STOPPED, "{how}: {came}");
        }
        // At once: a slow one would end by itself later.
        assert!(within(SECOND, || on.runs().is_empty()), "{how}");
        let ran = on.ran();
        sleep(2 * RESTS);
        assert_eq!(on.ran(), ran, "{how}: nothing is begun after it");
        for one in &heard {
            assert_eq!(one.try_iter().count(), 0, "{how}");
        }
    }
}

#[test]
fn turned_off_before_what_is_open_rests_nothing_was_begun() {
    let on = Stand::new("");
    let (_threads, write) = write(&on);
    write.now(project(&on));
    drop(write);
    sleep(RESTS + SECOND);
    assert_eq!(on.ran(), 0);
}

#[test]
fn a_localixd_that_is_not_there_is_a_problem_and_no_panic() {
    let on = Stand::new("");
    let (_threads, write) = by(Daemon::at(on.folder.join("none")), &on.folder);
    assert!(why(last(&ask(&write, Work::Correct))).contains("cannot be run"));
}
