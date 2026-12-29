//! What a chat is told of a server whose client closed. The bridge keeps what each client that
//! declared a server calls itself (`Peer::called`), so the agent hears which application to open;
//! the bridge itself knows none (D10).

use serde_json::Value;

use super::rpc::{self, Kind};
use super::{Bridge, Chat, MOST_ADDRESSES, acp_of, calls, every_chat};
use crate::peers::Peer;
use crate::{ConnId, World};

impl Bridge {
    /// `conn` named `mcp` in a request on `chat`: it serves each `acp` server there from now, and
    /// is whom the chat is told of once it closed. Of a server it says it does not serve, that is the
    /// client that does, or, while none is here, whoever it was.
    pub(crate) fn declared(&mut self, world: &World, chat: &Chat, conn: ConnId, mcp: &Value) {
        self.declare(chat, conn, calls::place_of(world, conn), mcp);
        let called = |conn| world.peers().get(conn).and_then(Peer::called);
        for acp in mcp.as_array().into_iter().flatten().filter_map(acp_of) {
            let client = if every_chat(&acp) == Some(false) {
                let Some(holder) = self.holder(chat, &acp.name, |_| true) else {
                    continue;
                };
                called(holder.conn)
            } else {
                called(conn)
            };
            let server = (chat.clone(), acp.name);
            match client {
                Some(client) => self.served_by.put(server, client.to_owned()),
                None => drop(self.served_by.remove(&server)),
            }
        }
        self.served_by.bound(MOST_ADDRESSES);
    }

    /// The bridge's own answer to the request `id` for `name` in `chat`, which no client serves.
    pub(super) fn closed_answer(&self, id: &Value, chat: &Chat, name: &str, kind: Kind) -> Value {
        let client = self.served_by.get(&(chat.clone(), name.to_owned()));
        let last = self.remembered(chat, name, kind);
        rpc::closed(id, client.map(String::as_str), kind, last)
    }
}
