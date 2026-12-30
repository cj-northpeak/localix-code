//! The harnesses a test rig boots with, one that can run here, named by its id; what one is asked, and
//! what was chosen last in it.

use std::collections::BTreeMap;

use localixd_contracts::ext::harnesses::{HarnessSource, HarnessStateKind, HarnessSummary};
use localixd_contracts::frame::{AskId, Inbound};
use localixd_contracts::ids::HarnessId;
use localixd_contracts::store::{Choices, SessionRecord};
use localixd_core::{HarnessConn, HarnessEntry, Input, Launch};
use serde_json::Value;

/// A request the harness was sent and not answered yet.
#[derive(Debug, Clone)]
pub(crate) struct Asked {
    /// The harness process it was sent to.
    pub(crate) conn: HarnessConn,
    pub(crate) ask: AskId,
    pub(crate) method: &'static str,
    pub(crate) params: Value,
}

pub(crate) fn harness_id(id: &str) -> HarnessId {
    HarnessId::try_from(id.to_owned()).unwrap()
}

/// A harness that can run here, named as its id with a capital first letter.
pub(crate) fn entry(id: &str, sessions_dir: Option<&str>) -> HarnessEntry {
    let mut name = id.to_owned();
    if let Some(first) = name.get_mut(..1) {
        first.make_ascii_uppercase();
    }
    let summary = HarnessSummary {
        id: harness_id(id),
        name,
        description: None,
        icon: None,
        state: HarnessStateKind::Ready.into(),
        source: Some(HarnessSource::Config.into()),
    };
    HarnessEntry {
        summary,
        launch: Some(Launch {
            argv: vec![id.into()],
            env: BTreeMap::new(),
        }),
        sessions_dir: sessions_dir.map(str::to_owned),
        checked: localixd_core::Checked::default(),
    }
}

impl super::Rig {
    /// The harness refuses a request with `code` and `message`.
    pub(crate) fn refuse(&mut self, asked: &Asked, code: i32, message: &str) {
        let error = localixd_contracts::acp::Error::new(code, message.to_owned());
        self.feed(Input::from_harness(
            asked.conn,
            Inbound::Answer {
                ask: asked.ask,
                result: Err(error),
            },
        ));
    }

    pub(crate) fn was_asked(&self, method: &str) -> bool {
        self.asked.iter().any(|asked| asked.method == method)
    }

    /// What was chosen last in a harness, as `localixd-store` tells it.
    pub(crate) fn last_chosen(&self, harness: &HarnessId) -> Choices {
        let its = |record: &&SessionRecord| record.harness == *harness;
        let mut written: Vec<_> = self.records.values().filter(its).collect();
        written.retain(|record| record.listed.prompted_at.is_some());
        written.sort_by_key(|record| record.listed.prompted_at);
        let choices = (written.iter()).filter_map(|record| record.choices.as_ref()?.get(harness));
        choices.flat_map(Clone::clone).collect()
    }
}
