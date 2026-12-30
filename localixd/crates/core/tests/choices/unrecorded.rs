//! A session made before the daemon kept choices has none recorded. Opened again it starts from the
//! level the person chose last in that harness, and from nothing else of another session; one made
//! since, in which nothing was chosen, stays as its harness has it.

use std::collections::BTreeMap;

use localixd_contracts::ids::{HarnessId, SessionId};
use localixd_contracts::store::{Choice, SessionChoices};
use localixd_core::{ConnId, Input, StoreAnswer, StoreCall};
use serde_json::json;

use crate::agent::{Agent, prompt, resume, set, shown, told};
use crate::rig::{CWD, Rig};

fn fake() -> HarnessId {
    HarnessId::try_from("fake".to_owned()).unwrap()
}

/// Options chosen in the harness, as the store records them.
pub(crate) fn chosen(options: &[(&str, &str)]) -> SessionChoices {
    let options = (options.iter())
        .map(|(option, value)| ((*option).to_owned(), Choice::Id((*value).to_owned())));
    BTreeMap::from([(fake(), options.collect())])
}

/// Another session, `id`, which the person wrote in at `at`, with `options` chosen.
pub(crate) fn another(rig: &mut Rig, id: &str, at: u64, options: &[(&str, &str)]) {
    let mut record = rig.records["s-1"].clone();
    record.id = SessionId::new(id.to_owned());
    record.harness_session = format!("theirs-{id}");
    record.choices = Some(chosen(options));
    record.listed.prompted_at = Some(at);
    rig.records.insert(id.to_owned(), record);
}

/// A chat of one turn with `recorded` in the store, and the daemon to be started anew.
fn left(recorded: Option<SessionChoices>) -> (Rig, Agent) {
    let (mut rig, mut agent) = (Rig::new(), Agent::default());
    let me = rig.client();
    agent.starts(&mut rig, me);
    agent.has_a_turn(&mut rig, me);
    agent.forgets_options();
    rig.records.get_mut("s-1").unwrap().choices = recorded;
    (rig, agent)
}

/// A chat with nothing recorded, beside one in which `last` was chosen, on a daemon just started.
fn older(last: &[(&str, &str)]) -> (Rig, Agent, ConnId) {
    let (mut rig, agent) = left(None);
    another(&mut rig, "s-9", 9, last);
    let mut rig = rig.restarted();
    let me = rig.client();
    (rig, agent, me)
}

fn recorded(rig: &Rig) -> Option<&SessionChoices> {
    rig.records["s-1"].choices.as_ref()
}

/// The daemon and the harness started anew.
fn again(rig: Rig, agent: &mut Agent) -> (Rig, ConnId) {
    agent.forgets_options();
    let mut rig = rig.restarted();
    let me = rig.client();
    (rig, me)
}

#[test]
fn the_level_chosen_last_is_set_and_is_the_sessions_own_from_then() {
    let (mut rig, mut agent, me) = older(&[("level", "max")]);
    let req = resume(&mut rig, me);
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "level=max", "session/prompt"]);
    let got = rig.drain(me);
    let answer = Rig::answer_to(&got, req).unwrap();
    let level = shown(&answer["configOptions"], "level");
    assert_eq!(level.as_deref(), Some("max"));
    assert_eq!(told(&got, "level"), Vec::<String>::new());
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "max")])));
    // Another is chosen elsewhere since: this one has its own.
    another(&mut rig, "s-9", u64::MAX, &[("level", "low")]);
    let (mut rig, me) = again(rig, &mut agent);
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume", "level=max"]);
}

#[test]
fn of_several_sessions_the_one_written_in_last_that_holds_a_level_says_it() {
    let (mut rig, mut agent) = left(None);
    another(&mut rig, "s-7", 7, &[("level", "low")]);
    another(&mut rig, "s-8", 8, &[("level", "max")]);
    another(&mut rig, "s-9", 9, &[("mode", "plan")]);
    let mut rig = rig.restarted();
    let me = rig.client();
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume", "level=max"]);
}

