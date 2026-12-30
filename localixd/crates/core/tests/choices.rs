//! What the person chose in a session stays (`sessions/choices.rs`): the harness opens the session
//! again with its own defaults, and what was chosen is set again before the next prompt goes. The
//! core in process over a harness with models, a level some of them have, and a mode.

#![allow(
    clippy::unwrap_used,
    clippy::panic,
    reason = "test code: a broken expectation is the test's failure"
)]

#[path = "choices/agent.rs"]
mod agent;
#[path = "choices/props.rs"]
mod props;
#[path = "sessions/rig.rs"]
#[allow(
    dead_code,
    reason = "shared by several test targets, each using part of it"
)]
mod rig;
#[path = "sessions/seen.rs"]
#[allow(
    dead_code,
    reason = "shared by several test targets, each using part of it"
)]
mod seen;
#[path = "choices/unrecorded.rs"]
mod unrecorded;

use agent::{Agent, prompt, resume, set, shown, told};
use rig::{CWD, Rig};
use serde_json::json;

/// A chat of one turn with the level `max`, its client, and the harness's process ended since.
fn left_at_max() -> (Rig, Agent, localixd_core::ConnId) {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "level", "max");
    agent.answers(&mut rig);
    agent.has_a_turn(&mut rig, me);
    agent.ends(&mut rig);
    rig.drain(me);
    (rig, agent, me)
}

#[test]
fn a_level_chosen_is_set_again_before_the_prompt_that_opens_the_session_again() {
    let (mut rig, mut agent, me) = left_at_max();
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    let expected = ["session/resume", "level=max", "session/prompt"];
    assert_eq!(order, expected);
    assert_eq!(told(&rig.drain(me), "level"), Vec::<String>::new());
}

#[test]
fn a_level_chosen_outlives_the_daemon_and_is_in_the_first_answer() {
    let (rig, mut agent, _) = left_at_max();
    let mut rig = rig.restarted();
    let me = rig.client();
    let req = resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume", "level=max"]);
    let got = rig.drain(me);
    let answer = Rig::answer_to(&got, req).unwrap();
    assert_eq!(
        shown(&answer["configOptions"], "level").as_deref(),
        Some("max")
    );
    assert_eq!(told(&got, "level"), Vec::<String>::new());
}

#[test]
fn initial_values_are_choices_whatever_their_order() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    let values = json!([
        { "configId": "level", "type": "id", "value": "max" },
        { "configId": "model", "type": "id", "value": "fake/deep" },
    ]);
    let params = json!({ "cwd": CWD, "mcpServers": [], "configOptions": values });
    let req = rig.request(me, "session/new", params);
    agent.answers(&mut rig);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    // The model put the level back to its default, and the level was set again.
    assert_eq!(
        shown(&answer["configOptions"], "level").as_deref(),
        Some("max")
    );
    agent.has_a_turn(&mut rig, me);
    agent.ends(&mut rig);
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    let expected = [
        "session/resume",
        "model=deep",
        "level=max",
        "session/prompt",
    ];
    assert_eq!(order, expected);
}

/// Another model has its own default level: the person's is set again, and nobody sees the other.
#[test]
fn a_model_chosen_leaves_the_level_the_person_chose() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let (me, other) = (rig.client(), rig.client());
    agent.starts(&mut rig, me);
    resume(&mut rig, other);
    set(&mut rig, me, "level", "max");
    agent.answers(&mut rig);
    rig.drain(other);
    let req = set(&mut rig, me, "model", "fake/deep");
    // A prompt sent at once waits for the level.
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["model=deep", "level=max", "session/prompt"]);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    assert_eq!(
        shown(&answer["configOptions"], "level").as_deref(),
        Some("max")
    );
    let told = told(&rig.drain(other), "level");
    assert!(told.iter().all(|level| level == "max"), "{told:?}");
    assert_ne!(told, [] as [String; 0]);
}

#[test]
fn a_level_a_model_has_not_comes_back_with_a_model_that_has_it() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "level", "max");
    set(&mut rig, me, "model", "fake/small");
    assert_eq!(agent.answers(&mut rig), ["level=max", "model=small"]);
    set(&mut rig, me, "model", "fake/deep");
    assert_eq!(agent.answers(&mut rig), ["model=deep", "level=max"]);
}

#[test]
fn a_mode_its_agent_left_itself_is_not_put_back() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "mode", "plan");
    agent.answers(&mut rig);
    agent.has_a_turn(&mut rig, me);
    agent.changes(&mut rig, "mode", "ask");
    assert_eq!(told(&rig.drain(me), "mode"), ["ask"]);
    agent.ends(&mut rig);
    prompt(&mut rig, me);
    // `ask` is what it opens with: there is nothing to set.
    assert_eq!(
        agent.answers(&mut rig),
        ["session/resume", "session/prompt"]
    );
}

#[test]
fn a_level_the_harness_refuses_is_dropped_once_and_stops_no_prompt() {
    let (mut rig, mut agent, me) = left_at_max();
    agent.refuses = Some("max");
    let req = prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "level=max", "session/prompt"]);
    let got = rig.drain(me);
    assert!(Rig::answer_to(&got, req).is_ok());
    assert_eq!(told(&got, "level"), ["high"], "what it is now is told");
    let dropped = |rig: &Rig| {
        let said = rig.logs.iter();
        said.filter(|log| log.event == "session.choice_refused")
            .count()
    };
    assert_eq!(dropped(&rig), 1);
    let mut rig = rig.restarted();
    let me = rig.client();
    agent.forgets_options();
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
    assert_eq!(dropped(&rig), 0);
}

