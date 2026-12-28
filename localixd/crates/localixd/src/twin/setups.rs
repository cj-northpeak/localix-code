//! What the devices' program says of what each system needs and of what is wrong, read, and asked
//! for: `twin setup`, which says its whole state on a line each time something in it changes, and
//! `twin doctor`. A person's own program that knows neither command has neither in the devices'
//! list, and its devices are made as before.

use std::time::Duration;

use futures::StreamExt as _;
use localixd_contracts::ext::screens::{ScreenId, ScreenOs};
use localixd_contracts::ext::setups::{
    ScreenFix, ScreenProblem, ScreenSetup, SetupAct, SetupLicense, SetupState, SetupStep,
};
use localixd_contracts::wire::{Count, Open};
use localixd_core::ScreensAnswer;
use localixd_process::{Exit, Launch, Launched, Program};
use serde::Deserialize;
use tokio::sync::mpsc;
use tokio::time::Instant;

use super::{ANSWER_BYTES, Failure, LAST_LINES, Twin, why_ended};

/// How long a look at what is here may take: it reads files, and the maker's tools answer slowly
/// the first time.
const LOOK_WITHIN: Duration = Duration::from_secs(5);
/// How long a problem may take to mend: a device is stopped and started.
const MEND_WITHIN: Duration = Duration::from_secs(420);
/// How often bytes alone are told at most.
const TOLD_EVERY: Duration = Duration::from_millis(250);
/// The systems a device can be made with here.
const SYSTEMS: [ScreenOs; 3] = [ScreenOs::Ios, ScreenOs::Android, ScreenOs::Linux];

/// A line of `twin setup --json`.
#[derive(Deserialize)]
struct Line {
    setup: Said,
}

#[derive(Deserialize)]
struct Said {
    ready: bool,
    download: Option<u64>,
    #[serde(default)]
    licenses: Vec<Terms>,
    steps: Vec<Step>,
}

#[derive(Deserialize)]
struct Terms {
    name: String,
    url: String,
}

#[derive(Deserialize)]
struct Step {
    id: String,
    name: String,
    state: Open<SetupState>,
    received: Option<u64>,
    size: Option<u64>,
    said: Option<String>,
    act: Option<Act>,
}

#[derive(Deserialize)]
struct Act {
    label: String,
    url: Option<String>,
}

/// The answer of `twin doctor --json`.
#[derive(Deserialize)]
struct Doctor {
    problems: Vec<Problem>,
}

#[derive(Deserialize)]
struct Problem {
    id: String,
    twin: Option<ScreenId>,
    os: Option<String>,
    said: String,
    fix: Option<Open<ScreenFix>>,
}

impl Said {
    fn told(self, os: ScreenOs) -> ScreenSetup {
        let licenses = self.licenses.into_iter().map(|terms| SetupLicense {
            name: terms.name,
            url: terms.url,
            meta: None,
        });
        ScreenSetup {
            os: Open::Known(os),
            ready: self.ready,
            running: false,
            download: self.download.map(Count::capped),
            licenses: licenses.collect(),
            steps: self.steps.into_iter().map(Step::told).collect(),
            meta: None,
        }
    }
}

impl Step {
    fn told(self) -> SetupStep {
        SetupStep {
            id: self.id,
            name: self.name,
            state: self.state,
            received: self.received.map(Count::capped),
            size: self.size.map(Count::capped),
            said: self.said,
            act: self.act.map(|act| SetupAct {
                label: act.label,
                url: act.url,
                meta: None,
            }),
            meta: None,
        }
    }
}

impl Problem {
    fn told(self) -> ScreenProblem {
        ScreenProblem {
            id: self.id,
            device: self.twin,
            os: self.os,
            said: self.said,
            fix: self.fix,
            meta: None,
        }
    }
}

/// A system by the program's name for it.
pub(super) const fn system(os: ScreenOs) -> &'static str {
    match os {
        ScreenOs::Ios => "ios",
        ScreenOs::Android => "android",
        ScreenOs::Linux => "linux",
    }
}

