//! A session with no turn made anew in its harness (D5: sessions stay with the agents). The agents
//! keep a session only once it has a message, so one that never had a turn holds nothing there: a
//! harness started again (a new daemon on the same folder, its own process ended) no longer finds
//! it. Nothing is lost, so the session is not refused: the harness is asked for a session in the
//! same folder with the same MCP servers, the id map points at the new session
//! (`StoreCall::Rebind`), and the session is opened as by any resume, what the person chose in it
//! set again (`again.rs`). A session its harness keeps (`Live::kept`: it had a turn, or the harness
//! listed it) that is not found stays the harness's error (`replay.rs`).

use localixd_contracts::acp::Error;
use localixd_contracts::ids::{HarnessId, SessionId};
use serde_json::{Value, json};

use super::{Sessions, Wait, Waiting};
use crate::World;
use crate::effect::{Level, Log};
use crate::machine;

impl Sessions {
    /// The harness did not open a session it never kept: it is asked for a new one in the same
    /// folder, with the MCP servers the opening named.
    pub(super) fn remake(&mut self, world: &mut World, id: &SessionId, replay: bool) {
        let Some(live) = self.live.get(id) else {
            return;
        };
        let mcp = live.mcp_servers.clone().unwrap_or_else(|| json!([]));
        let chat = crate::bridge::Chat::Session(id.clone());
        let servers = self.bridge.servers(world.mcp_bridge(), &chat, &mcp);
        let params = json!({ "cwd": live.cwd, "mcpServers": servers });
        let harness = live.harness.clone();
        let waiting = Wait::Remade {
            id: id.clone(),
            harness: harness.clone(),
            replay,
        };
        let waiting = machine::Waiting::Sessions(Waiting(waiting));
        match world.ask_harness(&harness, "session/new", params, waiting) {
            Ok(ask) => self.arm_open(world, id, ask, replay),
            Err(error) => self.not_opened(world, id, replay, error),
        }
    }

    /// The harness made the session anew: the id map and the list point at it, and it is
    /// opened as any other is.
    pub(super) fn remade(
        &mut self,
        world: &mut World,
        (id, harness, replay): (&SessionId, &HarnessId, bool),
        result: Result<Value, Error>,
    ) {
        self.disarm_open(world, id);
        let (theirs, made) = match result.and_then(super::moves::made_in) {
            Ok(made) => made,
            Err(error) => return self.not_opened(world, id, replay, error),
        };
        let Some(mut live) = self.live.remove(id) else {
            // Deleted meanwhile: the new session is not kept either.
            return super::moves::close_in(world, harness, &theirs);
        };
        theirs.clone_into(&mut live.harness_session);
        let cwd = live.cwd.clone();
        self.live.add(id.clone(), live);
        world.log(Log::new(Level::Info, "session.remade").with("harness", harness.as_str()));
        super::moves::rebound(world, id, (harness, &theirs), cwd);
        self.resumed(world, id, replay, Ok(made));
    }
}
