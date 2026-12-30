//! A client's own server served to every chat before it opens any (`_ai.localix/mcp/serve`): the
//! table `ai.localix/everyChat` fills as a server is declared in a session (`bridge.rs`), filled by an
//! application that has none open, a window on its first page say. A chat begun on another device then
//! finds the tools there as it would once the window had a chat of its own. It ends with the
//! connection.

use localixd_contracts::access::{Capability, RefusalReason};
use localixd_contracts::acp::Error;
use localixd_contracts::ext::Bare;
use localixd_contracts::ext::mcp::{McpServeParams, SERVED_MOST};
use serde_json::json;

use super::Bridge;
use crate::access::refusal;
use crate::machine::Caller;
use crate::{ConnId, Level, Log, World};

impl Bridge {
    /// `from`'s connection serves the server to every chat here from now. Its calls come under
    /// `<name>/<chat>`, as those of any chat it did not declare the server in: the id it says is its
    /// own for the server and names no chat, so nothing is asked by it.
    pub(crate) fn serve(&mut self, world: &mut World, from: Caller, serve: McpServeParams) {
        if !world.at_this_machine(from.conn) {
            let refused = refusal(RefusalReason::NotHere, Some(Capability::SessionsStart));
            return world.answer(from.conn, from.req, Err(refused));
        }
        let name = String::from(serve.name);
        let others = (self.everywhere.iter())
            .filter(|(conn, served)| *conn == from.conn && *served != name)
            .count();
        if others >= SERVED_MOST {
            let reason = format!("a connection serves at most {SERVED_MOST} servers to every chat");
            let error = Error::invalid_params().data(json!({ "reason": reason }));
            return world.answer(from.conn, from.req, Err(error));
        }
        world.log(Log::new(Level::Info, "mcp.served").with("name", &name));
        self.serve_everywhere(from.conn, name);
        world.answer_with(from.conn, from.req, &Bare::default());
    }

    /// `conn` serves `name` to every chat, before any that said so earlier.
    pub(super) fn serve_everywhere(&mut self, conn: ConnId, name: String) {
        let host = (conn, name);
        self.everywhere.retain(|each| *each != host);
        self.everywhere.push(host);
    }
}
