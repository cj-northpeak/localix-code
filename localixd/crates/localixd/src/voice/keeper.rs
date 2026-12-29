//! The one task that changes the daemon's folder `voice/`. The shell never waits for it: what is
//! wanted is one value, the newest standing for all before it, and the task brings the folder to it
//! an item at a time. An item brought is moved into place here alone and only while it is still
//! wanted by the same bring, so a pack removed while it comes never appears after.

use std::collections::BTreeMap;

use localixd_contracts::ext::voice::{LanguageCode, VoiceFault};
use localixd_core::{Level, Log, VoiceEvent, VoiceItem};
use localixd_os::RemoveOnDrop;
use tokio::sync::{mpsc, watch};
use tokio::task::{AbortHandle, JoinSet};

use super::Lines;
use super::bring::{NotBrought, bring};
use super::folder::{Folder, Plan};

/// Where an item is to be.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Want {
    /// Here, brought under the core's number.
    Here(u32),
    /// Not here, nor on its way.
    Gone,
}

/// What is wanted of the folder.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(super) struct Wanted {
    pub(super) items: BTreeMap<VoiceItem, Want>,
    pub(super) languages: Option<Vec<LanguageCode>>,
}

/// An item on its way, and what for.
struct Coming {
    item: VoiceItem,
    job: u32,
    plan: Plan,
    task: AbortHandle,
}

/// The task's own state.
struct Keeper {
    folder: Folder,
    events: mpsc::Sender<VoiceEvent>,
    log: Lines,
    /// What was done of what is wanted.
    done: Wanted,
    coming: Vec<Coming>,
    tasks: JoinSet<Result<RemoveOnDrop, NotBrought>>,
}

/// Keeps `folder` as `wanted` says until nobody can want anything more.
pub(super) async fn keep(
    mut folder: Folder,
    mut wanted: watch::Receiver<Wanted>,
    events: mpsc::Sender<VoiceEvent>,
    log: Lines,
) {
    folder.sweep();
    let mut keeper = Keeper {
        folder,
        events,
        log,
        done: Wanted::default(),
        coming: Vec::new(),
        tasks: JoinSet::new(),
    };
    loop {
        tokio::select! {
            changed = wanted.changed() => {
                if changed.is_err() {
                    return;
                }
                let now = wanted.borrow_and_update().clone();
                keeper.follow(now).await;
            }
            Some(ended) = keeper.tasks.join_next_with_id() => {
                let (id, ended) = match ended {
                    Ok((id, ended)) => (id, ended),
                    Err(error) if error.is_cancelled() => continue,
                    Err(error) => (error.id(), Err(NotBrought {
                        why: VoiceFault::Broken,
                        said: error.to_string(),
                    })),
                };
                if let Some(at) = keeper.coming.iter().position(|it| it.task.id() == id) {
                    let coming = keeper.coming.swap_remove(at);
                    keeper.ended(coming, ended).await;
                }
            }
        }
    }
}

impl Keeper {
    /// Does what is new in `wanted`.
    async fn follow(&mut self, wanted: Wanted) {
        for (item, want) in &wanted.items {
            if self.done.items.get(item) == Some(want) {
                continue;
            }
            self.let_go(item);
            match *want {
                Want::Gone => self.folder.delete(item),
                Want::Here(job) => self.start(item.clone(), job).await,
            }
        }
        if let Some(languages) = &wanted.languages
            && *languages != self.folder.kept().languages
        {
            self.folder.choose(languages.clone());
        }
        self.done = wanted;
    }

    /// Stops an item that comes: its task's end is nobody's, and its folder goes with it.
    fn let_go(&mut self, item: &VoiceItem) {
        self.coming.retain(|coming| {
            let other = coming.item != *item;
            if !other {
                coming.task.abort();
            }
            other
        });
    }

    async fn start(&mut self, item: VoiceItem, job: u32) {
        let Some(plan) = self.folder.plan(&item) else {
            // The core names only what it was told of at the start.
            let why = VoiceFault::Unsupported;
            return self.say(VoiceEvent::NotBrought { job, why }).await;
        };
        let root = self.folder.root().to_owned();
        let events = self.events.clone();
        let task = (self.tasks).spawn(bring(root, plan.clone(), job, events));
        self.coming.push(Coming {
            item,
            job,
            plan,
            task,
        });
    }

    async fn ended(&mut self, coming: Coming, ended: Result<RemoveOnDrop, NotBrought>) {
        let Coming { job, plan, .. } = coming;
        let ended = ended.and_then(|from| Ok(self.folder.put(&plan, from.path())?));
        let event = match ended {
            Ok(()) => VoiceEvent::Brought { job },
            Err(NotBrought { why, said }) => {
                (self.log).write(&Log::new(Level::Warn, "voice.not_brought").with("error", said));
                VoiceEvent::NotBrought { job, why }
            }
        };
        self.say(event).await;
    }

    async fn say(&self, event: VoiceEvent) {
        // The daemon ends when nobody listens.
        drop(self.events.send(event).await);
    }
}
