//! Writing in any app (TERM-190): a shortcut takes the text in front, the model of the chat that is open puts it right,
//! translates it, goes on with it or answers, and a card over that app shows it and puts it in.
//!
//! What another system needs of its own is behind two traits: the other apps (`localix_desk::Desk`) and a window that
//! stands over them ([`Over`]). What the model is asked is the crate `localix_write`'s, how the card looks the page's.
//! Here they are joined. Until the person turns it on none of it is there: no window, no session, no leave asked; and
//! turned off it is all gone again.

mod commands;
mod on;
mod place;

use std::sync::{Mutex, MutexGuard, PoisonError};

use localix_desk::Desk;
use localix_write::Now;
use tauri::{AppHandle, Emitter as _, Manager as _, WebviewWindow};

pub(crate) use commands::*;
pub(crate) use place::Rect;

use on::On;

/// The card's window, which is none of the person's.
pub(crate) const CARD: &str = "card";
/// The shortcuts of the page's table (`key-table.ts`) that are for this.
pub(crate) const FIX: &str = "write-anywhere";
pub(crate) const TRANSLATE: &str = "translate-anywhere";

/// How a system has a window stand over another app and take the keys while that app stays in front. Each call is made
/// on the main thread.
pub(crate) trait Over: Send + Sync {
    /// Makes `window` one; `left` is called as the person goes on elsewhere: they click there, or type while the card
    /// has not the keys.
    fn stand(&self, window: &WebviewWindow, left: Box<dyn Fn() + Send + Sync>) -> bool;
    /// Shows it there; with `keys` it takes them.
    fn show(&self, at: Rect, keys: bool);
    /// Out of sight: the keys are the app's in front again.
    fn hide(&self);
    /// Lets go of the window before it is closed.
    fn gone(&self);
}

/// What a system gives.
#[derive(Clone, Copy)]
pub(crate) struct System {
    pub(crate) desk: fn() -> Option<Box<dyn Desk>>,
    pub(crate) over: &'static dyn Over,
}

/// The feature, on or off.
pub(crate) struct Anywhere {
    system: System,
    on: Mutex<Option<On>>,
    /// What is open in the window that was in front last: known to it the moment it is turned on.
    now: Mutex<Now>,
}

impl Anywhere {
    pub(crate) fn of(system: System) -> Self {
        Self {
            system,
            on: Mutex::default(),
            now: Mutex::default(),
        }
    }

    /// Works on it where it is on.
    fn with<T>(&self, work: impl FnOnce(&mut On) -> T) -> Option<T> {
        held(&self.on).as_mut().map(work)
    }

    /// Turns it on or off. On the main thread, as windows are made and closed there.
    fn turn(&self, app: &AppHandle, on: bool) -> Result<(), String> {
        let mut now = held(&self.on);
        if on == now.is_some() {
            return Ok(());
        }
        let last = now.take();
        drop(now);
        // Outside the lock: closing it calls back.
        drop(last);
        if on {
            let made = On::begin(app, self.system, held(&self.now).clone())?;
            *held(&self.on) = Some(made);
        }
        Ok(())
    }

    /// What is open now, for the next question.
    fn opened(&self, now: Now) {
        held(&self.now).clone_from(&now);
        self.with(|on| on.write.now(now));
    }
}

/// A shortcut of this was pressed; false where `id` is another's.
pub(crate) fn pressed(app: &AppHandle, id: &str) -> bool {
    let mode = match id {
        FIX => None,
        TRANSLATE => Some("translate"),
        _ => return false,
    };
    let id = id.to_owned();
    app.state::<Anywhere>().with(|on| on.press(app, id, mode));
    true
}

/// Tells the card's page.
fn tell(app: &AppHandle, event: &str, what: impl serde::Serialize + Clone) {
    if let Err(why) = app.emit_to(CARD, event, what) {
        eprintln!("Localix Code: the card was not told: {why}");
    }
}

fn held<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}
