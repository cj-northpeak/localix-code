//! Localix Wing as Localix Code's own windows have it (TERM-203): the small window over other apps (`crate::anywhere`) is one more
//! window of this app, made and closed by the person's switch. Here is what the chat's windows ask of it, who is told that the
//! chat comes home, which app is in front, and what the system lets the app do, said again as that changes. The way between
//! Localix Code's own window and the other apps is `front`. The one of an earlier release, which was a program of its own, is
//! ended (`old`).

pub(super) mod front;
mod old;

use std::sync::Mutex;
use std::time::Duration;

use localix_desk::{Allowed, Leave};
use localix_macos::{apps, signals};
use tauri::{AppHandle, Emitter as _, Manager as _, State, WebviewWindow, Window, WindowEvent};

use super::keeper::held;
use super::{presence, windows};
use crate::anywhere::{Anywhere, CARD, Home, Now, Rect, on_screen};

/// What every page hears as the system lets the app do more, or less.
const THERE: &str = "wing://there";
/// What one window hears: it is to show this chat and say where that stands.
const HOME: &str = "wing://home";
/// What the window in front hears as the shortcut is pressed there: its chat goes on over the app the person was in.
const FOLDS: &str = "wing://folds";
/// Localix Code's Settings at the languages that can be spoken, as its own links open a place there.
const VOICES: &str = "ai.localix.code://settings/voice";
/// How the pages hear of a link of the app's own (`tauri-returns.ts`).
const LINK: &str = "deep-link://new-url";
/// What the system posts as a program is let read other apps, or no more.
const LEAVES: &str = "com.apple.accessibility.api";
/// It is posted a moment before what the system answers has changed.
const SETTLED: Duration = Duration::from_millis(300);

/// What was told of it last.
#[derive(Default)]
pub(super) struct Wing {
    allowed: Mutex<Option<Allowed>>,
    /// The window that had the focus last.
    last: Mutex<Option<String>>,
}

/// From the app's start, whether the person has the window on or not: the app they were in is known then as it is turned on.
pub(super) fn begin(app: &AppHandle) {
    old::ends(app);
    *held(&app.state::<Wing>().allowed) = allowed();
    front::begin(app);
    let heard = app.clone();
    apps::follow_front(Box::new(move |own| {
        heard.state::<Anywhere>().fronts(own);
        front::minds(&heard);
    }));
    let changed = app.clone();
    signals::follow(
        LEAVES,
        Box::new(move |_| {
            let app = changed.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(SETTLED).await;
                looks(&app);
            });
        }),
    );
}

/// Which window was in front last, and that the small one is closed.
pub(super) fn of_window(window: &Window, event: &WindowEvent) {
    let (app, label) = (window.app_handle(), window.label());
    match event {
        WindowEvent::Focused(true) if label != CARD => {
            *held(&app.state::<Wing>().last) = Some(label.to_owned());
        }
        WindowEvent::Destroyed if label == CARD => {
            let app = app.clone();
            // Its name is free only once this is over.
            tauri::async_runtime::spawn(async move {
                let shell = app.clone();
                if let Err(why) = app.run_on_main_thread(move || {
                    localix_steady::steady(|| shell.state::<Anywhere>().closed(&shell));
                }) {
                    eprintln!("Localix Wing: the app is ending: {why}");
                }
            });
        }
        _ => {}
    }
}

/// What the system lets the app do; none, there is no way to other apps on it.
fn allowed() -> Option<Allowed> {
    Some(localix_desk::desk()?.allowed())
}

/// Tells every page what the system lets the app do, where that is another thing than was told.
fn looks(app: &AppHandle) {
    let now = allowed();
    if std::mem::replace(&mut *held(&app.state::<Wing>().allowed), now) == now {
        return;
    }
    if let Err(why) = app.emit(THERE, now) {
        eprintln!("Localix Wing: the pages were not told of it: {why}");
    }
}

