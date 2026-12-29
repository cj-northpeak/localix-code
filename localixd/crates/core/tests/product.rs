//! Sessions by product (`ai.localix/product`, LXD-065): what a client that says whose it is makes, is
//! shown and is told, beside another product's client and one that says nothing. The core in process,
//! the harness answered by the test.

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
#[path = "sessions/updates.rs"]
#[allow(
    dead_code,
    reason = "shared by several test targets, each using part of it"
)]
mod updates;

use kit::boot;
use localixd_contracts::access::DeviceGrant;
use localixd_core::{Came, ClientEvent, ConnId, Core, Input};
use rig::{CWD, Got, Rig};
use serde_json::{Value, json};
use updates::state;

const PRODUCT: &str = "ai.localix/product";

/// A connection that greets with this under the product's key: it, and the greeting's answer.
fn greeted(rig: &mut Rig, product: &Value) -> (ConnId, Result<Value, i32>) {
    rig.conns += 1;
    let conn = ConnId::new(rig.conns);
    let opened = ClientEvent::Opened(Box::new(DeviceGrant::local()), Came::Here);
    rig.feed(Input::Client(conn, opened));
    let mut meta = json!(localixd_contracts::meta::advertisement());
    meta[PRODUCT] = product.clone();
    let hello = json!({ "protocolVersion": 2, "capabilities": { "_meta": meta },
        "info": { "name": "t", "version": "0" } });
    let req = rig.request(conn, "initialize", hello);
    let answer = Rig::answer_to(&rig.drain(conn), req);
    (conn, answer)
}

fn client_of(rig: &mut Rig, key: &str) -> ConnId {
    let (conn, answer) = greeted(rig, &json!({ "key": key }));
    answer.unwrap();
    conn
}

/// A session of `conn` with one turn over, which its harness knows as `theirs`: its id.
fn talked(rig: &mut Rig, conn: ConnId, theirs: &str) -> String {
    let id = rig.new_session(conn, theirs);
    rig.update(theirs, &state("running"));
    rig.update(theirs, &state("idle"));
    id
}

/// `session/list` as `conn` is given it: each session and whose it is said to be.
fn listed(rig: &mut Rig, conn: ConnId) -> Vec<(String, Value)> {
    let req = rig.request(conn, "session/list", json!({}));
    let answer = Rig::answer_to(&rig.drain(conn), req).unwrap();
    let mut sessions: Vec<_> = (answer["sessions"].as_array().unwrap().iter())
        .map(|entry| {
            let id = entry["sessionId"].as_str().unwrap().to_owned();
            (id, entry["_meta"][PRODUCT].clone())
        })
        .collect();
    sessions.sort_by(|one, other| one.0.cmp(&other.0));
    sessions
}

/// The sessions `conn` was told of.
fn told(rig: &mut Rig, conn: ConnId) -> Vec<String> {
    let got = rig.drain(conn);
    let mut told: Vec<_> = (got.iter())
        .filter_map(|got| match got {
            Got::Note("_ai.localix/sessions/changed", note) => note["sessionId"].as_str(),
            Got::Note(..) | Got::Answer(..) | Got::Ask(..) | Got::Withdraw(_) => None,
        })
        .map(str::to_owned)
        .collect();
    told.dedup();
    told
}

#[test]
fn a_product_is_shown_and_told_of_its_own_and_a_client_of_none_of_every_one() {
    let mut rig = Rig::new();
    let (shop, beside) = (
        client_of(&mut rig, "shop-watch"),
        client_of(&mut rig, "shop-watch"),
    );
    let (notes, plain) = (client_of(&mut rig, "notes"), rig.client());
    let of_shop = talked(&mut rig, shop, "h-1");
    let of_notes = talked(&mut rig, notes, "h-2");
    let of_none = talked(&mut rig, plain, "h-3");
    assert_eq!(told(&mut rig, beside), [of_shop.as_str()]);
    let shops = vec![(of_shop, json!("shop-watch"))];
    assert_eq!(listed(&mut rig, shop), shops, "another client of it too");
    assert_eq!(listed(&mut rig, beside), shops);
    let own = vec![(of_notes, json!("notes"))];
    assert_eq!(listed(&mut rig, notes), own);
    let all = [shops, own, vec![(of_none, Value::Null)]].concat();
    assert_eq!(listed(&mut rig, plain), all);
}

#[test]
fn a_product_may_ask_for_the_sessions_of_none_beside_its_own() {
    let mut rig = Rig::new();
    let plain = rig.client();
    let before = talked(&mut rig, plain, "h-1");
    let (editor, answer) = greeted(&mut rig, &json!({ "key": "editor", "unclaimed": true }));
    answer.unwrap();
    let other = client_of(&mut rig, "notes");
    talked(&mut rig, other, "h-2");
    let own = talked(&mut rig, editor, "h-3");
    let want = vec![(before, Value::Null), (own, json!("editor"))];
    assert_eq!(listed(&mut rig, editor), want);
}

#[test]
fn a_session_is_opened_by_its_id_and_stays_whose_it_was() {
    let mut rig = Rig::new();
    let shop = client_of(&mut rig, "shop-watch");
    let id = talked(&mut rig, shop, "h-1");
    let notes = client_of(&mut rig, "notes");
    let params = json!({ "sessionId": id, "cwd": CWD, "mcpServers": [] });
    let req = rig.request(notes, "session/resume", params);
    assert!(Rig::answer_to(&rig.drain(notes), req).is_ok(), "no right");
    rig.update("h-1", &state("running"));
    rig.update("h-1", &state("idle"));
    assert_eq!(told(&mut rig, notes), Vec::<String>::new());
    assert_eq!(listed(&mut rig, notes), []);
    assert_eq!(listed(&mut rig, shop), [(id, json!("shop-watch"))]);
}

#[test]
fn a_daemon_started_again_knows_whose_each_is() {
    let mut rig = Rig::new();
    let shop = client_of(&mut rig, "shop-watch");
    let id = talked(&mut rig, shop, "h-1");
    let mut start = boot(&rig, None);
    start.listed = rig.records.values().cloned().collect();
    rig.core = Core::new(start);
    let (shop, notes) = (
        client_of(&mut rig, "shop-watch"),
        client_of(&mut rig, "notes"),
    );
    assert_eq!(listed(&mut rig, shop), [(id, json!("shop-watch"))]);
    assert_eq!(listed(&mut rig, notes), []);
}

#[test]
fn a_product_that_cannot_be_read_is_refused_as_it_connects() {
    let mut rig = Rig::new();
    let long = "a".repeat(65);
    for bad in [
        json!("editor"),
        json!({}),
        json!({ "key": "" }),
        json!({ "key": "Shop Watch" }),
        json!({ "key": "-shop" }),
        json!({ "key": long }),
        json!({ "key": "shop", "unclaimed": false }),
    ] {
        let (_, answer) = greeted(&mut rig, &bad);
        assert_eq!(answer, Err(-32602), "{bad}");
    }
}
