//! The store port: what the daemon keeps on the machine and nowhere else (D5): which harness
//! session each of its session ids stands for and whether the harness keeps it yet, the titles
//! people gave, the models they starred, the settings their clients keep, the projects they
//! opened, what they chose in each session and the program it is at work in, their work (each project's identity, each task, a day's receipts of changes), the
//! prompts that wait in their sessions' queues, and
//! each harness's last facts (its options, slash commands, sign-in methods and plan
//! windows).
//! The adapter is `localixd-store` (SQLite in a recorded format, `STORE_VERSION`, migrated
//! forward in place, so a machine keeps its ids from one build to the next).

use serde::{Deserialize, Serialize};

mod choices;
mod queue;
mod work;

pub use choices::{CHOICE_BYTES, CHOICES_MOST, CHOSEN_READ, Choice, Choices, SessionChoices};
pub use queue::{QueueKept, QueueRow, QueueWrite, SpentKey};
pub use work::{
    Chat, ProjectIdentity, Receipt, TaskStep, WorkChange, WorkKept, WorkRecord, WorkWrite,
};

use crate::acp::{AuthMethod, AvailableCommand, SessionConfigOption};
use crate::ext::apps::{AppIcon, AppId, AppMeta};
use crate::ext::models::ModelValue;
use crate::ext::prefs::{PrefKey, Prefs};
use crate::ext::usage::UsageWindow;
use crate::ids::{HarnessId, SessionId};
use crate::meta::{ProductKey, SessionOrigin};

/// A project the person opened, as the store keeps it (`_ai.localix/projects/*`).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ProjectRecord {
    /// Its root, absolute and real (S2).
    pub path: String,
    /// Its place among the pinned, the first pinned lowest; none when not pinned.
    pub pinned: Option<u32>,
    /// When a client last opened it, in milliseconds since the Unix epoch.
    pub opened: u64,
    /// Whether its root held `.git` when it was last opened.
    pub repo: bool,
}

/// One of the daemon's sessions: the id clients see, and the harness session it stands for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SessionRecord {
    /// The daemon's id.
    pub id: SessionId,
    /// The harness it runs in.
    pub harness: HarnessId,
    /// The harness's own id for it.
    pub harness_session: String,
    /// Its folder, absolute and real (S2).
    pub cwd: String,
    /// The title the person gave it, over any the harness gives.
    pub title: Option<String>,
    /// Whether its harness keeps it: it had a turn. The agents keep a
    /// session only once it has a message, so one not kept holds nothing there, and a harness
    /// that no longer finds it has lost nothing: it is made anew there (D5).
    pub kept: bool,
    /// Where it came from: made through the daemon ([`Store::id_for`]), found in its harness's
    /// list by a daemon that still read one (LXD-051), or kept before the store said (`unknown`).
    pub origin: SessionOrigin,
    /// What the person chose among its options, by harness: empty when they chose nothing, none when
    /// nothing was ever recorded (one made before the daemon kept choices, or an entry damaged by
    /// hand).
    pub choices: Option<SessionChoices>,
    /// What the list shows of it (D5, LXD-051): nothing known for a row kept before step 13.
    pub listed: Listed,
}

/// What the list shows of a session the daemon made, kept by the store now that the store is the
/// list (D5, LXD-051). Moments are Unix milliseconds.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Listed {
    /// Its own title: its harness's (`session_info_update`), else its first prompt's first line;
    /// one line of at most [`AUTO_TITLE_CHARS`] characters.
    pub auto_title: Option<String>,
    /// When it was made.
    pub created_at: Option<u64>,
    /// When the person last wrote in it: the list's order, so a row moves only when they write.
    pub prompted_at: Option<u64>,
    /// When its last message came, the person's or the agent's: the time the list shows.
    pub message_at: Option<u64>,
    /// The product that made it (LXD-065), by the key it said; none said none.
    pub product: Option<ProductKey>,
    /// The program it is at work in, as a client last said.
    pub app: Option<AppMeta>,
}

/// The most characters a session's own title keeps.
pub const AUTO_TITLE_CHARS: usize = 200;

/// The most dialogs of the applications' own there are at once (S6): each is its application's to
/// delete, and nobody sees those it forgot.
pub const ASIDES_MOST: usize = 1000;

