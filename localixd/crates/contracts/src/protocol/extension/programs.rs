//! What programs on this machine give the daemon: the browser and the servers a client serves, and
//! the program a session is at work in.

use crate::protocol::{Support, done};

/// One row per method of theirs.
pub(super) const PROGRAMS: &[(&str, Support)] = &[
    (
        "_ai.localix/browser/serve",
        done("this connection serves the machine's browser; the last to say so, until it closes"),
    ),
    (
        "_ai.localix/browser/call",
        done("relayed as `mcp/message` to the browser's connection, 120 s; `-32012` with none"),
    ),
    (
        "_ai.localix/mcp/serve",
        done("this machine only; the everyChat table, until it closes; at most 32 a connection"),
    ),
    (
        "_ai.localix/session/app",
        done("kept in `daemon.db` with the session; told as `updated` in `sessions/changed`"),
    ),
    (
        "_ai.localix/apps/icon",
        done("the PNG kept for the app, 128 at most; null for none"),
    ),
];
