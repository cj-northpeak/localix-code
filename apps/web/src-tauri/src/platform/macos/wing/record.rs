//! What Localix Code and Localix Wing tell each other, in small files of one folder that only the person can read: what is
//! open in Localix Code and how it looks (`told.json`), what Wing may do and how it ended (`said.json`), and a text on its
//! way to a chat (`chat.json`). A file holds what is said last, so whichever of the two starts first finds it there, and
//! one that is not there or cannot be read is as if nothing was said.

use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{self, Write as _};
use std::os::unix::fs::{DirBuilderExt as _, OpenOptionsExt as _};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager as _};

use crate::anywhere::Now;

/// A text nobody came for is dropped after so long: it is no chat the person still means to go on with.
const FRESH: Duration = Duration::from_secs(5 * 60);

/// What Localix Code tells Wing.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub(super) struct Told {
    /// The chord that opens it, in the grammar of the page's table; none, the person took it off.
    pub(super) keys: Option<String>,
    /// What is open in the window in front, or was last.
    pub(super) now: Now,
    /// The person's preferences on this Mac, as their page keeps them.
    pub(super) looks: Option<String>,
}

/// What Wing says of itself.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub(super) struct Said {
    pub(super) reads: bool,
    pub(super) sees: bool,
    /// The person quit it, not Localix Code and not the system as they logged out.
    #[serde(default)]
    pub(super) left: bool,
    /// The build it runs ([`build_of`]): one that Localix Code has replaced since is started anew.
    #[serde(default)]
    pub(super) build: u64,
}

#[derive(Serialize, Deserialize)]
struct Chat {
    text: String,
}

/// The folder of these files.
#[derive(Clone, Debug)]
pub(super) struct Record(PathBuf);

impl Record {
    /// Localix Code's own folder of this Mac, whichever of the two asks.
    pub(super) fn of(app: &AppHandle) -> Result<Self, String> {
        let data = app.path().data_dir().map_err(|why| why.to_string())?;
        Ok(Self(data.join("ai.localix.code").join("wing")))
    }

    pub(super) fn told(&self) -> Told {
        self.read("told.json").unwrap_or_default()
    }

    pub(super) fn tell(&self, told: &Told) -> io::Result<()> {
        self.write("told.json", told)
    }

    pub(super) fn said(&self) -> Said {
        self.read("said.json").unwrap_or_default()
    }

    pub(super) fn say(&self, said: &Said) -> io::Result<()> {
        self.write("said.json", said)
    }

    pub(super) fn send(&self, text: String) -> io::Result<()> {
        self.write("chat.json", &Chat { text })
    }

    /// The text on its way to a chat, once: whoever takes it is the only one that has it.
    pub(super) fn take(&self) -> Option<String> {
        let (from, mine) = (self.0.join("chat.json"), self.0.join("chat.taken"));
        fs::rename(from, &mine).ok()?;
        let sent = fs::metadata(&mine).and_then(|file| file.modified());
        let chat = self.read::<Chat>("chat.taken");
        let _ = fs::remove_file(&mine);
        let old = sent.ok()?.elapsed().is_ok_and(|age| age > FRESH);
        chat.filter(|_| !old).map(|chat| chat.text)
    }

    fn read<T: DeserializeOwned>(&self, name: &str) -> Option<T> {
        serde_json::from_slice(&fs::read(self.0.join(name)).ok()?).ok()
    }

    /// Whole or not at all: a file half written is never read.
    fn write(&self, name: &str, what: &impl Serialize) -> io::Result<()> {
        DirBuilder::new()
            .recursive(true)
            .mode(0o700)
            .create(&self.0)?;
        let made = self.0.join(format!("{name}.{}", std::process::id()));
        let mut file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&made)?;
        file.write_all(&serde_json::to_vec(what)?)?;
        fs::rename(&made, self.0.join(name))
    }
}

/// The build of the Wing in `bundle`, told apart from the one before by when its program was made; 0, there is none.
pub(super) fn build_of(bundle: &Path) -> u64 {
    let program = bundle.join("Contents/MacOS/localix-wing");
    let made = fs::metadata(program).and_then(|file| file.modified());
    let since = made
        .ok()
        .and_then(|at: SystemTime| at.duration_since(UNIX_EPOCH).ok());
    since.map_or(0, |since| since.as_secs())
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::os::unix::fs::PermissionsExt as _;
    use std::time::SystemTime;

    use super::{FRESH, Record, Said, Told};

    type Checked = Result<(), Box<dyn std::error::Error>>;

    fn record(name: &str) -> Record {
        let folder = std::env::temp_dir().join(format!("lx-wing-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&folder);
        Record(folder)
    }

    #[test]
    fn what_was_said_last_is_there_for_whoever_starts_later() -> Checked {
        let record = record("last");
        assert_eq!(record.told(), Told::default());
        assert_eq!(record.said(), Said::default());
        let mut told = Told {
            keys: Some("ctrl+alt+f".to_owned()),
            ..Told::default()
        };
        record.tell(&told)?;
        told.looks = Some("{}".to_owned());
        record.tell(&told)?;
        assert_eq!(record.told(), told);
        let file = fs::metadata(record.0.join("told.json"))?;
        assert_eq!(file.permissions().mode() & 0o777, 0o600);
        fs::write(record.0.join("told.json"), "half a fi")?;
        assert_eq!(record.told(), Told::default());
        Ok(fs::remove_dir_all(record.0)?)
    }

    #[test]
    fn a_text_goes_to_one_chat_and_never_to_one_of_another_day() -> Checked {
        let record = record("chat");
        assert_eq!(record.take(), None);
        record.send("Hello".to_owned())?;
        assert_eq!(record.take().as_deref(), Some("Hello"));
        assert_eq!(record.take(), None);
        record.send("Yesterday's".to_owned())?;
        let file = fs::File::options()
            .write(true)
            .open(record.0.join("chat.json"))?;
        file.set_modified(SystemTime::now() - 2 * FRESH)?;
        assert_eq!(record.take(), None);
        Ok(fs::remove_dir_all(record.0)?)
    }
}