/// One thing learned of a session the daemon made, for [`Store::mark`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Mark {
    /// Made at this moment: kept once, never moved.
    Made(u64),
    /// Its own title, from its harness or its first prompt.
    Titled(String),
    /// The person wrote in it at this moment (and so a message came).
    Prompted(u64),
    /// A message of the agent's came at this moment.
    Messaged(u64),
    /// It was made by this product (LXD-065): kept once, never changed.
    Of(ProductKey),
    /// What the person chose among its options, the whole of it.
    Chose(SessionChoices),
    /// The program it is at work in from now, or none.
    At(Option<AppMeta>),
    /// It is a system session (LXD-062): never in the list, and gone by [`Store::leftover`].
    System,
    /// It is an application's own dialog (LXD-062): never in the list, told by [`Store::asides`].
    Aside,
}

/// What the store can fail with. A damaged entry is not an error: it reads as nothing known (S4).
#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    /// The file was written by a newer localixd, in a format above every one this daemon knows;
    /// it is left as it was. An older format is migrated, never refused.
    #[error(
        "the store has version {found}, written by a newer localixd; this one reads versions up \
         to {latest}: update localixd"
    )]
    Newer {
        /// The version in the file.
        found: u32,
        /// The version this daemon writes, the newest it knows.
        latest: u32,
    },
    /// A rebind onto a harness session another of the daemon's ids already stands for.
    #[error("the harness session is another session's")]
    Taken,
    /// The database refused a read or a write; the cause is the adapter's own error.
    #[error("the store failed")]
    Backend(#[source] Box<dyn std::error::Error + Send + Sync>),
}

/// What the daemon last learned about a harness, kept between runs so a
/// client sees a harness's options before it starts again. Every key optional and left out
/// when unknown, so a change names only what it sets; the store merges a change into what it
/// has, key by key.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessFacts {
    /// The harness's session options (models, modes), as it last reported them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<SessionConfigOption>>,
    /// The version of the harness's command when `options` were learned.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options_at: Option<String>,
    /// The build of the harness `options` were learned of: the same version
    /// of an adapter may run another build of its agent, which offers other models.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options_build: Option<String>,
    /// When the harness last said `options`, in milliseconds since the Unix epoch.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub options_said_ms: Option<u64>,
    /// How the harness signs in.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auth_methods: Option<Vec<AuthMethod>>,
    /// The harness's slash commands, as it last offered them.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub commands: Option<HarnessCommands>,
    /// Its plan windows as it last said them, so a client sees them after a restart, with their
    /// age, before the harness says them again (S8: only what its `limits` read).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usage: Option<KeptUsage>,
}

/// A harness's plan windows as it last said them, and when.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptUsage {
    /// Each window, in the order it was first said.
    pub windows: Vec<UsageWindow>,
    /// When it last said them, in milliseconds since the Unix epoch.
    pub said_at_ms: u64,
}

/// A harness's slash commands as it last offered them: per folder, since a project adds commands
/// of its own, and the latest in any folder for one not seen yet. The core bounds how many
/// folders it keeps and writes the whole of it each time, so the store's key-by-key merge
/// replaces it.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HarnessCommands {
    /// The latest the harness offered, in any folder.
    pub latest: Vec<AvailableCommand>,
    /// Each folder's latest, the most recently seen last.
    pub folders: Vec<FolderCommands>,
}

/// The slash commands a harness last offered in one folder.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderCommands {
    /// The folder, its real path (S2).
    pub cwd: String,
    /// What the harness offered there.
    pub commands: Vec<AvailableCommand>,
}

