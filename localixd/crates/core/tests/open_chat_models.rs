//! An open chat's model picker has the models its agent offers now (`sessions/picker.rs`,
//! `sessions/fresh.rs`): a chat's own list is of the moment it was opened, so the agent's comes
//! first, then what the chat alone has, and a model of either is taken. The core in process, the
//! harness answered by the test.

#![allow(
    clippy::unwrap_used,
    clippy::panic,
    reason = "test code: a broken expectation is the test's failure"
)]

#[path = "learned/kit.rs"]
#[allow(
    dead_code,
    reason = "shared by several test targets, each using part of it"
)]
mod kit;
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

use kit::{HOME, boot, check, groups, learning, offered, started, strings};
use localixd_contracts::acp::Error;
use localixd_contracts::frame::Inbound;
use localixd_core::{ConnId, Core, Ended, HarnessEvent, Input};
use rig::{CWD, Got, Rig};
use serde_json::json;

const MINUTE: u64 = 60_000;

/// The process started last ends, as one the daemon stopped does.
fn ended(rig: &mut Rig) {
    let ended = Ended {
        code: Some(0),
        signal: None,
        stopped: true,
    };
    let conn = rig.harness.unwrap();
    rig.feed(Input::Harness(conn, HarnessEvent::Ended(ended)));
}

/// A rig whose harness `fake`, of the build `1`, was learned to offer `old`, and stopped.
fn known() -> Rig {
    let mut rig = learning(&["fake"], true);
    rig.harnesses[0].checked.build = Some("1".to_owned());
    rig.harness_caps = json!({ "session": { "options": {}, "close": {} } });
    rig.core = Core::new(boot(&rig, Some(HOME)));
    started(&mut rig);
    let asked = rig.take("session/options");
    rig.answer(&asked, offered(&["old"]));
    ended(&mut rig);
    rig
}

/// A client shows a new chat in the default harness, which answers `models`: its process runs
/// from now, with a spare made of the same models.
fn drafted(rig: &mut Rig, me: ConnId, models: &[&str]) {
    let _groups = groups(rig, me, &offered(models));
    let spare = rig.take("session/new");
    let mut made = offered(models);
    made["sessionId"] = json!("spare");
    rig.answer(&spare, made);
}

/// A chat begun in `me` from the spare `drafted` had made, its id; the harness makes the next.
fn chat(rig: &mut Rig, me: ConnId) -> String {
    let params = json!({ "cwd": CWD, "mcpServers": [] });
    let req = rig.request(me, "session/new", params);
    let next = rig.take("session/new");
    let mut made = offered(&["old"]);
    made["sessionId"] = json!("next");
    rig.answer(&next, made);
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    answer["sessionId"].as_str().unwrap().to_owned()
}

/// A model picker opens in `me`: the client asks for the harnesses checked again.
fn opens(rig: &mut Rig, me: ConnId) {
    let params = json!({});
    let _checked = rig.request(me, "_ai.localix/harnesses/refresh", params);
}

/// The harness was upgraded in place: the next check finds another build of the same version.
fn upgraded(rig: &mut Rig, build: &str) {
    rig.harnesses[0].checked.build = Some(build.to_owned());
    check(rig, Input::Started { path: Vec::new() });
}

/// The values of the model picker in the last `config_option_update` told `me`.
fn redrawn(rig: &mut Rig, me: ConnId) -> Option<Vec<String>> {
    (rig.drain(me).into_iter().rev()).find_map(|got| match got {
        Got::Note("session/update", params)
            if params["update"]["sessionUpdate"] == "config_option_update" =>
        {
            let own = &params["update"]["configOptions"][0]["options"][0]["options"];
            let values = own.as_array().unwrap().iter();
            Some(
                values
                    .map(|model| model["value"].as_str().unwrap().to_owned())
                    .collect(),
            )
        }
        Got::Answer(..) | Got::Note(..) | Got::Ask(..) | Got::Withdraw(_) => None,
    })
}

