//! What programs on this machine say to the daemon (docs/protocol.md): the program a session is at
//! work in, told in the list and kept, its picture; and a server served to every chat before any is
//! open. A chat of another device reaching that server is in the core's `tests/mcp_serve.rs`.

use localixd_conformance::{Daemon, Outcome, ensure};
use serde_json::{Value, json};

/// A session's program with its picture: told as `updated` without the picture, which is read
/// apart; none for a program never said; then the session is at work in none.
pub(crate) fn session_app_told_and_pictured(daemon: &mut Daemon) -> Outcome {
    let id = crate::acp::session(daemon)?;
    crate::reopen::turn(daemon, &id, "hi")?;
    let png = "iVBORw0KGgo=";
    let app = json!({ "id": "app.editor", "name": "Editor", "icon": png });
    says(daemon, &id, &app)?;
    says(daemon, &id, &Value::Null)?;
    let icon = daemon.request("_ai.localix/apps/icon", &json!({ "id": "app.editor" }))?;
    ensure(icon["result"]["icon"] == png, || format!("kept: {icon}"))?;
    let none = daemon.request("_ai.localix/apps/icon", &json!({ "id": "app.other" }))?;
    ensure(none["result"]["icon"].is_null(), || {
        format!("none kept: {none}")
    })?;
    let stray = json!({ "sessionId": "6f1c2a9e-3b7d-4e21-9c4f-8a2d5e7b1c03", "app": null });
    let stray = daemon.request("_ai.localix/session/app", &stray)?;
    ensure(stray["error"]["code"] == -32002, || {
        format!("stray: {stray}")
    })
}

fn says(daemon: &mut Daemon, id: &Value, app: &Value) -> Outcome {
    let said = json!({ "sessionId": id, "app": app });
    let said = daemon.request("_ai.localix/session/app", &said)?;
    ensure(said["result"] == json!({}), || format!("said: {said}"))
}

/// `initialize` says the daemon takes it, and it may be said twice.
pub(crate) fn mcp_served_to_every_chat(daemon: &mut Daemon) -> Outcome {
    let info = json!({ "name": "localixd-conformance", "version": "0" });
    let capabilities = json!({ "_meta": localixd_contracts::meta::advertisement() });
    let init = json!({ "protocolVersion": 2, "capabilities": capabilities, "info": info });
    let answer = daemon.request("initialize", &init)?;
    let offered = &answer["result"]["_meta"]["ai.localix/daemon"]["mcpServe"];
    ensure(*offered == true, || format!("offered: {answer}"))?;
    let serve = json!({ "name": "window", "serverId": "window/app" });
    for _ in 0..2 {
        let served = daemon.request("_ai.localix/mcp/serve", &serve)?;
        ensure(served["result"] == json!({}), || {
            format!("served: {served}")
        })?;
    }
    let nameless = json!({ "name": "", "serverId": "window/app" });
    let refused = daemon.request("_ai.localix/mcp/serve", &nameless)?;
    ensure(refused["error"]["code"] == -32602, || format!("{refused}"))
}
