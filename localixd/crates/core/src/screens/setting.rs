//! The systems being set up for devices (`_ai.localix/screens/setup`): one at a time each, whoever
//! asked, with its steps as the keeper last told them. A list the program answers meanwhile looks
//! at the machine and not at the work, so what is known here is laid over it: the steps of a
//! setup that goes on, and of one that failed, until it is asked for again or is not needed.

use std::collections::BTreeMap;

use localixd_contracts::ext::screens::{ScreenOs, Screens as Listed};
use localixd_contracts::ext::setups::ScreenSetup;
use localixd_contracts::wire::Open;

use crate::machine::Caller;

/// One system's setup, going on or failed.
#[derive(Debug, Default)]
struct Setting {
    /// Who waits for its end; none once it failed.
    asked: Vec<Caller>,
    /// Its steps as last told; none before the first word.
    said: Option<ScreenSetup>,
}

/// The systems being set up, and those whose last setup failed.
#[derive(Debug, Default)]
pub(super) struct Settings(BTreeMap<ScreenOs, Setting>);

impl Settings {
    /// `from` waits for `os`; whether nobody did, so that it is to be begun.
    pub(super) fn ask(&mut self, os: ScreenOs, from: Caller) -> bool {
        let setting = self.0.entry(os).or_default();
        setting.asked.push(from);
        let begins = setting.asked.len() == 1;
        if begins {
            setting.said = None;
        }
        begins
    }

    /// The steps now; whether they are news: a word that came after the end is nobody's.
    pub(super) fn said(&mut self, setup: ScreenSetup) -> bool {
        let Open::Known(os) = setup.os else {
            return false;
        };
        let Some(setting) = self.0.get_mut(&os).filter(|now| !now.asked.is_empty()) else {
            return false;
        };
        setting.said = Some(setup);
        true
    }

    /// The setup of `os` ended: who waited for it. One that failed keeps its steps, which say where.
    pub(super) fn ended(&mut self, os: ScreenOs, well: bool) -> Vec<Caller> {
        if well {
            return self.0.remove(&os).map_or_default(|setting| setting.asked);
        }
        let asked = self
            .0
            .get_mut(&os)
            .map(|now| std::mem::take(&mut now.asked));
        asked.unwrap_or_default()
    }

    /// The program looked at the machine: a failure of a system that is ready since is over.
    pub(super) fn looked(&mut self, devices: &Listed) {
        for setup in devices.setups.iter().flatten().filter(|setup| setup.ready) {
            if let Open::Known(os) = setup.os
                && (self.0.get(&os)).is_some_and(|setting| setting.asked.is_empty())
            {
                self.0.remove(&os);
            }
        }
    }

    /// Lays what is known here over the devices as the program told them.
    pub(super) fn over(&self, devices: &mut Listed) {
        for setup in devices.setups.iter_mut().flatten() {
            let Open::Known(os) = setup.os else {
                continue;
            };
            if let Some(setting) = self.0.get(&os) {
                if let Some(said) = &setting.said {
                    setup.clone_from(said);
                }
                setup.running = !setting.asked.is_empty();
            }
        }
    }
}