/// Localix Code's window in front, else the one that was last, else its first.
fn window(app: &AppHandle) -> Option<WebviewWindow> {
    let last = held(&app.state::<Wing>().last).clone();
    windows::in_front(app)
        .or_else(|| app.get_webview_window(&last?))
        .or_else(|| windows::first(app))
}

/// Has that window show the chat; `front`, it comes in front first, and the windows put away come back.
pub(super) fn home(app: &AppHandle, home: Home, front: bool) {
    let Some(window) = window(app) else { return };
    if front {
        front::comes(app, &window);
    }
    if let Err(why) = app.emit_to(window.label(), HOME, home) {
        eprintln!("Localix Wing: the page was not told of its chat: {why}");
    }
}

/// Has the window in front turn its chat into the small one.
pub(super) fn folds(app: &AppHandle) {
    let told = window(app).map(|window| app.emit_to(window.label(), FOLDS, ()));
    if let Some(Err(why)) = told {
        eprintln!("Localix Wing: the page was not told of the shortcut: {why}");
    }
}

/// Shows the languages that can be spoken in Localix Code's Settings.
pub(super) fn voices(app: &AppHandle) {
    match tauri::Url::parse(VOICES) {
        Ok(url) => presence::opened(app, &[url]),
        Err(why) => eprintln!("Localix Wing: {VOICES} is no address: {why}"),
    }
    if let Err(why) = app.emit(LINK, [VOICES]) {
        eprintln!("Localix Wing: the page was not told of the place: {why}");
    }
}

/// `at` in the page of `window`, on the screens; none, that window is out of sight, or it is no place.
fn place(window: &WebviewWindow, at: Rect) -> Option<Rect> {
    if !window.is_visible().ok()? || window.is_minimized().ok()? {
        return None;
    }
    // The page fills its window, under the system's buttons too, and a pixel of it is a point.
    let corner = window.inner_position().ok()?;
    let corner = corner.to_logical::<f64>(window.scale_factor().ok()?);
    on_screen((corner.x, corner.y), at)
}

/// What the system lets the app do; none, there is no Localix Wing on it.
#[tauri::command]
pub(crate) fn wing_there() -> Option<Allowed> {
    allowed()
}

/// The person's switch, told as each page starts too.
#[tauri::command]
pub(crate) fn wing_on(app: AppHandle, on: bool) -> Result<(), String> {
    app.state::<Anywhere>().turn(&app, on)
}

/// The chat stands there in the page that says so: the small window's next showing begins there.
#[tauri::command]
pub(crate) fn wing_from(window: WebviewWindow, state: State<'_, Anywhere>, at: Rect) {
    state.from(place(&window, at));
}

/// Opens it over the app the person was in before Localix Code, which has the front again; the windows here stay where they are.
#[tauri::command]
pub(crate) fn wing_open(app: AppHandle) {
    if app.state::<Anywhere>().is_on() {
        apps::give_back(Box::new(move || app.state::<Anywhere>().open()));
    }
}

/// It goes to that place in the page, where its chat stands, and is gone; none, it fades where it is.
#[tauri::command]
pub(crate) fn wing_lands(window: WebviewWindow, state: State<'_, Anywhere>, at: Option<Rect>) {
    state.lands(at.and_then(|at| place(&window, at)));
}

/// Has the system ask the person for what Localix Wing needs: `reads` other apps, or `sees` the screen.
#[tauri::command]
pub(crate) fn wing_allow(what: Leave) {
    if let Some(desk) = localix_desk::desk() {
        desk.allow(what);
    }
}

/// Looks again what the system lets the app do: the person may have been in its settings.
#[tauri::command]
pub(crate) fn wing_look(app: AppHandle) {
    looks(&app);
}

/// What is open in the window that tells it, which is the one in front, or was last.
#[tauri::command]
pub(crate) fn wing_now(state: State<'_, Anywhere>, now: Now) {
    state.opened(now);
}
