//! The feature while it is on: the card's window, the text it is for, and what the shortcut comes to.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};

use localix_desk::{Desk, Refused, Taken};
use localix_steady::steady;
use localix_write::{Daemon, Event, Now, Work, Write};
use serde::Serialize;
use tauri::{AppHandle, Manager as _, WebviewUrl, WebviewWindowBuilder};

use super::place::{Rect, Stand};
use super::{Anywhere, CARD, Over, System, tell};

pub(super) struct On {
    pub(super) desk: Arc<dyn Desk>,
    pub(super) write: Write,
    app: AppHandle,
    over: &'static dyn Over,
    /// The shortcut the card was opened by; none, there is no card.
    by: Option<String>,
    stand: Option<Stand>,
    /// The card has the keys. Told by the window as it loses them, maybe while this is worked on: so by itself.
    keys: Arc<AtomicBool>,
    /// Another text is another turn: what comes late of the last one is nobody's.
    turn: u64,
    /// The question under way: one that was given up says so later, when another is asked already.
    asked: Arc<AtomicU64>,
}

/// A text taken from the app in front.
#[derive(Clone, Serialize)]
struct Opened {
    text: String,
    app: String,
    mode: &'static str,
}

#[derive(Clone, Serialize)]
struct Not {
    why: Why,
}

/// Why there is no text.
#[derive(Clone, Serialize)]
#[serde(untagged)]
enum Why {
    App(Refused),
    /// The system does not let the app read any.
    #[serde(serialize_with = "reads")]
    Reads,
}

fn reads<S: serde::Serializer>(to: S) -> Result<S::Ok, S::Error> {
    to.serialize_str("reads")
}

impl From<Refused> for Why {
    fn from(why: Refused) -> Self {
        Self::App(why)
    }
}

impl On {
    pub(super) fn begin(app: &AppHandle, system: System, now: Now) -> Result<Self, String> {
        let desk: Arc<dyn Desk> = (system.desk)()
            .ok_or("this system has no way to other apps")?
            .into();
        let folder = app.path().app_cache_dir().map_err(|why| why.to_string())?;
        let folder = folder.join("write");
        std::fs::create_dir_all(&folder).map_err(|why| why.to_string())?;
        let page = WebviewUrl::App("index.html?card=1".into());
        let window = WebviewWindowBuilder::new(app, CARD, page)
            .title("Localix Code")
            .visible(false)
            .focused(false)
            .decorations(false)
            .transparent(true)
            .skip_taskbar(true)
            .accept_first_mouse(true)
            .build()
            .map_err(|why| why.to_string())?;
        let keys = Arc::new(AtomicBool::new(false));
        let (left, has) = (app.clone(), Arc::clone(&keys));
        let stands = system.over.stand(
            &window,
            Box::new(move || {
                has.store(false, Ordering::Relaxed);
                tell(&left, "write://left", ());
            }),
        );
        if !stands {
            let _ = window.destroy();
            return Err("the card has no window".to_owned());
        }
        let write = Write::new(
            tauri::async_runtime::handle().inner().clone(),
            Daemon::default(),
            folder,
        );
        write.now(now);
        Ok(Self {
            desk,
            write,
            asked: Arc::default(),
            app: app.clone(),
            over: system.over,
            by: None,
            stand: None,
            keys,
            turn: 0,
        })
    }

    pub(super) fn turn(&self) -> u64 {
        self.turn
    }

    /// The shortcut `id` was pressed; `mode`, what is wanted of a text.
    pub(super) fn press(&mut self, app: &AppHandle, id: String, mode: Option<&'static str>) {
        if self.by.as_ref() == Some(&id) {
            // The same again: back to a card the person had left, else out of it.
            if self.keys.load(Ordering::Relaxed) || self.stand.is_none() {
                self.leave();
                return tell(app, "write://closed", ());
            }
            return tell(app, "write://back", ());
        }
        self.leave();
        self.by = Some(id);
        let turn = self.turn;
        if !self.desk.allowed().reads {
            return self.refused(Why::Reads);
        }
        let app = app.clone();
        self.desk.read(Box::new(move |read| {
            app.state::<Anywhere>().with(|on| {
                if on.turn == turn {
                    on.taken(read, mode);
                }
            });
        }));
    }

