//! `_ai.localix/session/app` and `_ai.localix/apps/icon` (D5): the program a session is at work in is
//! kept with it, told in the list as `ai.localix/app`, and its picture read when a device asks. The core in process, the store a map.

#![allow(
    clippy::unwrap_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test code: a broken expectation is the test's failure"
)]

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

use localixd_contracts::access::{Capability, Decision, DeviceGrant};
use localixd_core::ConnId;
use rig::{Got, Rig};
use serde_json::{Value, json};

const APP: &str = "_ai.localix/session/app";
const ICON: &str = "_ai.localix/apps/icon";
/// The bytes a PNG starts with.
const PNG: &str = "iVBORw0KGgo=";

fn says(rig: &mut Rig, me: ConnId, id: &str, app: Value) -> Result<Value, i32> {
    let mut params = json!({ "sessionId": id });
    params["app"] = app;
    let req = rig.request(me, APP, params);
    Rig::answer_to(&rig.got[&me], req)
}

/// What the list told `conn` since it was last read: the operation and the program.
fn told(rig: &mut Rig, conn: ConnId) -> Vec<(Value, Value)> {
    let changed = |got: &Got| match got {
        Got::Note("_ai.localix/sessions/changed", note) => Some((
            note["op"].clone(),
            note["session"]["_meta"]["ai.localix/app"].clone(),
        )),
        Got::Note(..) | Got::Answer(..) | Got::Ask(..) | Got::Withdraw(_) => None,
    };
    rig.drain(conn).iter().filter_map(changed).collect()
}

/// The programs of the list.
fn listed(rig: &mut Rig, me: ConnId) -> Vec<Value> {
    let req = rig.request(me, "session/list", json!({}));
    let answer = Rig::answer_to(&rig.drain(me), req).unwrap();
    let sessions = answer["sessions"].as_array().unwrap().iter();
    sessions
        .map(|session| session["_meta"]["ai.localix/app"].clone())
        .collect()
}

/// A session with a turn, so in the list.
fn turned(rig: &mut Rig, me: ConnId) -> String {
    let id = rig.new_session(me, "h-1");
    let running = json!({ "sessionUpdate": "state_update", "state": "running" });
    rig.update("h-1", &running);
    rig.drain(me);
    id
}

#[test]
fn the_program_is_kept_listed_and_told_once() {
    let mut rig = Rig::new();
    let (me, other) = (rig.client(), rig.client());
    let id = turned(&mut rig, me);
    rig.drain(other);
    let editor = json!({ "id": "app.editor", "name": "Editor" });
    assert_eq!(says(&mut rig, me, &id, editor.clone()), Ok(json!({})));
    assert_eq!(told(&mut rig, other), [(json!("updated"), editor.clone())]);
    // Said again: nobody is told what they know.
    assert_eq!(says(&mut rig, me, &id, editor.clone()), Ok(json!({})));
    assert_eq!(told(&mut rig, other), []);
    assert_eq!(listed(&mut rig, other), [editor]);
    assert!(rig.records[&id].listed.app.is_some(), "kept with it");
    rig.drain(me);
    assert_eq!(says(&mut rig, me, &id, Value::Null), Ok(json!({})));
    assert_eq!(told(&mut rig, me), [(json!("updated"), Value::Null)]);
    assert_eq!(listed(&mut rig, me), [Value::Null]);
    assert_eq!(rig.records[&id].listed.app, None);
}

#[test]
fn a_session_with_no_turn_is_listed_with_its_program_once_it_has_one() {
    let mut rig = Rig::new();
    let me = rig.client();
    let id = rig.new_session(me, "h-1");
    let editor = json!({ "id": "app.editor", "name": "Editor" });
    assert_eq!(says(&mut rig, me, &id, editor.clone()), Ok(json!({})));
    assert_eq!(told(&mut rig, me), []);
    let running = json!({ "sessionUpdate": "state_update", "state": "running" });
    rig.update("h-1", &running);
    assert_eq!(told(&mut rig, me)[0], (json!("created"), editor));
}

#[test]
fn a_program_s_picture_is_kept_and_read() {
    let mut rig = Rig::new();
    let me = rig.client();
    let id = turned(&mut rig, me);
    let icon = |rig: &mut Rig, app: &str| {
        let req = rig.request(me, ICON, json!({ "id": app }));
        Rig::answer_to(&rig.drain(me), req).unwrap()["icon"].clone()
    };
    assert_eq!(icon(&mut rig, "app.editor"), Value::Null);
    let app = json!({ "id": "app.editor", "name": "Editor", "icon": PNG });
    assert_eq!(says(&mut rig, me, &id, app), Ok(json!({})));
    let (_, told) = told(&mut rig, me).remove(0);
    assert_eq!(told, json!({ "id": "app.editor", "name": "Editor" }));
    assert_eq!(icon(&mut rig, "app.editor"), PNG);
    // Said again with none, the picture stays.
    let app = json!({ "id": "app.editor", "name": "Editor" });
    assert_eq!(says(&mut rig, me, &id, app), Ok(json!({})));
    assert_eq!(icon(&mut rig, "app.editor"), PNG);
}

#[test]
fn a_session_the_daemon_does_not_know_and_a_device_that_may_not_are_refused() {
    let mut rig = Rig::new();
    let me = rig.client();
    let editor = json!({ "id": "app.editor", "name": "Editor" });
    assert_eq!(says(&mut rig, me, "s-404", editor.clone()), Err(-32002));
    let id = turned(&mut rig, me);
    let without = |capability| {
        let mut grant = DeviceGrant::owner();
        grant.decisions = grant.decisions.with(capability, Decision::Deny);
        grant
    };
    let viewer = rig.client_with(without(Capability::SessionsPrompt));
    assert_eq!(says(&mut rig, viewer, &id, editor), Err(-32003));
    let blind = rig.client_with(without(Capability::SessionsRead));
    let req = rig.request(blind, ICON, json!({ "id": "app.editor" }));
    assert_eq!(Rig::answer_to(&rig.drain(blind), req), Err(-32003));
    let long = json!({ "id": "a".repeat(5_000), "name": "Editor" });
    assert_eq!(says(&mut rig, me, &id, long), Err(-32602));
}
