//! The window over any other app (TERM-190, TERM-196): one shortcut takes where the person is there, and a small window
//! in the corner of the screen offers what can be done with it. The agent and its session are the page's, which is an ordinary client of
//! localixd; here is what a page cannot do itself: look into the app in front and act there, stand over it, and put a text in.
//!
//! What another system needs of its own is behind two traits: the other apps (`localix_desk::Desk`) and a window that
//! stands over them ([`Over`]). Here they are joined. It is a program of its own beside Localix Code (on the Mac
//! `platform/macos/wing.rs`), which runs while the person has it on.

mod commands;
mod files;
mod heard;
mod hold;
mod ideas;
mod now;
mod on;
mod place;
mod turns;

use std::sync::{Mutex, MutexGuard, PoisonError};

use localix_desk::Desk;
use tauri::{AppHandle, Emitter as _, Manager as _, WebviewWindow};

pub(crate) use commands::*;
pub(crate) use files::*;
pub(crate) use ideas::*;
pub(crate) use now::Now;
pub(crate) use place::Rect;

use on::On;

/// The card's window, which is none of the person's.
pub(crate) const CARD: &str = "card";
/// The shortcut of the page's table (`key-table.ts`) that is for this.
pub(crate) const KEY: &str = "open-wing";

/// How the window stands there.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Manner {
    /// It takes the keys.
    Takes,
    /// The keys stay where they are; without them it hears what the person does in the app under it.
    Stays,
    /// It has none for a moment, while something is done in the app under it, and hears nothing. An app that comes in front by
    /// that is the one it stands over after.
    Aside,
    /// Folded into its corner of the screen: it never has any, and stands over every app.
    Corner,
    /// Folded, with nothing to say: it leaves a full screen alone.
    Quiet,
}

/// What the person does while the card is seen.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Heard {
    /// They go to another app.
    Away,
    /// They came to the card: it has the keys.
    Came,
    /// They went from it into the app under it, which has the keys now.
    Went,
    /// They clicked or typed there.
    Touched,
    /// The pointer came to the card, or left it.
    Pointed(bool),
    /// They dragged the card here.
    Moved(Rect),
}

/// How a system has a window stand over another app and take the keys while that app stays in front. Each call is made
/// on the main thread.
pub(crate) trait Over: Send + Sync {
    /// Makes `window` one; `heard` is told what the person does while it is seen.
    fn stand(&self, window: &WebviewWindow, heard: Box<dyn Fn(Heard) + Send + Sync>) -> bool;
    /// Shows it there, or moves it: its lower right corner is what stays.
    fn show(&self, at: Rect, manner: Manner);
    /// An app is opened for the person, or `is` no more: one that comes in front meanwhile is none they have gone to.
    fn goes(&self, is: bool);
    /// The button is down on ground of the page's own: it goes with the pointer until that is let go.
    fn drag(&self);
    /// Out of sight: the keys are the app's in front again.
    fn hide(&self);
    /// Lets go of the window before it is closed.
    fn gone(&self);
    /// Has it light or dark; none, as the system is.
    fn look(&self, light: Option<bool>);
}

/// What a system gives.
#[derive(Clone, Copy)]
pub(crate) struct System {
    pub(crate) desk: fn() -> Option<Box<dyn Desk>>,
    pub(crate) over: &'static dyn Over,
    /// Has a text go on in a chat of Localix Code.
    pub(crate) chat: fn(&AppHandle, String) -> Result<(), String>,
    /// Has Localix Code keep preferences that were chosen here, a JSON object; its answer is all of them as they are now.
    pub(crate) prefer: fn(&AppHandle, &str) -> Result<String, String>,
    /// Shows Localix Code's Settings at the languages that can be spoken.
    pub(crate) voices: fn(),
}

/// The window, once it is made.
pub(crate) struct Anywhere {
    system: System,
    on: Mutex<Option<On>>,
    /// What is open in Localix Code's window in front, or was last: told to the page as it begins.
    now: Mutex<Now>,
    /// The person's preferences as Localix Code's page keeps them, which the window looks by too.
    looks: Mutex<Option<String>>,
}

impl Anywhere {
    pub(crate) fn of(system: System) -> Self {
        Self {
            system,
            on: Mutex::default(),
            now: Mutex::default(),
            looks: Mutex::default(),
        }
    }

    /// Works on it where it is on.
    fn with<T>(&self, work: impl FnOnce(&mut On) -> T) -> Option<T> {
        held(&self.on).as_mut().map(work)
    }

    /// Makes the window. On the main thread, as windows are made there.
    pub(crate) fn begin(&self, app: &AppHandle) -> Result<(), String> {
        let made = On::begin(app, self.system)?;
        *held(&self.on) = Some(made);
        Ok(())
    }

    /// Opens it over the app in front, where the page is there; else as soon as it is.
    pub(crate) fn open(&self) {
        self.with(On::call);
    }

    /// What is open now: the window makes its next session ready for it.
    pub(crate) fn opened(&self, now: Now) {
        held(&self.now).clone_from(&now);
        self.with(|on| on.now(&now));
    }

    fn open_now(&self) -> Now {
        held(&self.now).clone()
    }

    /// The person's preferences are these now.
    pub(crate) fn looks(&self, looks: Option<String>) {
        *held(&self.looks) = looks;
        self.looks_on();
    }

    /// They were chosen in the window's own page, which goes by them already: told to one that begins later.
    fn chose(&self, looks: String) {
        *held(&self.looks) = Some(looks);
    }

    fn looks_on(&self) {
        let looks = held(&self.looks).clone();
        if let Some(looks) = looks {
            self.with(|on| on.looks(looks));
        }
    }
}

/// A shortcut of this went `down`, or was let go; false where `id` is another's.
pub(crate) fn pressed(app: &AppHandle, id: &str, down: bool) -> bool {
    if id != KEY {
        return false;
    }
    let does = if down { On::press } else { On::lift };
    app.state::<Anywhere>().with(does);
    true
}

/// Tells the card's page.
fn tell(app: &AppHandle, event: &str, what: impl serde::Serialize + Clone) {
    if let Err(why) = app.emit_to(CARD, event, what) {
        eprintln!("Localix Wing: the window was not told: {why}");
    }
}

fn held<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}
