//! What Localix Code and Localix Wing tell each other, in small files of one folder that only the person can read: what is
//! open in Localix Code and how it looks (`told.json`), what Wing may do and how it ended (`said.json`), a text on its
//! way to a chat (`chat.json`), and the preferences the person chose in Wing (`chosen.json`), which are Localix Code's to keep. A file holds what is said last, so whichever of the two starts first finds it there, and
//! one that is not there or cannot be read is as if nothing was said.

use std::fs::{self, DirBuilder, OpenOptions};
use std::io::{self, Write as _};
use std::os::unix::fs::{DirBuilderExt as _, OpenOptionsExt as _};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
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

/// Preferences by their names, as the page has them.
pub(super) type Chosen = Map<String, Value>;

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

    /// The text on its way to a chat, once.
    pub(super) fn take(&self) -> Option<String> {
        let (chat, sent) = self.once::<Chat>("chat.json")?;
        let old = sent.elapsed().is_ok_and(|age| age > FRESH);
        (!old).then_some(chat.text)
    }

    /// Lays what was `chosen`, a JSON object of preferences, over what is there and was not taken yet.
    pub(super) fn prefer(&self, chosen: &str) -> io::Result<()> {
        let chosen: Chosen = serde_json::from_str(chosen)?;
        let mut all: Chosen = self.read("chosen.json").unwrap_or_default();
        all.extend(chosen);
        self.write("chosen.json", &all)
    }

    pub(super) fn has_chosen(&self) -> bool {
        self.0.join("chosen.json").exists()
    }

    /// What was chosen, once. It waits as long as Localix Code is shut.
    pub(super) fn take_chosen(&self) -> Option<Chosen> {
        self.once("chosen.json").map(|(chosen, _)| chosen)
    }

    /// The person's preferences with what they chose in Wing, whether Localix Code has taken that or not.
    pub(super) fn looks(&self) -> Option<String> {
        // In this order: what is taken between the two is in what is told a moment after, of which Wing hears.
        let chosen: Option<Chosen> = self.read("chosen.json");
        let looks = self.told().looks;
        match chosen {
            Some(chosen) => Some(laid(looks, &chosen)),
            None => looks,
        }
    }

    /// What that file holds and when it was written: whoever takes it is the only one that has it.
    fn once<T: DeserializeOwned>(&self, name: &str) -> Option<(T, SystemTime)> {
        let taken = format!("{name}.taken");
        let mine = self.0.join(&taken);
        fs::rename(self.0.join(name), &mine).ok()?;
        let written = fs::metadata(&mine).and_then(|file| file.modified());
        let held = self.read(&taken);
        let _ = fs::remove_file(&mine);
        Some((held?, written.ok()?))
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

/// These preferences, a JSON object, with `chosen` in the place of what they were; `chosen` alone, where there are none.
pub(super) fn laid(looks: Option<String>, chosen: &Chosen) -> String {
    let looks = looks.and_then(|looks| serde_json::from_str::<Chosen>(&looks).ok());
    let mut all = looks.unwrap_or_default();
    all.extend(chosen.clone());
    Value::Object(all).to_string()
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

    use serde_json::json;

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
    fn what_is_chosen_in_wing_waits_for_localix_code_and_holds_meanwhile() -> Checked {
        let record = record("chosen");
        assert_eq!(record.looks(), None);
        assert!(!record.has_chosen() && record.take_chosen().is_none());
        record.tell(&Told {
            looks: Some(r#"{"theme":"dark","wingModel":null}"#.to_owned()),
            ..Told::default()
        })?;
        record.prefer(r#"{"wingModel":{"value":"a"},"talksBy":"voice"}"#)?;
        record.prefer(r#"{"wingModel":{"value":"b"}}"#)?;
        assert!(record.prefer("[1]").is_err(), "no preferences");
        let file = fs::metadata(record.0.join("chosen.json"))?;
        assert_eq!(file.permissions().mode() & 0o777, 0o600);
        let looks = record.looks().ok_or("none")?;
        let looks: serde_json::Value = serde_json::from_str(&looks)?;
        let with = json!({"theme": "dark", "wingModel": {"value": "b"}, "talksBy": "voice"});
        assert_eq!(looks, with);
        assert!(record.has_chosen());
        let chosen = record.take_chosen().ok_or("none")?;
        assert_eq!(
            serde_json::Value::Object(chosen),
            json!({"wingModel": {"value": "b"}, "talksBy": "voice"})
        );
        assert!(record.take_chosen().is_none(), "once");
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
