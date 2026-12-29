//! The window for the app in front, and what the shortcut comes to.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use localix_desk::Desk;
use localix_steady::steady;
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager as _, WebviewUrl, WebviewWindowBuilder};

use super::heard::hears;
use super::hold::{HOLD, Hold, Let};
use super::now::{Now, Told};
use super::place::{Corner, Rect, Size, area_of, corner, corner_of};
use super::{Anywhere, CARD, Manner, System, tell};

pub(super) struct On {
    /// Each window that is worked in, by the number of the opening it was looked at for: until the page gives it back.
    desks: HashMap<u64, Arc<dyn Desk>>,
    system: System,
    app: AppHandle,
    /// Where the agent works with no project open.
    folder: PathBuf,
    /// The one the window is open over, or is just being looked at for; none, it is shut.
    front: Option<u64>,
    /// The window may be shown: where the person is was looked at, or why it was not is said.
    stands: bool,
    /// The room of the screen they were on last.
    area: Option<Rect>,
    /// Where in that room its lower right corner is, and the file that is kept in.
    corner: Corner,
    kept: PathBuf,
    /// It was shown and not hidden since: a press of the shortcut goes by what the person sees.
    seen: bool,
    /// Its size as last drawn, and how it stood folded.
    size: Size,
    folded: Manner,
    /// The app has its keys for a moment: something is done there.
    aside: bool,
    /// How often it had them so far: what ends an earlier time ends no later one.
    asides: u64,
    /// The window has the keys. Told by it as it gets and loses them, maybe while this is worked on: so by itself.
    keys: Arc<AtomicBool>,
    /// It is to take them as it is shown next.
    takes: bool,
    /// The number of the last opening.
    turn: u64,
    /// The page is there, and hears what it is told.
    hears: bool,
    /// It was called before the page was there: it opens as that is.
    called: bool,
    /// The shortcut, as it is pressed.
    hold: Hold,
}

/// Where the person is, for the page.
#[derive(Clone, Serialize)]
struct Opened {
    desk: u64,
    from: Option<u64>,
    look: Value,
    now: Told,
}

impl On {
    pub(super) fn begin(app: &AppHandle, system: System) -> Result<Self, String> {
        let folder = app.path().app_cache_dir().map_err(|why| why.to_string())?;
        let folder = folder.join("talks");
        std::fs::create_dir_all(&folder).map_err(|why| why.to_string())?;
        let kept = app.path().app_config_dir().map_err(|why| why.to_string())?;
        let kept = kept.join("corner.json");
        let page = WebviewUrl::App("index.html?card=1".into());
        let window = WebviewWindowBuilder::new(app, CARD, page)
            .title("Localix Wing")
            .visible(false)
            .focused(false)
            .decorations(false)
            .transparent(true)
            .skip_taskbar(true)
            .accept_first_mouse(true)
            .build()
            .map_err(|why| why.to_string())?;
        let keys = Arc::new(AtomicBool::new(false));
        let stands = system.over.stand(&window, hears(app, &keys));
        if !stands {
            let _ = window.destroy();
            return Err("the card has no window".to_owned());
        }
        Ok(Self {
            desks: HashMap::new(),
            system,
            app: app.clone(),
            folder,
            front: None,
            stands: false,
            area: None,
            // None yet, or none that can be read: the screen's own corner.
            corner: (std::fs::read(&kept).ok())
                .and_then(|kept| serde_json::from_slice(&kept).ok())
                .unwrap_or_default(),
            kept,
            seen: false,
            size: Size::default(),
            folded: Manner::Quiet,
            aside: false,
            asides: 0,
            keys,
            takes: false,
            turn: 0,
            hears: false,
            called: false,
            hold: Hold::default(),
        })
    }

    /// What is open changed: the page makes its next session ready for it.
    pub(super) fn now(&self, now: &Now) {
        tell(&self.app, "anywhere://now", now.told(&self.folder));
    }

