//! A localixd that stands in for the person's in the tests (`tests/localixd`), each in a folder of its own.

use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU32, Ordering};

use crate::daemon::Daemon;

pub(crate) struct Stand {
    pub(crate) folder: PathBuf,
}

impl Stand {
    /// One that is as `how` says.
    pub(crate) fn new(how: &str) -> Self {
        static LAST: AtomicU32 = AtomicU32::new(0);
        let name = format!(
            "write-stand-{}-{}",
            std::process::id(),
            LAST.fetch_add(1, Ordering::Relaxed)
        );
        let stand = Self {
            folder: std::env::temp_dir().join(name),
        };
        assert!(std::fs::create_dir_all(&stand.folder).is_ok());
        let program = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/localixd");
        assert!(std::fs::copy(program, stand.program()).is_ok());
        stand.is(how);
        stand
    }

    fn program(&self) -> PathBuf {
        self.folder.join("localixd")
    }

    pub(crate) fn daemon(&self) -> Daemon {
        Daemon::at(self.program())
    }

    /// The messages it was sent that hold `part`.
    pub(crate) fn heard(&self, part: &str) -> Vec<String> {
        self.lines("heard", part)
    }

    /// The sessions it began.
    pub(crate) fn begun(&self) -> Vec<String> {
        self.lines("begun", "")
    }

    /// Those that began a session hang from now on: they are there and do nothing.
    pub(crate) fn hangs(&self) {
        let all = self.begun().into_iter();
        let all: Vec<_> = all.map(|one| one.replace('s', "")).collect();
        let kill = Command::new("kill").arg("-STOP").args(all).status();
        assert!(kill.is_ok_and(|kill| kill.success()));
    }

    /// How many times it was run.
    pub(crate) fn ran(&self) -> usize {
        self.lines("ran", "").len()
    }

    /// Those of its processes that still run.
    pub(crate) fn runs(&self) -> Vec<String> {
        let mut all = self.lines("ran", "");
        all.retain(|one| {
            let mut kill = Command::new("kill");
            let there = kill.args(["-0", one]).stderr(Stdio::null()).status();
            there.is_ok_and(|there| there.success())
        });
        all
    }

    fn lines(&self, file: &str, part: &str) -> Vec<String> {
        let all = std::fs::read_to_string(self.folder.join(file)).unwrap_or_default();
        let all = all.lines().filter(|line| line.contains(part));
        all.map(str::to_owned).collect()
    }

    /// From now on it is so.
    pub(crate) fn is(&self, how: &str) {
        assert!(std::fs::write(self.folder.join("how"), format!("{how}\n")).is_ok());
    }

    /// It answers this.
    pub(crate) fn says(&self, what: &str) {
        assert!(std::fs::write(self.folder.join("says"), format!("{what}\n")).is_ok());
    }
}

impl Drop for Stand {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.folder);
    }
}
