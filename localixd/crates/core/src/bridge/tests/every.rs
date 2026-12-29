//! A server its client serves to every chat of the machine, and a client that says it serves one to none.

use super::*;

/// `name` declared as a server its client serves to every chat.
pub(super) fn everywhere(name: &str, id: &str) -> Value {
    let meta = json!({ "ai.localix/everyChat": true });
    json!([{ "type": "acp", "name": name, "serverId": id, "_meta": meta }])
}

#[test]
fn a_server_said_to_be_every_chats_serves_one_started_elsewhere_whatever_its_name() {
    let mut bridge = Bridge::default();
    let (desk, browser, phone) = (ConnId::new(1), ConnId::new(2), ConnId::new(3));
    let [own, away] = ["s-own", "s-away"].map(|id| Chat::Session(SessionId::new(id.into())));
    bridge.declare(&away, phone, Place::Away, &acp("trades", "p-1"));
    let of = |bridge: &Bridge| {
        let holder = bridge.holder(&away, "trades", |_| true);
        holder.map(|it| (it.conn, it.server.0.to_string()))
    };
    // A server of one chat alone, and one a narrower device calls every chat's, take no other's.
    bridge.declare(&own, desk, Place::Desktop, &acp("trades", "d-1"));
    bridge.declare(&own, browser, Place::Here, &everywhere("trades", "b-1"));
    assert_eq!(of(&bridge), Some((phone, "p-1".into())));

    bridge.declare(&own, desk, Place::Desktop, &everywhere("trades", "d-1"));
    assert_eq!(of(&bridge), Some((desk, "trades/s-away".into())));
    bridge.closed(desk);
    assert_eq!(of(&bridge), Some((phone, "p-1".into())));
}

#[test]
fn a_client_that_says_it_serves_no_chat_leaves_the_server_to_the_one_that_serves_all() {
    let (mut bridge, desk, small) = (Bridge::default(), ConnId::new(1), ConnId::new(2));
    let [chat, own] = ["s-1", "s-2"].map(|id| Chat::Session(SessionId::new(id.into())));
    bridge.declare(&chat, desk, Place::Desktop, &everywhere("window", "d-1"));
    let mut named = everywhere("window", "s-1");
    named[0]["_meta"]["ai.localix/everyChat"] = false.into();
    for one in [&chat, &own] {
        bridge.declare(one, small, Place::Desktop, &named);
        let holder = bridge.holder(one, "window", |_| true);
        assert_eq!(holder.map(|it| it.conn), Some(desk));
    }
    bridge.closed(desk);
    assert!(bridge.holder(&own, "window", |_| true).is_none());
}

/// A client that served a chat its own window and then says that it serves none holds it no more.
#[test]
fn a_client_that_says_it_serves_a_chat_no_more_is_not_asked_for_it() {
    let (mut bridge, desk, page) = (Bridge::default(), ConnId::new(1), ConnId::new(2));
    let [chat, own] = ["s-1", "s-2"].map(|id| Chat::Session(SessionId::new(id.into())));
    bridge.declare(&own, desk, Place::Desktop, &everywhere("window", "d-1"));
    let mut named = acp("window", "p-1");
    bridge.declare(&chat, page, Place::Desktop, &named);
    let of = |bridge: &Bridge| {
        let holder = bridge.holder(&chat, "window", |_| true);
        holder.map(|it| (it.conn, it.server.0.to_string()))
    };
    assert_eq!(of(&bridge), Some((page, "p-1".into())));
    named[0]["_meta"] = json!({ "ai.localix/everyChat": false });
    bridge.declare(&chat, page, Place::Desktop, &named);
    assert_eq!(of(&bridge), Some((desk, "window/s-1".into())));
    bridge.closed(desk);
    assert_eq!(of(&bridge), None);
}
