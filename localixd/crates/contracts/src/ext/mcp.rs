//! A client's own MCP server served to every chat of the machine before the client opens any
//! (`_ai.localix/mcp/serve`): what `ai.localix/everyChat` says of a server named in a session, said by
//! an application that has none open yet, so a chat begun on another device finds its tools.

use serde::{Deserialize, Serialize};

use crate::wire::{Meta, chars_within, present, text};

/// The most servers one connection serves to every chat (S6).
pub const SERVED_MOST: usize = 32;

text!(
    /// An MCP server's name, as a chat names it in `mcpServers`.
    McpServerName,
    "an MCP server's name (1 to 128 characters)",
    |text| chars_within(text, 1, 128).then_some(text)
);

text!(
    /// A client's own id of an MCP server it serves.
    ServedId,
    "a server's id (1 to 256 characters)",
    |text| chars_within(text, 1, 256).then_some(text)
);

/// `_ai.localix/mcp/serve`'s params: this connection serves the server to every chat, until it closes.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(remote = "Self")]
#[serde(rename_all = "camelCase")]
pub struct McpServeParams {
    /// The server's name: a chat that names one so is served.
    pub name: McpServerName,
    /// The connection's own id of it, as in a server it declares in a session.
    pub server_id: ServedId,
    /// ACP's extension space.
    #[serde(rename = "_meta", default, deserialize_with = "present")]
    #[serde(skip_serializing_if = "Option::is_none")]
    pub meta: Option<Meta>,
}

crate::wire::objects!(McpServeParams,);