/// The harness says its defaults in an update of its own as it opens the session, or before it answers
/// a set: a client that watches sees none of it.
#[test]
fn what_the_harness_says_on_the_way_is_told_to_nobody() {
    let (mut rig, mut agent, me) = left_at_max();
    agent.says_first = true;
    prompt(&mut rig, me);
    agent.changes(&mut rig, "mode", "ask");
    assert_eq!(told(&rig.drain(me), "level"), Vec::<String>::new());
    let expected = ["session/resume", "level=max", "session/prompt"];
    assert_eq!(agent.answers(&mut rig), expected);
    assert_eq!(told(&rig.drain(me), "level"), Vec::<String>::new());
    set(&mut rig, me, "model", "fake/deep");
    assert_eq!(agent.answers(&mut rig), ["model=deep", "level=max"]);
    assert_eq!(told(&rig.drain(me), "level"), Vec::<String>::new());
}

/// Its model changed by itself to one with no level, then back: the level comes back too.
#[test]
fn a_level_offered_again_by_the_harness_itself_is_set_again() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "level", "max");
    agent.answers(&mut rig);
    agent.changes(&mut rig, "model", "small");
    rig.drain(me);
    agent.changes(&mut rig, "model", "deep");
    // A prompt meanwhile waits.
    prompt(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["level=max", "session/prompt"]);
    let told = told(&rig.drain(me), "level");
    assert!(told.iter().all(|level| level == "max"), "{told:?}");
}

#[test]
fn a_harness_that_ends_on_the_way_loses_no_choice() {
    let (mut rig, mut agent, me) = left_at_max();
    let failed = prompt(&mut rig, me);
    agent.answers_one(&mut rig);
    agent.ends(&mut rig);
    assert!(Rig::answer_to(&rig.drain(me), failed).is_err());
    prompt(&mut rig, me);
    let expected = ["session/resume", "level=max", "session/prompt"];
    assert_eq!(agent.answers(&mut rig), expected);
}

/// It ends while another model is on its way to it: a prompt sent meanwhile is not the first thing
/// its next process hears, which does not have the session open.
#[test]
fn a_harness_that_ends_under_a_model_opens_the_session_before_the_prompt() {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "level", "max");
    agent.answers(&mut rig);
    agent.has_a_turn(&mut rig, me);
    set(&mut rig, me, "model", "fake/deep");
    prompt(&mut rig, me);
    agent.ends_at_once(&mut rig);
    let expected = ["session/resume", "level=max", "session/prompt"];
    assert_eq!(agent.answers(&mut rig), expected);
}

/// A harness that does not answer the set keeps nobody waiting for ever, and the level is not lost.
#[test]
fn a_set_left_unanswered_lets_the_prompt_go_and_is_tried_at_the_next_opening() {
    let (mut rig, mut agent, me) = left_at_max();
    prompt(&mut rig, me);
    agent.answers_one(&mut rig);
    assert!(rig.was_asked("session/set_config_option"));
    rig.asked.clear();
    rig.tick(localixd_core::harnesses::ASK_MS + 1);
    agent.otherwise = true;
    assert_eq!(agent.answers(&mut rig), ["session/prompt"]);
    agent.otherwise = false;
    agent.ends(&mut rig);
    prompt(&mut rig, me);
    let expected = ["session/resume", "level=max", "session/prompt"];
    assert_eq!(agent.answers(&mut rig), expected);
}

/// Asked what opening a session would give, the daemon says what was chosen in it.
#[test]
fn the_options_of_a_session_not_open_are_those_chosen_in_it() {
    let (rig, _, _) = left_at_max();
    let mut rig = rig.restarted();
    let me = rig.client();
    let params = json!({ "sessionId": "s-1", "cwd": CWD });
    let req = rig.request(me, "session/options", params);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let level = shown(&answer["configOptions"], "level");
    assert_eq!(level.as_deref(), Some("max"));
}

/// An option of one harness means nothing to another: each has its own choices, there again when the
/// session is.
#[test]
fn a_session_moved_to_another_harness_and_back_has_what_was_chosen_in_each() {
    let mut rig = Rig::with_harnesses(&["fake", "beta"]);
    let mut agent = Agent::default();
    let me = rig.client();
    agent.starts(&mut rig, me);
    set(&mut rig, me, "level", "max");
    agent.answers(&mut rig);
    set(&mut rig, me, "model", "beta");
    let order = agent.answers(&mut rig);
    assert!(!order.contains(&"level=max".to_owned()), "{order:?}");
    agent.forgets_options();
    let req = set(&mut rig, me, "model", "fake/deep");
    let mut order = agent.answers(&mut rig);
    order.retain(|asked| asked != "session/close");
    assert!(
        order.ends_with(&["model=deep".to_owned(), "level=max".to_owned()]),
        "{order:?}"
    );
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    assert_eq!(
        shown(&answer["configOptions"], "level").as_deref(),
        Some("max")
    );
}
