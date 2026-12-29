//! Localix Wing (TERM-198): the window over other apps (`crate::anywhere`) as a program of its own inside Localix Code's
//! bundle, by its own name and icon in the Dock. The system gives what a person allows (reading other apps, seeing the
//! screen) to a program by its bundle, so what Wing may do is Wing's alone, and Wing stands on when Localix Code is shut.
//!
//! It is the same executable in a bundle of its own (`scripts/wing.sh`), and which of the two this is, is told by the
//! bundle's id. Localix Code has the door to it (`door`): it starts and ends it, and tells it what is open. Wing (`app`)
//! is the window itself. Between them are two small files (`record`) and a word that there is something new in them.

mod app;
pub(super) mod door;
mod record;

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

pub(crate) use app::Wing;
pub(super) use app::{prefer, send, voices};
pub(super) use door::Door;

/// The id of its bundle.
const ID: &str = "ai.localix.wing";
/// Where its bundle stands in Localix Code's.
const PLACE: &str = "Contents/Helpers/Localix Wing.app";
/// What Localix Code starts it with: it waits for its shortcut. Started by the person, it opens.
const QUIET: &str = "--quiet";
/// The name its orders are posted under, each an [`Order`].
const ORDERS: &str = "ai.localix.wing.order";
/// The name it says under that it has written something anew: what it may do, or what the person has chosen in it.
const SAID: &str = "ai.localix.wing.said";
/// Localix Code's own address for a text that goes on in a chat there: the text is in the record, never in the address,
/// which any page may open.
const CHAT: &str = "ai.localix.code://wing";
/// Its section of Localix Code's Settings.
const SETTINGS: &str = "ai.localix.code://settings/wing";
/// The section with the languages that can be spoken.
const VOICES: &str = "ai.localix.code://settings/voice";

/// What Localix Code asks of it, a word each.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Order {
    /// What it is told is written anew.
    Told,
    /// Open over the app in front.
    Open,
    /// Say again what it may do.
    Look,
    AllowReads,
    AllowSees,
    /// End.
    Quit,
}

impl Order {
    const ALL: [(Self, &'static str); 6] = [
        (Self::Told, "told"),
        (Self::Open, "open"),
        (Self::Look, "look"),
        (Self::AllowReads, "allow-reads"),
        (Self::AllowSees, "allow-sees"),
        (Self::Quit, "quit"),
    ];

    fn read(word: &str) -> Option<Self> {
        let mut all = Self::ALL.into_iter();
        all.find(|(_, its)| *its == word).map(|(order, _)| order)
    }

    fn post(self) {
        if let Some((_, word)) = Self::ALL.into_iter().find(|(order, _)| *order == self) {
            localix_macos::signals::post(ORDERS, word);
        }
    }
}

/// Whether `url` is Localix Code's address for a text from Wing.
pub(super) fn is_chat(url: &tauri::Url) -> bool {
    url.as_str() == CHAT
}

/// The app's bundle this program runs from.
fn own_bundle() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let exe = std::fs::canonicalize(&exe).unwrap_or(exe);
    super::update::place::bundle_of(&exe).map(Path::to_path_buf)
}

/// Has the system open what `args` name (`/usr/bin/open`); a failure is said in the log.
fn system_opens<'a>(args: impl IntoIterator<Item = &'a std::ffi::OsStr>) {
    let begun = Command::new("/usr/bin/open")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .spawn();
    match begun {
        // It ends in a moment, and is waited for off the window's thread.
        Ok(mut child) => {
            let waits = move || match child.wait() {
                Ok(ended) if ended.success() => {}
                Ok(ended) => eprintln!("Localix Wing: open ended with {ended}"),
                Err(why) => eprintln!("Localix Wing: open was lost: {why}"),
            };
            drop(std::thread::spawn(waits));
        }
        Err(why) => eprintln!("Localix Wing: nothing was opened: {why}"),
    }
}

#[cfg(test)]
mod tests {
    use super::{CHAT, ID, Order, SETTINGS, is_chat};

    #[test]
    fn an_order_is_read_as_it_was_posted() {
        for (order, word) in Order::ALL {
            assert_eq!(Order::read(word), Some(order), "{word}");
        }
        assert_eq!(Order::read("begin"), None);
    }

    /// The bundle `scripts/wing.sh` packs is the one the program knows itself and its build by.
    #[test]
    fn the_bundle_is_named_as_the_program_looks_for_it() {
        let packed = include_str!("../../../wing/Info.plist");
        let says = |key: &str, value: &str| {
            packed.contains(&format!("<key>{key}</key>\n  <string>{value}</string>"))
        };
        assert!(says("CFBundleIdentifier", ID));
        assert!(says("CFBundleExecutable", "localix-wing"));
    }

    #[test]
    fn a_text_from_wing_comes_by_one_address_that_holds_none_of_it() {
        let url = |text: &str| tauri::Url::parse(text).ok();
        assert!(url(CHAT).is_some_and(|url| is_chat(&url)));
        assert!(url("ai.localix.code://wing?text=Hi").is_some_and(|url| !is_chat(&url)));
        assert!(url(SETTINGS).is_some_and(|url| !is_chat(&url)));
    }
}
