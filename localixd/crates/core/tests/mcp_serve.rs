//! `_ai.localix/mcp/serve`: a client on this machine serves a server to every chat with none of its
//! own open, so a chat begun on another device finds its tools there; and who may not, how many, and
//! until when.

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

use localixd_contracts::access::DeviceGrant;
use localixd_contracts::frame::{AskId, ReqId};
use localixd_contracts::ids::DeviceId;
use localixd_core::{ConnId, Input, McpCall, McpCallId, McpReply};
use rig::{CWD, Got, Rig};
use serde_json::{Value, json};

const BASE: &str = "http://127.0.0.1:4100/mcp/secret";

fn phone(rig: &mut Rig) -> ConnId {
    rig.client_with(DeviceGrant {
        device: DeviceId::try_from("web-3fa2c9d1".to_owned()).unwrap(),
        ..DeviceGrant::owner()
    })
}

fn serves(rig: &mut Rig, conn: ConnId, name: &str) -> Result<Value, i32> {
    let req: ReqId = rig.request(
        conn,
        "_ai.localix/mcp/serve",
        json!({ "name": name, "serverId": format!("{name}/app") }),
    );
    Rig::answer_to(&rig.drain(conn), req)
}

/// `conn` begins a chat that names a `window` of its own: the chat, and where its harness reaches it.
fn chat(rig: &mut Rig, conn: ConnId) -> (String, String) {
    let servers = json!([{ "type": "acp", "name": "window", "serverId": "window/phone" }]);
    let params = json!({ "cwd": CWD, "mcpServers": servers });
    let req = rig.request(conn, "session/new", params);
    let asked = rig.take("session/new");
    let url = asked.params["mcpServers"][0]["url"].as_str().unwrap();
    rig.answer(&asked, json!({ "sessionId": "h-1", "configOptions": [] }));
    let answer = Rig::answer_to(&rig.drain(conn), req).unwrap();
    (
        answer["sessionId"].as_str().unwrap().to_owned(),
        url.to_owned(),
    )
}

/// What a harness's `tools/call` is answered when nobody serves the window.
fn closed_window(reply: Option<McpReply>) -> bool {
    let Some(McpReply::Answer(answer)) = reply else {
        return false;
    };
    answer["result"]["isError"] == true
}

fn post(rig: &mut Rig, number: u64, url: &str, message: Value) -> Option<McpReply> {
    let Some((chat, server)) = url
        .strip_prefix(&format!("{BASE}/"))
        .and_then(|rest| rest.split_once('/'))
    else {
        panic!("an address the bridge gives: {url}")
    };
    let id = McpCallId::new(number);
    rig.feed(Input::Mcp(McpCall {
        id,
        chat: chat.to_owned(),
        server: server.to_owned(),
        message,
    }));
    rig.mcp
        .iter()
        .find(|(call, _)| *call == id)
        .map(|(_, reply)| reply.clone())
}

fn request(id: u64, method: &str) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": {} })
}

/// The calls `conn` was asked, by the server they name.
fn asked_mcp(rig: &mut Rig, conn: ConnId) -> Vec<(AskId, Value)> {
    let of = |got| match got {
        Got::Ask(ask, "mcp/message", params) => Some((ask, params["serverId"].clone())),
        Got::Answer(..) | Got::Note(..) | Got::Ask(..) | Got::Withdraw(_) => None,
    };
    rig.drain(conn).into_iter().filter_map(of).collect()
}

#[test]
fn a_window_with_no_chat_open_serves_a_chat_of_another_device_until_it_closes() {
    let mut rig = Rig::new().bridged(BASE);
    let window = rig.client();
    // Said twice, as after a reload of the page: no error, and one call for one asked.
    assert_eq!(serves(&mut rig, window, "window"), Ok(json!({})));
    assert_eq!(serves(&mut rig, window, "window"), Ok(json!({})));
    let phone = phone(&mut rig);
    let (chat, url) = chat(&mut rig, phone);
    let _ = post(&mut rig, 1, &url, request(1, "tools/call"));
    let asks = asked_mcp(&mut rig, window);
    let [(ask, server)] = &asks[..] else {
        panic!("one call: {asks:?}")
    };
    assert_eq!(*server, format!("window/{chat}"));
    let said = json!({ "result": { "content": [{ "type": "text", "text": "done" }] } });
    rig.answer_ask(window, *ask, said);
    let Some((_, McpReply::Answer(answer))) = rig.mcp.last() else {
        panic!("the harness is answered: {:?}", rig.mcp)
    };
    assert_eq!(answer["result"]["content"][0]["text"], "done");
    assert_eq!(asked_mcp(&mut rig, phone), []);

    rig.close(window);
    let _ = post(&mut rig, 2, &url, request(2, "tools/call"));
    let asks = asked_mcp(&mut rig, phone);
    assert_eq!(asks[0].1, "window/phone", "the chat's own client again");
    rig.close(phone);
    let reply = post(&mut rig, 3, &url, request(3, "tools/call"));
    assert!(closed_window(reply));
}

#[test]
fn only_the_machine_s_own_client_serves_and_so_many_at_most() {
    let mut rig = Rig::new().bridged(BASE);
    let phone = phone(&mut rig);
    assert_eq!(serves(&mut rig, phone, "window"), Err(-32003));
    let browser = rig.client_with(DeviceGrant::browser("/work/chrome".to_owned()));
    assert_eq!(serves(&mut rig, browser, "window"), Err(-32003));
    let window = rig.client();
    assert_eq!(serves(&mut rig, window, ""), Err(-32602));
    for number in 0..32 {
        let name = format!("tools-{number}");
        assert_eq!(serves(&mut rig, window, &name), Ok(json!({})));
    }
    assert_eq!(serves(&mut rig, window, "one-more"), Err(-32602));
    assert_eq!(serves(&mut rig, window, "tools-3"), Ok(json!({})));
}