    /// The page is there anew, and holds nothing of what the last one did.
    pub(super) fn fresh(&mut self) {
        self.leave(None, false);
        self.desks.clear();
        self.hears = true;
        if std::mem::take(&mut self.called) {
            self.open(None);
        }
    }

    /// The person's preferences, as Localix Code's page keeps them.
    pub(super) fn looks(&self, looks: String) {
        tell(&self.app, "anywhere://looks", looks);
    }

    /// It is called by its icon, its folded window or from Localix Code: it opens, whatever stands.
    pub(super) fn call(&mut self) {
        self.called = !self.hears;
        if self.hears {
            self.open(None);
        }
    }

    pub(super) fn desk(&self, desk: u64) -> Option<Arc<dyn Desk>> {
        self.desks.get(&desk).map(Arc::clone)
    }

    pub(super) fn is_front(&self, desk: u64) -> bool {
        self.front == Some(desk)
    }

    /// The page asks nothing more of that window.
    pub(super) fn release(&mut self, desk: u64) {
        self.desks.remove(&desk);
    }

    /// The shortcut went down: a window that is not there opens at once.
    pub(super) fn press(&mut self) {
        if !self.hears {
            self.called = true;
            return;
        }
        // In sight without the keys, the person is in the app: they come back to it from there.
        let seen = self.seen && self.keys.load(Ordering::Relaxed);
        let folds = shuts(self.front.is_some(), self.stands, seen);
        let press = self.hold.down(folds);
        if !folds {
            self.open(None);
        }
        let app = self.app.clone();
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(HOLD).await;
            app.state::<Anywhere>().with(|on| {
                if on.hold.lasts(press) {
                    on.speaks(true);
                }
            });
        });
    }

    /// The shortcut was let go.
    pub(super) fn lift(&mut self) {
        match self.hold.up() {
            Let::Nothing => {}
            Let::Folds => self.folds(),
            Let::Said => self.speaks(false),
        }
    }

    /// The page has its microphone listen while the shortcut `is` held.
    fn speaks(&self, is: bool) {
        tell(&self.app, "anywhere://held", json!({ "is": is }));
    }

    fn folds(&mut self) {
        let looked = self.stands;
        // Its page never heard of one that was still being looked at.
        if let Some(desk) = self.front.filter(|_| !looked) {
            self.release(desk);
        }
        // The page says what stays of it.
        tell(&self.app, "anywhere://closed", ());
        if !looked {
            self.leave(self.front, false);
        }
    }

    /// The window that `desk` is of comes in front, and this one opens over it.
    pub(super) fn bring(&mut self, desk: u64) {
        let Some(held) = self.desk(desk) else { return };
        let app = self.app.clone();
        let told = move |came: Result<Value, String>| {
            app.state::<Anywhere>().with(|on| match came {
                Ok(_) => on.open(Some(desk)),
                // It would open over another app, as if it were of that one.
                Err(_) => on.refused("silent"),
            });
        };
        held.ask("front", json!({}), Box::new(told));
    }

    /// Looks where the person is, and opens over it. `from`: they asked back the window of that desk.
    fn open(&mut self, from: Option<u64>) {
        self.leave(self.front, true);
        self.turn += 1;
        let turn = self.turn;
        self.front = Some(turn);
        let Some(desk) = (self.system.desk)() else {
            return self.refused("silent");
        };
        if !desk.allowed().reads {
            return self.refused("reads");
        }
        let desk: Arc<dyn Desk> = desk.into();
        self.desks.insert(turn, Arc::clone(&desk));
        let app = self.app.clone();
        let told = move |look: Result<Value, String>| {
            let state = app.state::<Anywhere>();
            let now = state.open_now();
            state.with(|on| {
                if on.is_front(turn) {
                    on.looked(turn, from, look, &now);
                }
            });
        };
        desk.ask("look", json!({}), Box::new(told));
    }

    fn looked(&mut self, desk: u64, from: Option<u64>, look: Result<Value, String>, now: &Now) {
        let look = match look {
            Ok(look) => look,
            Err(why) if why == "closed" => return self.refused("closed"),
            Err(_) => return self.refused("silent"),
        };
        self.stands_at(place(&look["place"]));
        let opened = Opened {
            desk,
            from,
            look,
            now: now.told(&self.folder),
        };
        tell(&self.app, "anywhere://opened", opened);
    }

    fn refused(&mut self, why: &'static str) {
        // Said, and over: pressed again, it is tried again.
        if let Some(desk) = self.front.take() {
            self.release(desk);
        }
        self.stands_at(None);
        tell(&self.app, "anywhere://refused", json!({ "why": why }));
    }

    /// On the screen of what the person is at, or of the pointer where nobody says where that is.
    fn stands_at(&mut self, place: Option<Rect>) {
        let monitors = self.app.available_monitors().unwrap_or_default();
        let areas: Vec<Rect> = monitors.iter().map(room).collect();
        let pointer = || {
            let at = self.app.cursor_position().ok()?;
            // Where screens differ in scale the pointer is told in that of the first.
            let scale = monitors.first().map_or(1.0, tauri::Monitor::scale_factor);
            Some(Rect {
                x: at.x / scale,
                y: at.y / scale,
                ..Rect::default()
            })
        };
        self.area = area_of(place.or_else(pointer).unwrap_or_default(), &areas);
        (self.stands, self.takes) = (true, true);
    }

    /// Shows the window as large as its page drew it. Nothing, where it was left meanwhile.
    pub(super) fn show(&mut self, size: Size, keys: bool) {
        self.size = size;
        if !self.stands {
            return;
        }
        self.seen = true;
        let manner = if self.aside {
            Manner::Aside
        } else if keys && std::mem::take(&mut self.takes) {
            self.keys.store(true, Ordering::Relaxed);
            Manner::Takes
        } else {
            Manner::Stays
        };
        self.put(size, manner);
    }

    /// Shows the window folded, in the same corner, unless it is open. `quiet`: nothing in it goes on or waits.
    pub(super) fn corner(&mut self, size: Size, quiet: bool) {
        if self.front.is_none() {
            self.folded = if quiet { Manner::Quiet } else { Manner::Corner };
            self.size = size;
            self.put(size, self.folded);
        }
    }

    /// The person dragged the folded window to `at`: it stands and opens there from now on.
    pub(super) fn moved(&mut self, at: Rect) {
        let monitors = self.app.available_monitors().unwrap_or_default();
        let areas: Vec<Rect> = monitors.iter().map(room).collect();
        let Some(area) = area_of(at, &areas) else {
            return;
        };
        (self.area, self.corner) = (Some(area), corner_of(area, at));
        if let Err(why) = self.keep() {
            eprintln!("Localix Wing: its place was not kept: {why}");
        }
        if self.front.is_none() {
            self.put(self.size, self.folded);
        }
    }

    fn keep(&self) -> std::io::Result<()> {
        if let Some(folder) = self.kept.parent() {
            std::fs::create_dir_all(folder)?;
        }
        std::fs::write(&self.kept, serde_json::to_vec(&self.corner)?)
    }

    /// On the screen it stood on last, or on the first where that is there no more.
    fn put(&self, size: Size, manner: Manner) {
        let monitors = self.app.available_monitors().unwrap_or_default();
        let areas: Vec<Rect> = monitors.iter().map(room).collect();
        let Some(area) = (self.area.filter(|area| areas.contains(area))).or(areas.first().copied())
        else {
            return;
        };
        let (over, at) = (self.system.over, corner(area, self.corner, size));
        on_main(&self.app, move || over.show(at, manner));
    }

    /// The app has its keys again and the window stays in sight: something is typed or pressed there. Which time this
    /// is, for [`Self::returns`].
    pub(super) fn aside(&mut self) -> u64 {
        self.asides += 1;
        if !self.stands || self.aside {
            return self.asides;
        }
        // Where the person had gone into the app themselves, the keys stay there after.
        self.takes = self.keys.swap(false, Ordering::Relaxed);
        self.aside = true;
        self.put(self.size, Manner::Aside);
        self.asides
    }

    /// The window has the keys again after that [`Self::aside`], if it is still open and nothing else is done by now.
    pub(super) fn returns(&mut self, time: u64) {
        if self.asides == time && std::mem::take(&mut self.aside) {
            self.show(self.size, true);
        }
    }

    /// The window is out of sight and the place is still known: the text is put in.
    pub(super) fn yields(&mut self) {
        self.shut();
        self.hide();
    }

    /// The window over `desk` is left; nothing, where it is open over another by now. `stays`: it is in sight until its page
    /// has drawn what comes in its place.
    pub(super) fn leave(&mut self, desk: Option<u64>, stays: bool) {
        if self.front.is_some() && self.front != desk {
            return;
        }
        (self.front, self.stands) = (None, false);
        self.shut();
        if !stays {
            self.hide();
        }
    }

    fn shut(&mut self) {
        (self.seen, self.aside) = (false, false);
        self.keys.store(false, Ordering::Relaxed);
    }

    fn hide(&self) {
        let over = self.system.over;
        on_main(&self.app, move || over.hide());
    }

    /// The person did something in the app under the window: its page is told, which asks again what they have chosen.
    pub(super) fn touched(&self) {
        let there = self.stands && !self.aside && !self.keys.load(Ordering::Relaxed);
        if let Some(desk) = self.front.filter(|_| there) {
            tell(&self.app, "anywhere://touched", json!({ "desk": desk }));
        }
    }
}