/// A mode in which the agent asks nothing, and a model, stay in the session they were chosen in.
#[test]
fn nothing_but_the_level_passes_from_one_session_to_another() {
    let last = [("level", "max"), ("mode", "plan"), ("llm", "deep")];
    let (mut rig, mut agent, me) = older(&last);
    let req = resume(&mut rig, me);
    let params = json!({ "sessionId": "s-1", "cwd": CWD });
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "level=max", "session/prompt"]);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let mode = shown(&answer["configOptions"], "mode");
    assert_eq!(mode.as_deref(), Some("ask"));
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "max")])));
    // Nor is it shown so before the harness opens it.
    let (mut rig, _, me) = older(&last);
    let req = rig.request(me, "session/options", params);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let mode = shown(&answer["configOptions"], "mode");
    assert_eq!(mode.as_deref(), Some("ask"));
    let model = shown(&answer["configOptions"], "model");
    assert_eq!(model.as_deref(), Some("fake/quick"));
}

/// What tells the level is its category, whatever its id: a mode called `level` is a mode.
#[test]
fn an_option_named_as_the_level_with_another_category_does_not_pass() {
    let (mut rig, mut agent, me) = older(&[("level", "max")]);
    agent.level_category = "mode";
    rig.facts.clear();
    let (mut rig, _) = (rig.restarted(), me);
    let me = rig.client();
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
    assert_eq!(recorded(&rig), None);
}

#[test]
fn with_no_level_known_nothing_is_set_and_nothing_recorded() {
    for last in [&[][..], &[("mode", "plan")]] {
        let (mut rig, mut agent, me) = older(last);
        prompt(&mut rig, me);
        let order = agent.answers(&mut rig);
        assert_eq!(order, ["session/resume", "session/prompt"]);
        assert_eq!(recorded(&rig), None);
    }
}

#[test]
fn a_session_in_which_nothing_was_chosen_keeps_its_harnesss_own_level() {
    let (mut rig, mut agent) = left(Some(SessionChoices::new()));
    another(&mut rig, "s-9", 9, &[("level", "max")]);
    let mut rig = rig.restarted();
    let me = rig.client();
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "session/prompt"]);
    assert_eq!(recorded(&rig), Some(&SessionChoices::new()));
}

/// The harness's own default chosen by hand is a choice: it is taken as any other, though there is
/// nothing to set, and a later one elsewhere does not change it.
#[test]
fn a_default_chosen_by_hand_is_the_last_choice() {
    let (mut rig, mut agent, me) = older(&[("level", "high")]);
    another(&mut rig, "s-8", 8, &[("level", "max")]);
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "high")])));
}

#[test]
fn a_level_the_person_sets_in_the_session_stands_over_the_guess() {
    let (mut rig, mut agent, me) = older(&[("level", "max")]);
    // Chosen before the harness has it open.
    resume(&mut rig, me);
    set(&mut rig, me, "level", "high");
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "level=max", "level=high"]);
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "high")])));
    let (mut rig, me) = again(rig, &mut agent);
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
}

/// The session's model has no level, or not that one: it waits for a model that has it, whether the
/// harness was known to have a level or not.
#[test]
fn a_level_the_model_has_not_is_not_set_and_not_forgotten() {
    for known in [true, false] {
        let (mut rig, mut agent, _) = older(&[("level", "max")]);
        if !known {
            rig.facts.clear();
        }
        let mut rig = rig.restarted();
        let me = rig.client();
        agent.left_with("model", "small");
        resume(&mut rig, me);
        assert_eq!(agent.answers(&mut rig), ["session/resume"], "{known}");
        set(&mut rig, me, "model", "fake/deep");
        let order = agent.answers(&mut rig);
        assert_eq!(order, ["model=deep", "level=max"], "{known}");
    }
    let (mut rig, mut agent, me) = older(&[("level", "beyond")]);
    let req = resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let level = shown(&answer["configOptions"], "level");
    assert_eq!(level.as_deref(), Some("high"));
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "beyond")])));
}