/// As it was on 2026-12-26: a chat opened while the subscription had lapsed offered no Opus after
/// it was paid, until the chat was opened in another process.
#[test]
fn an_open_chat_offers_the_models_its_agent_has_now_and_takes_one() {
    let mut rig = known();
    let me = rig.client();
    drafted(&mut rig, me, &["old"]);
    let session = chat(&mut rig, me);
    rig.now = MINUTE;
    opens(&mut rig, me);
    let asked = rig.take("session/options");
    rig.answer(&asked, offered(&["new", "other"]));
    assert_eq!(
        redrawn(&mut rig, me).unwrap(),
        strings(&["fake/new", "fake/other", "fake/old"]),
        "the agent's list, then what the chat alone has"
    );
    let set = json!({ "sessionId": session, "configId": "model", "type": "id",
        "value": "fake/new" });
    let set = rig.request(me, "session/set_config_option", set);
    let asked = rig.take("session/set_config_option");
    assert_eq!(asked.params["value"], "new");
    rig.answer(&asked, offered(&["old"]));
    assert!(Rig::answer_to(&rig.drain(me), set).is_ok());
}

#[test]
fn a_model_neither_the_agent_nor_the_chat_has_is_refused() {
    let mut rig = known();
    let me = rig.client();
    drafted(&mut rig, me, &["old"]);
    let session = chat(&mut rig, me);
    let set = json!({ "sessionId": session, "configId": "model", "type": "id",
        "value": "fake/none" });
    let set = rig.request(me, "session/set_config_option", set);
    assert!(Rig::answer_to(&rig.drain(me), set).is_err());
    assert!(!rig.was_asked("session/set_config_option"));
}

/// A chat stays on the screen as its agent's old process gives way: a model picked in it opens
/// it in the new process first, as a prompt would, and is set there.
#[test]
fn a_model_picked_in_a_chat_whose_process_gave_way_opens_it_again_and_is_set() {
    let mut rig = known();
    let me = rig.client();
    drafted(&mut rig, me, &["old"]);
    let session = chat(&mut rig, me);
    upgraded(&mut rig, "2");
    ended(&mut rig);
    let learned = rig.take("session/options");
    rig.answer(&learned, offered(&["new", "old"]));
    let set = json!({ "sessionId": session, "configId": "model", "type": "id",
        "value": "fake/new" });
    let set = rig.request(me, "session/set_config_option", set);
    assert!(
        !rig.was_asked("session/set_config_option"),
        "not before the session is open there"
    );
    let resumed = rig.take("session/resume");
    assert_eq!(resumed.params["sessionId"], "spare");
    rig.answer(&resumed, offered(&["new", "old"]));
    let asked = rig.take("session/set_config_option");
    assert_eq!(asked.params["value"], "new");
    rig.answer(&asked, offered(&["new", "old"]));
    assert!(Rig::answer_to(&rig.drain(me), set).is_ok());
}

/// The session cannot be opened in the new process: the pick is answered with why, not left.
#[test]
fn a_model_picked_in_a_chat_that_does_not_open_again_is_answered() {
    let mut rig = known();
    let me = rig.client();
    drafted(&mut rig, me, &["old"]);
    let session = chat(&mut rig, me);
    let prompt = json!({ "sessionId": session, "prompt": [] });
    let _turn = rig.request(me, "session/prompt", prompt);
    let turn = rig.take("session/prompt");
    rig.answer(&turn, json!({ "messageId": "m" }));
    rig.update(
        "spare",
        &json!({ "sessionUpdate": "state_update", "state": "idle", "stopReason": "end_turn" }),
    );
    upgraded(&mut rig, "2");
    ended(&mut rig);
    let set = json!({ "sessionId": session, "configId": "model", "type": "id", "value": "old" });
    let set = rig.request(me, "session/set_config_option", set);
    let resumed = rig.take("session/resume");
    rig.feed(Input::from_harness(
        resumed.conn,
        Inbound::Answer {
            ask: resumed.ask,
            result: Err(Error::internal_error()),
        },
    ));
    assert!(Rig::answer_to(&rig.drain(me), set).is_err());
    assert!(!rig.was_asked("session/set_config_option"));
}
