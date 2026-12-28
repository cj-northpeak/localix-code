//! An application's own sessions (`ai.localix/kind`, LXD-062), each as its whole conversation. A
//! question (`system`) says what it is, answers as any session does, is in no list during its turn or
//! after, and is no more once it is closed. A dialog that stays (`aside`) is as unlisted, is opened
//! again once it was closed, and is no more once it is deleted. Beside them, a product's own
//! (`ai.localix/product`, LXD-065): listed to that product and to no other, by a later daemon too.

use localixd_conformance::{Daemon, Failure, Outcome, ensure};
use serde_json::{Value, json};

/// What of the case's trace is noise and what is an id or a temporary folder, renamed by first
/// appearance; `None` for the cases of other files.
pub(crate) fn shape(case: &str) -> Option<(&'static [&'static str], &'static [&'static str])> {
    let ours = [
        "session_system_asked_and_gone",
        "session_aside_asked_left_and_gone_on_with",
        "sessions_listed_to_their_product",
    ];
    ours.contains(&case).then_some((NOISE, IDS))
}

/// The moments of its updates, and of its place in a list.
const NOISE: &[&str] = &[
    "/params/_meta/ai.localix~1at",
    "/params/session/updatedAt",
    "/params/session/_meta/ai.localix~1turn/since",
    "/params/session/_meta/ai.localix~1turn/turnId",
    "/result/sessions/0/updatedAt",
    "/result/sessions/0/_meta/ai.localix~1turn/since",
];

/// The session's ids, its folder, its prompt's key, and the cursors (a random epoch per daemon).
const IDS: &[&str] = &[
    "/params/cwd",
    "/params/sessionId",
    "/params/_meta/ai.localix~1cursor",
    "/params/update/_meta/ai.localix~1prompt/idempotencyKey",
    "/result/sessionId",
    "/result/sessions/0/sessionId",
    "/result/sessions/0/cwd",
    "/params/cursor",
    "/params/session/sessionId",
    "/params/session/cwd",
    "/result/_meta/ai.localix~1list/cursor",
    "/error/data/sessionId",
];

fn greeted(daemon: &mut Daemon, meta: &Value) -> Outcome {
    let info = json!({ "name": "localixd-conformance", "version": "0" });
    let capabilities = json!({ "_meta": meta });
    let hello = json!({ "protocolVersion": 2, "capabilities": capabilities, "info": info });
    daemon.request("initialize", &hello).map(drop)
}

/// A session of `kind`, made and asked once, in no list: the folder it is in and its id.
fn asked(daemon: &mut Daemon, kind: &str) -> Result<(String, Value), Failure> {
    greeted(daemon, &json!(localixd_contracts::meta::advertisement()))?;
    let cwd = crate::v1::work(daemon);
    let about = json!({ "ai.localix/kind": kind });
    let made = daemon.request(
        "session/new",
        &json!({ "cwd": cwd, "mcpServers": [], "_meta": about }),
    )?;
    ensure(made["result"]["_meta"]["ai.localix/kind"] == kind, || {
        format!("its kind: {made}")
    })?;
    let id = made["result"]["sessionId"].clone();
    crate::reopen::turn(daemon, &id, "hi")?;
    unlisted(daemon)?;
    Ok((cwd, id))
}

fn unlisted(daemon: &mut Daemon) -> Outcome {
    let listed = daemon.request("session/list", &json!({}))?;
    ensure(listed["result"]["sessions"] == json!([]), || {
        format!("in a list: {listed}")
    })
}

/// The session opened again, as its client asks for it.
fn opened(daemon: &mut Daemon, (cwd, id): &(String, Value)) -> Result<Value, Failure> {
    let again = json!({ "sessionId": id, "cwd": cwd, "mcpServers": [] });
    daemon.request("session/resume", &again)
}

pub(crate) fn session_system_asked_and_gone(daemon: &mut Daemon) -> Outcome {
    let question = asked(daemon, "system")?;
    daemon.request("session/close", &json!({ "sessionId": question.1 }))?;
    no_more(daemon, &question)
}

pub(crate) fn session_aside_asked_left_and_gone_on_with(daemon: &mut Daemon) -> Outcome {
    let dialog = asked(daemon, "aside")?;
    daemon.request("session/close", &json!({ "sessionId": dialog.1 }))?;
    let again = opened(daemon, &dialog)?;
    ensure(
        again["result"]["_meta"]["ai.localix/kind"] == "aside",
        || format!("opened again: {again}"),
    )?;
    crate::reopen::turn(daemon, &dialog.1, "and then")?;
    unlisted(daemon)?;
    let deleted = daemon.request("session/delete", &json!({ "sessionId": dialog.1 }))?;
    ensure(deleted.get("result").is_some(), || {
        format!("not deleted: {deleted}")
    })?;
    no_more(daemon, &dialog)
}

fn no_more(daemon: &mut Daemon, session: &(String, Value)) -> Outcome {
    let gone = opened(daemon, session)?;
    ensure(gone["error"]["code"] == -32002, || {
        format!("still there: {gone}")
    })
}

/// Greets as a client of `product`, and reads the list it is given.
fn listed_to(daemon: &mut Daemon, product: &Value) -> Result<Value, Failure> {
    let mut meta = json!(localixd_contracts::meta::advertisement());
    meta["ai.localix/product"] = product.clone();
    greeted(daemon, &meta)?;
    let listed = daemon.request("session/list", &json!({}))?;
    Ok(listed["result"]["sessions"].clone())
}

/// One product's client makes a session and talks in it. The next daemon on the folder lists it to
/// that product and says whose it is, and to another product, shown nobody's sessions too, does not.
pub(crate) fn sessions_listed_to_their_product(daemon: &mut Daemon) -> Outcome {
    let (shop, notes) = (
        json!({ "key": "shop-watch" }),
        json!({ "key": "notes", "unclaimed": true }),
    );
    ensure(listed_to(daemon, &shop)? == json!([]), || "at first".into())?;
    let cwd = crate::v1::work(daemon);
    let made = daemon.request("session/new", &json!({ "cwd": cwd, "mcpServers": [] }))?;
    let id = made["result"]["sessionId"].clone();
    crate::reopen::turn(daemon, &id, "hi")?;
    daemon.restart()?;
    let others = listed_to(daemon, &notes)?;
    ensure(others == json!([]), || format!("to another: {others}"))?;
    daemon.restart()?;
    let own = listed_to(daemon, &shop)?;
    ensure(
        own[0]["sessionId"] == id && own[0]["_meta"]["ai.localix/product"] == "shop-watch",
        || format!("to its own: {own}"),
    )
}