impl Drop for On {
    fn drop(&mut self) {
        self.desks.clear();
        let (over, app) = (self.system.over, self.app.clone());
        on_main(&self.app, move || {
            over.hide();
            over.gone();
            if let Some(Err(why)) = app.get_webview_window(CARD).map(|card| card.destroy()) {
                eprintln!("Localix Wing: the window did not close: {why}");
            }
        });
    }
}

/// Whether a press of the shortcut shuts the window, or opens one. One that is `open` and was `looked` for but is not `seen`
/// is no window to the person, whatever its page is at: a text was being put in, or the page never drew it. It is opened
/// anew.
fn shuts(open: bool, looked: bool, seen: bool) -> bool {
    open && (seen || !looked)
}

/// The room of a screen, without its menu bar and Dock.
fn room(monitor: &tauri::Monitor) -> Rect {
    let (scale, room) = (monitor.scale_factor(), monitor.work_area());
    let at = room.position.to_logical::<f64>(scale);
    let size = room.size.to_logical::<f64>(scale);
    Rect {
        x: at.x,
        y: at.y,
        width: size.width,
        height: size.height,
    }
}

/// A place as the desk tells it; none, it does not.
fn place(at: &Value) -> Option<Rect> {
    let of = |name: &str| at.get(name).and_then(Value::as_f64);
    Some(Rect {
        x: of("x")?,
        y: of("y")?,
        width: of("width")?,
        height: of("height")?,
    })
}

fn on_main(app: &AppHandle, work: impl FnOnce() + Send + 'static) {
    if let Err(why) = app.run_on_main_thread(|| {
        steady(work);
    }) {
        eprintln!("Localix Wing: the window was not moved: {why}");
    }
}

#[cfg(test)]
mod tests {
    use super::shuts;

    #[test]
    fn the_shortcut_goes_by_what_is_seen() {
        assert!(!shuts(false, false, false));
        // Still being looked for: the person thinks better of it.
        assert!(shuts(true, false, false));
        assert!(shuts(true, true, true));
        // A text did not go in and nobody showed the window after.
        assert!(!shuts(true, true, false));
    }
}
