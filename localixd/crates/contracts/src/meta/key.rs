//! Every key of ours in `_meta`, by name: what each carries and where is in its variant's words,
//! and in the schema's `x-meta`, which a test holds to this list.

use super::{AT, CURSOR, DAEMON, HARNESS, PROTOCOL};

/// Every key of ours in `_meta`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum MetaKey {
    /// [`super::DaemonMeta`] on the `initialize` result.
    Daemon,
    /// [`super::ProtocolMeta`] under `capabilities._meta` of `initialize`, both ways
    /// ([`PROTOCOL`]).
    Protocol,
    /// [`super::HarnessMeta`] on a session, [`super::HarnessPick`] on `session/new` and
    /// `session/options`, on a sign-in call passed through to a harness and on the
    /// `auth/status_update` it says.
    Harness,
    /// [`super::SubagentMeta`] on an update made by or launching a subagent.
    Subagent,
    /// A [`crate::stream::Cursor`] on every update sent to a watcher, and `replay_complete`.
    Cursor,
    /// [`super::AtMeta`] on every numbered update.
    At,
    /// `false` ([`crate::wire::False`]) on a mode value under which the agent acts without asking.
    Approvals,
    /// [`super::ProviderMeta`] on a model of a harness that groups its own models by provider.
    Provider,
    /// [`super::TurnMeta`] on each `session/list` entry.
    Turn,
    /// [`super::PromptMeta`] on a `user_message` echoed live.
    Prompt,
    /// [`crate::stream::HistoryMeta`] on the `replay_complete` of a tail.
    History,
    /// [`crate::stream::PageMeta`] on the answer to a `session/resume` that asked for a page.
    Page,
    /// [`super::PlaceMeta`] in every session update the daemon sends.
    Place,
    /// [`super::ListMeta`] on a `session/list` result.
    List,
    /// [`super::TerminalsMeta`] under a v1 client's `clientCapabilities._meta`.
    Terminals,
    /// [`super::StateMeta`] under a v1 client's `clientCapabilities._meta`.
    State,
    /// [`super::OutdatedMeta`] on the `initialize` result an `acp` carries from an older `serve` it
    /// kept.
    Outdated,
    /// [`super::OriginMeta`] on each `session/list` entry.
    Origin,
    /// [`super::SessionKind`] on `session/new`, [`super::KindMeta`] on the answer of one that is no
    /// chat.
    Kind,
    /// [`super::ProductMeta`] under `capabilities._meta` of a client's `initialize`,
    /// [`super::ProductKey`] on each `session/list` entry of a session some product made.
    Product,
    /// [`super::CallerMeta`] on an `mcp/message` relayed for `_ai.localix/browser/call`.
    Caller,
    /// [`super::EveryChatMeta`] on an `acp` server a client declares.
    EveryChat,
    /// [`super::LeftMeta`] on a step's update whose heavy parts stay with the daemon.
    Left,
    /// [`crate::ext::apps::AppMeta`] on each `session/list` entry of a session at work in a program.
    App,
    /// [`super::TimesMeta`] on each `session/list` entry.
    Times,
    /// [`super::ChatMeta`] on a question a subagent asks in a session of its own.
    Chat,
    /// [`super::SessionMeta`] on an update of older history that is a subagent's.
    Session,
    /// [`crate::ext::queue::Queue`] on the answer to a `session/resume`, when prompts wait.
    Queue,
}

impl MetaKey {
    /// Every key, in the contract's order (`META`).
    pub const ALL: [Self; 28] = [
        Self::Harness,
        Self::Daemon,
        Self::Protocol,
        Self::Subagent,
        Self::Cursor,
        Self::At,
        Self::Approvals,
        Self::Provider,
        Self::Turn,
        Self::Prompt,
        Self::History,
        Self::Page,
        Self::Place,
        Self::List,
        Self::Terminals,
        Self::State,
        Self::Outdated,
        Self::Origin,
        Self::Caller,
        Self::EveryChat,
        Self::Left,
        Self::Times,
        Self::Chat,
        Self::Session,
        Self::Queue,
        Self::Kind,
        Self::Product,
        Self::App,
    ];

    /// The key as `_meta` holds it.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Daemon => DAEMON,
            Self::Protocol => PROTOCOL,
            Self::Harness => HARNESS,
            Self::Subagent => "ai.localix/subagent",
            Self::Cursor => CURSOR,
            Self::At => AT,
            Self::Approvals => "ai.localix/approvals",
            Self::Provider => "ai.localix/provider",
            Self::Turn => "ai.localix/turn",
            Self::Prompt => "ai.localix/prompt",
            Self::History => "ai.localix/history",
            Self::Page => "ai.localix/page",
            Self::Place => "ai.localix/place",
            Self::List => "ai.localix/list",
            Self::Terminals => "ai.localix/terminals",
            Self::State => "ai.localix/state",
            Self::Outdated => "ai.localix/outdated",
            Self::Origin => "ai.localix/origin",
            Self::Caller => "ai.localix/caller",
            Self::EveryChat => "ai.localix/everyChat",
            Self::Left => "ai.localix/left",
            Self::Times => "ai.localix/times",
            Self::Chat => "ai.localix/chat",
            Self::Session => "ai.localix/session",
            Self::Queue => "ai.localix/queue",
            Self::Kind => "ai.localix/kind",
            Self::Product => "ai.localix/product",
            Self::App => "ai.localix/app",
        }
    }
}
