//! The app never ends by a failure in one part of it. A panic in what the system calls (a press, a scroll, a
//! notice, a page's command) goes up through the event loop and ends the whole app, with every chat in it, and leaves no
//! report, as the system sees an app that quit. So each such place does its work through [`steady`], which holds the
//! panic there; and [`note_in`] has each one written down, so that the fault is found and not only survived.

use std::fs::{File, OpenOptions, create_dir_all};
use std::io::Write as _;
use std::panic::{AssertUnwindSafe, PanicHookInfo, catch_unwind, set_hook, take_hook};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// The file's name in the app's folder of logs.
pub const NOTES: &str = "faults.log";
/// The notes are begun anew past this: a fault that comes with each scroll does not fill the disk.
const MOST: u64 = 64 * 1024;

/// Does `work`; none where it panicked, and what called goes on. What `work` had borrowed or locked is let go as it
/// unwinds, so the next call finds it free.
pub fn steady<T>(work: impl FnOnce() -> T) -> Option<T> {
    catch_unwind(AssertUnwindSafe(work)).ok()
}

/// From now on each panic, held or not, is a line in [`NOTES`] in `folder`: when, the app's `version`, and where.
pub fn note_in(folder: PathBuf, version: String) {
    let before = take_hook();
    set_hook(Box::new(move |fault| {
        before(fault);
        // A disk that is full or a folder that is shut must not be a second fault.
        let _ = note(&folder, &version, fault);
    }));
}

fn note(folder: &Path, version: &str, fault: &PanicHookInfo<'_>) -> std::io::Result<()> {
    create_dir_all(folder)?;
    let mut notes = opened(&folder.join(NOTES))?;
    let when = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_secs());
    let place = fault
        .location()
        .map_or_else(|| "nowhere".to_owned(), ToString::to_string);
    // Words put together as it failed may hold the person's own text: those of the program alone are kept.
    let said = fault.payload().downcast_ref::<&'static str>();
    let said = said.copied().unwrap_or("(its words are left out)");
    writeln!(notes, "{when} {version} {place} {said}")
}

fn opened(notes: &Path) -> std::io::Result<File> {
    let long = notes.metadata().is_ok_and(|file| file.len() > MOST);
    if long {
        return File::create(notes);
    }
    OpenOptions::new().create(true).append(true).open(notes)
}