    fn taken(&mut self, read: Result<Taken, Refused>, mode: Option<&'static str>) {
        match read {
            Ok(taken) => {
                self.stand = self.beside(taken.frame.map(|at| Rect {
                    x: at.x,
                    y: at.y,
                    width: at.width,
                    height: at.height,
                }));
                let mode = if taken.text.is_empty() {
                    "reply"
                } else {
                    mode.unwrap_or("correct")
                };
                let Taken { text, app, .. } = taken;
                tell(&self.app, "write://opened", Opened { text, app, mode });
            }
            Err(why) => self.refused(why),
        }
    }

    fn refused(&mut self, why: impl Into<Why>) {
        self.stand = self.beside(None);
        tell(&self.app, "write://refused", Not { why: why.into() });
    }

    /// By the text, or by the pointer where nobody says where that is.
    fn beside(&self, text: Option<Rect>) -> Option<Stand> {
        let monitors = self.app.available_monitors().unwrap_or_default();
        let areas: Vec<Rect> = (monitors.iter())
            .map(|monitor| {
                let (scale, room) = (monitor.scale_factor(), monitor.work_area());
                let at = room.position.to_logical::<f64>(scale);
                let size = room.size.to_logical::<f64>(scale);
                Rect {
                    x: at.x,
                    y: at.y,
                    width: size.width,
                    height: size.height,
                }
            })
            .collect();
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
        Stand::by(text.or_else(pointer).unwrap_or_default(), &areas)
    }

    /// Asks the model; `wish`, for the last answer another way.
    pub(super) fn ask(
        &mut self,
        work: Work,
        text: Option<String>,
        wish: String,
        picture: Option<Vec<u8>>,
    ) {
        let mine = self.asked.fetch_add(1, Ordering::Relaxed) + 1;
        let (app, asked) = (self.app.clone(), Arc::clone(&self.asked));
        // It may be told within the call itself: nothing here is locked for it.
        let heard = move |event: Event| {
            if asked.load(Ordering::Relaxed) == mine {
                tell(&app, "write://heard", event);
            }
        };
        match text {
            Some(text) => self.write.ask(work, text, picture, heard),
            None => self.write.change(work, wish, heard),
        }
    }

    /// The question under way is given up.
    pub(super) fn stop(&mut self) {
        self.asked.fetch_add(1, Ordering::Relaxed);
        self.write.stop();
    }

    /// Shows the card as large as its page drew it. Nothing, where it was left meanwhile.
    pub(super) fn show(&mut self, width: f64, height: f64, keys: bool) {
        let Some(stand) = self.stand else { return };
        let (over, at) = (self.over, stand.at(width, height));
        let takes = keys && !self.keys.swap(keys, Ordering::Relaxed);
        on_main(&self.app, move || over.show(at, takes));
    }

    /// The card is out of sight and the text is still known: it is put in.
    pub(super) fn yields(&mut self) {
        self.keys.store(false, Ordering::Relaxed);
        let over = self.over;
        on_main(&self.app, move || over.hide());
    }

    /// The card is left, and all of its text.
    pub(super) fn leave(&mut self) {
        self.turn += 1;
        self.asked.fetch_add(1, Ordering::Relaxed);
        self.write.leave();
        self.desk.forget();
        (self.by, self.stand) = (None, None);
        self.yields();
    }
}

impl Drop for On {
    fn drop(&mut self) {
        self.write.leave();
        self.desk.forget();
        let (over, app) = (self.over, self.app.clone());
        on_main(&self.app, move || {
            over.hide();
            over.gone();
            if let Some(Err(why)) = app.get_webview_window(CARD).map(|card| card.destroy()) {
                eprintln!("Localix Code: the card's window did not close: {why}");
            }
        });
    }
}

fn on_main(app: &AppHandle, work: impl FnOnce() + Send + 'static) {
    if let Err(why) = app.run_on_main_thread(|| {
        steady(work);
    }) {
        eprintln!("Localix Code: the card was not moved: {why}");
    }
}
