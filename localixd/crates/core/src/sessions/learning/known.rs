//! Which harnesses are known and which is learned next: what a harness was when its options were
//! learned (its version, and the build of the files it runs) against what it is now.

use localixd_contracts::ext::harnesses::HarnessStateKind;
use localixd_contracts::ids::HarnessId;

use super::Learning;
use crate::harnesses::{HarnessEntry, Pool};

/// Which harness it was: the version found of it, and the build of the files it runs.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(in crate::sessions) struct Built {
    pub(in crate::sessions) version: Option<String>,
    pub(in crate::sessions) build: Option<String>,
}

impl Built {
    /// `entry` as a check of the machine found it.
    pub(super) fn of(entry: &HarnessEntry) -> Self {
        Self {
            version: entry.checked.found.clone(),
            build: entry.checked.build.clone(),
        }
    }

    /// Whether `now` is what this was. A version not known yet (one a check could not read, said
    /// only by the harness's `initialize`) is taken as the one known.
    fn is(&self, now: &Self) -> bool {
        self.build == now.build && (now.version.is_none() || self.version == now.version)
    }
}

impl Learning {
    /// Whether `entry`'s options are known for what it is now.
    fn known(&self, entry: &HarnessEntry) -> bool {
        (self.at.get(&entry.summary.id)).is_some_and(|at| at.is(&Built::of(entry)))
    }

    /// The next harness to learn: one that can run here and is not asked now; first those wanted
    /// again (`fresh.rs`), one whose process is ready before one to start, then one needing it
    /// and not tried as it is now this run. One whose process is of an older build waits for
    /// that to end (`harnesses/superseded.rs`).
    pub(super) fn next(&self, pool: &Pool) -> Option<(HarnessId, Built)> {
        let can: Vec<&HarnessEntry> = (pool.entries().iter())
            .filter(|entry| entry.launch.is_some())
            .filter(|entry| {
                matches!(
                    entry.summary.state.get(),
                    Some(HarnessStateKind::Ready | HarnessStateKind::Outdated)
                )
            })
            .filter(|entry| !self.now.contains_key(&entry.summary.id))
            .filter(|entry| !pool.is_superseded(&entry.summary.id))
            .collect();
        let wanted = || (can.iter()).filter(|entry| self.wanted.contains(&entry.summary.id));
        wanted()
            .find(|entry| pool.ready(&entry.summary.id))
            .or_else(|| wanted().next())
            .or_else(|| {
                (can.iter())
                    .filter(|entry| !self.known(entry))
                    .find(|entry| self.tried.get(&entry.summary.id) != Some(&Built::of(entry)))
            })
            .map(|entry| (entry.summary.id.clone(), Built::of(entry)))
    }
}