/// Its model changed by the harness itself to one with a level.
#[test]
fn a_level_the_harness_offers_later_is_set_then() {
    let (mut rig, mut agent, _) = older(&[("level", "max")]);
    rig.facts.clear();
    let mut rig = rig.restarted();
    let me = rig.client();
    agent.left_with("model", "small");
    resume(&mut rig, me);
    agent.answers(&mut rig);
    agent.changes(&mut rig, "model", "deep");
    assert_eq!(agent.answers(&mut rig), ["level=max"]);
    assert_eq!(recorded(&rig), Some(&chosen(&[("level", "max")])));
}

#[test]
fn a_guess_the_harness_refuses_is_dropped_for_good() {
    let (mut rig, mut agent, me) = older(&[("level", "max")]);
    agent.refuses = Some("max");
    prompt(&mut rig, me);
    let order = agent.answers(&mut rig);
    assert_eq!(order, ["session/resume", "level=max", "session/prompt"]);
    let (mut rig, me) = again(rig, &mut agent);
    resume(&mut rig, me);
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
}

/// Asked what opening it would give, before its harness runs at all.
#[test]
fn the_level_is_shown_before_the_harness_opens_the_session() {
    let (mut rig, _, me) = older(&[("level", "max")]);
    let params = json!({ "sessionId": "s-1", "cwd": CWD });
    let req = rig.request(me, "session/options", params);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let level = shown(&answer["configOptions"], "level");
    assert_eq!(level.as_deref(), Some("max"));
    // Asking changed nothing of the session.
    assert_eq!(recorded(&rig), None);
}

/// A harness that reads a session back shows it before it opens it: at that level from the first
/// answer, and no other is told.
#[test]
fn a_session_shown_before_it_is_opened_is_at_that_level_from_the_first_answer() {
    let (mut rig, mut agent) = (Rig::following(Some("/sessions")), Agent::default());
    rig.harness_meta = json!({ "sessionRead": { "supported": true, "filters": {} } });
    let me = rig.client();
    agent.starts(&mut rig, me);
    agent.has_a_turn(&mut rig, me);
    agent.forgets_options();
    rig.records.get_mut("s-1").unwrap().choices = None;
    another(&mut rig, "s-9", 9, &[("level", "max")]);
    let mut rig = rig.restarted();
    let me = rig.client();
    let page = json!({ "type": "_ai.localix/page" });
    let params = json!({ "sessionId": "s-1", "cwd": CWD, "mcpServers": [], "replayFrom": page });
    let req = rig.request(me, "session/resume", params);
    let read = rig.take("_session/read");
    rig.answer(&read, json!({}));
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let level = shown(&answer["configOptions"], "level");
    assert_eq!(level.as_deref(), Some("max"));
    assert_eq!(agent.answers(&mut rig), ["session/resume", "level=max"]);
    assert_eq!(told(&rig.drain(me), "level"), Vec::<String>::new());
}

/// The store cannot say what was chosen last: the session is opened as its harness has it.
#[test]
fn a_store_that_cannot_tell_the_last_choice_keeps_no_session_shut() {
    let (mut rig, mut agent, me) = older(&[("level", "max")]);
    rig.store_held = Some(Vec::new());
    let req = resume(&mut rig, me);
    // The gate reads the record too, for where the session is.
    let ask = loop {
        let (ask, call) = rig.store_held.as_mut().unwrap().remove(0);
        if call == StoreCall::LastChosen(fake()) {
            break ask;
        }
        let answer = rig.store(call);
        rig.feed(Input::Store(ask, answer));
    };
    rig.store_held = None;
    let failed = StoreAnswer::Failed("the disk is gone".to_owned());
    rig.feed(Input::Store(ask, failed));
    assert_eq!(agent.answers(&mut rig), ["session/resume"]);
    assert!(Rig::answer_to(&rig.drain(me), req).is_ok());
    let said = (rig.logs.iter()).any(|log| log.event == "session.last_chosen_unread");
    assert!(said);
}