/// The same setup with no bytes said: what of it is told at once, however often it changes.
fn but_bytes(setup: &ScreenSetup) -> ScreenSetup {
    let mut bare = setup.clone();
    bare.download = None;
    for step in &mut bare.steps {
        step.received = None;
    }
    bare
}

impl Twin {
    /// What each system needs, and what is wrong; none of either where the program says neither.
    pub(super) async fn looked(&self) -> (Option<Vec<ScreenSetup>>, Option<Vec<ScreenProblem>>) {
        let [ios, android, linux] = SYSTEMS;
        let (ios, android, linux, problems) = tokio::join!(
            self.needs(ios),
            self.needs(android),
            self.needs(linux),
            self.problems()
        );
        let setups: Vec<_> = [ios, android, linux].into_iter().flatten().collect();
        ((!setups.is_empty()).then_some(setups), problems)
    }

    async fn needs(&self, os: ScreenOs) -> Option<ScreenSetup> {
        let args = ["setup", system(os), "--check"];
        let answer = self.ask(&args, LOOK_WITHIN).await.ok()?;
        let line: Line = serde_json::from_slice(&answer).ok()?;
        Some(line.setup.told(os))
    }

    async fn problems(&self) -> Option<Vec<ScreenProblem>> {
        let answer = self.ask(&["doctor"], LOOK_WITHIN).await.ok()?;
        let doctor: Doctor = serde_json::from_slice(&answer).ok()?;
        Some(doctor.problems.into_iter().map(Problem::told).collect())
    }

    /// Mends a problem the program named; the devices once it is mended.
    pub(crate) async fn mend(&self, problem: &str) -> ScreensAnswer {
        match self.ask(&["doctor", "--fix", problem], MEND_WITHIN).await {
            Ok(_) => self.list().await,
            Err(why) => ScreensAnswer::Refused(why),
        }
    }

    /// Brings what `os` needs, `tell` hearing its steps as they go; the devices once it is all
    /// here. It has no limit of time: gigabytes come over whatever line there is, and a person may
    /// be asked for something. Dropped, it is stopped, and what came is kept for the next time.
    pub(crate) async fn set_up(
        &self,
        os: ScreenOs,
        accepted: bool,
        tell: mpsc::Sender<ScreenSetup>,
    ) -> ScreensAnswer {
        match self.run_setup(os, accepted, tell).await {
            Ok(()) => self.list().await,
            Err(why) => ScreensAnswer::Refused(why),
        }
    }

    async fn run_setup(
        &self,
        os: ScreenOs,
        accepted: bool,
        tell: mpsc::Sender<ScreenSetup>,
    ) -> Result<(), String> {
        let program = Program::new(self.found().await?)
            .args(["setup", system(os), "--json"])
            .args(accepted.then_some("--accept-licenses"))
            .env(&self.env);
        let launched = localixd_process::launch(&Launch::new(program).lines(LAST_LINES)).await;
        let Launched {
            stdin,
            stdout,
            life,
        } = launched.map_err(|error| error.to_string())?;
        let reading = async {
            let (_input, mut lines) = localixd_transport::over(stdout, stdin, ANSWER_BYTES);
            let mut told: Option<(ScreenSetup, Instant)> = None;
            let mut failed = None;
            while let Some(Ok(line)) = lines.next().await {
                if let Ok(failure) = serde_json::from_str::<Failure>(&line) {
                    failed = Some(failure.error.message);
                } else if let Ok(line) = serde_json::from_str::<Line>(&line) {
                    let setup = line.setup.told(os);
                    let bare = but_bytes(&setup);
                    let again = (told.as_ref())
                        .is_some_and(|(last, at)| *last == bare && at.elapsed() < TOLD_EVERY);
                    if !again {
                        told = Some((bare, Instant::now()));
                        // Nobody there to hear it costs the telling, not the work.
                        drop(tell.send(setup).await);
                    }
                }
            }
            failed
        };
        let (failed, finished) = tokio::join!(reading, life.run(std::future::pending()));
        let finished = finished.map_err(|error| error.to_string())?;
        match failed {
            Some(why) => Err(why),
            None if finished.exit == Exit::Code(0) => Ok(()),
            None => Err(why_ended(Some(&finished))),
        }
    }
}