/// The store, as the shell calls it: synchronous, run off the async threads by the shell
/// (async-spawn-blocking), each call one short transaction.
pub trait Store: Send {
    /// The daemon's id for a harness session, made on first sight and stable after; one made
    /// here is not kept by its harness yet ([`Store::keep`] says when it is), and nothing is
    /// recorded as chosen in it.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn id_for(
        &mut self,
        harness: &HarnessId,
        harness_session: &str,
        cwd: &str,
    ) -> Result<SessionId, StoreError>;

    /// The record of one of the daemon's ids.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn get(&self, id: &SessionId) -> Result<Option<SessionRecord>, StoreError>;

    /// Points one of the daemon's ids at another harness session, not kept by its harness yet
    /// (a session with no turn moved to another harness, or made anew in its own). An unknown id
    /// is left alone.
    ///
    /// # Errors
    /// [`StoreError::Taken`] when another id stands for that harness session;
    /// [`StoreError::Backend`] when the database refuses the write.
    fn rebind(
        &mut self,
        id: &SessionId,
        harness: &HarnessId,
        harness_session: &str,
    ) -> Result<(), StoreError>;

    /// Marks one of the daemon's ids as kept by its harness (its first turn). An unknown id is
    /// left alone.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn keep(&mut self, id: &SessionId) -> Result<(), StoreError>;

    /// Forgets one of the daemon's ids; its harness session, seen again, gets a new one.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn remove(&mut self, id: &SessionId) -> Result<(), StoreError>;

    /// Every session the daemon made that its harness keeps: the list, read once as the daemon
    /// starts (D5, LXD-051). A row kept before the store said where it came from is not one.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn listed(&self) -> Result<Vec<SessionRecord>, StoreError>;

    /// The system sessions not forgotten yet, which a daemon that ended first left: read once as
    /// the daemon starts, to be deleted in their harnesses (LXD-062).
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn leftover(&self) -> Result<Vec<SessionRecord>, StoreError>;

    /// The applications' own dialogs (LXD-062), by id: read once as the daemon starts, so that they
    /// stay out of the list and off other devices.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn asides(&self) -> Result<Vec<SessionId>, StoreError>;

    /// What the person chose last in the sessions of `harness`: each option as it is recorded in the
    /// session they wrote in last among those that hold it. An application's own sessions
    /// ([`Mark::System`], [`Mark::Aside`]) are not the person's, and at most the last
    /// [`CHOSEN_READ`] sessions with a choice are read.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn last_chosen(&self, harness: &HarnessId) -> Result<Choices, StoreError>;

    /// Keeps one thing learned of a session the daemon made. An unknown id is left alone; a
    /// creation already kept is not moved.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn mark(&mut self, id: &SessionId, mark: &Mark) -> Result<(), StoreError>;

    /// The picture kept of a program, if one is.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn app_icon(&self, app: &AppId) -> Result<Option<AppIcon>, StoreError>;

    /// Keeps a program's picture over the one it had. Past
    /// [`APP_ICONS_MOST`](crate::ext::apps::APP_ICONS_MOST) those of programs no session is in go
    /// first, the one given longest ago before the others.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn save_app_icon(&mut self, app: &AppId, icon: &AppIcon) -> Result<(), StoreError>;

    /// Keeps the title a person gave a session. An unknown id is left alone.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn rename(&mut self, id: &SessionId, title: &str) -> Result<(), StoreError>;

    /// What the daemon last learned about a harness; nothing known is the empty value.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn facts(&self, harness: &HarnessId) -> Result<HarnessFacts, StoreError>;

    /// Merges `change` into what is known about a harness, key by key.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write.
    fn save_facts(&mut self, harness: &HarnessId, change: &HarnessFacts) -> Result<(), StoreError>;

    /// The models the person starred, the first starred first; none when none were.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn favorites(&self) -> Result<Vec<ModelValue>, StoreError>;

    /// Replaces the starred models with `favorites`, in their order, in one transaction.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write; the old list stays.
    fn set_favorites(&mut self, favorites: &[ModelValue]) -> Result<(), StoreError>;

    /// Every setting kept, by key; none when none were.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn prefs(&self) -> Result<Prefs, StoreError>;

    /// Keeps `value` under `key`, or forgets the key when `value` is `None`, in one transaction.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write; the old value stays.
    fn set_pref(
        &mut self,
        key: &PrefKey,
        value: Option<&serde_json::Value>,
    ) -> Result<(), StoreError>;

    /// The projects the person opened, in no order; none when none were.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn projects(&self) -> Result<Vec<ProjectRecord>, StoreError>;

    /// Replaces the projects with `projects` in one transaction.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write; the old list stays.
    fn set_projects(&mut self, projects: &[ProjectRecord]) -> Result<(), StoreError>;

    /// Everything kept of the work: read once, at boot. A damaged row reads as nothing (S4).
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn work(&self) -> Result<WorkKept, StoreError>;

    /// Keeps one change of the work with its receipt, in one transaction.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write; then nothing of it is kept.
    fn save_work(&mut self, write: &WorkWrite) -> Result<(), StoreError>;

    /// Every queue kept: read once, at boot. A damaged row reads as nothing (S4).
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the read.
    fn queues(&self) -> Result<QueueKept, StoreError>;

    /// Keeps one change of a session's queue, in one transaction. A session forgotten
    /// ([`Store::remove`]) takes its queue with it.
    ///
    /// # Errors
    /// [`StoreError::Backend`] when the database refuses the write (a prompt of a session not
    /// known among them); then nothing of it is kept.
    fn save_queue(&mut self, write: &QueueWrite) -> Result<(), StoreError>;
}
