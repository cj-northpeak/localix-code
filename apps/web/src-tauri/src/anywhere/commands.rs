//! What the window's page asks of the shell.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use localix_desk::{How, Leave, Put};
use serde_json::Value;
use tauri::{AppHandle, Manager as _, State};
use tokio::sync::oneshot;

use super::Anywhere;
use super::on::On;
use super::place::Size;

/// The page gave the window back, or it was never looked at.
const GONE: &str = "the window is no longer open";

/// The questions of the desk that a page may ask, and whether the app needs its keys for it.
const ASKED: [(&str, bool); 9] = [
    ("again", false),
    ("icon", false),
    ("around", false),
    ("outline", false),
    ("commands", false),
    ("scroll", false),
    ("act", true),
    ("keys", true),
    ("press-command", true),
];

/// Has the system ask the person for what the window needs.
#[tauri::command]
pub(crate) fn write_allow(state: State<'_, Anywhere>, what: Leave) {
    if let Some(desk) = (state.system.desk)() {
        desk.allow(what);
    }
}

/// The window's page is there and hears: it begins with nothing, and what was open before it did is told again.
#[tauri::command]
pub(crate) fn anywhere_hears(state: State<'_, Anywhere>) {
    let now = state.open_now();
    state.with(|on| {
        on.now(&now);
        on.fresh();
    });
    state.looks_on();
}

/// Whether the window is light, and whether that `follows` the system: the glass under the page is the shell's.
#[tauri::command]
pub(crate) fn anywhere_look(state: State<'_, Anywhere>, light: bool, follows: bool) {
    state.system.over.look((!follows).then_some(light));
}

/// A question about the window that `desk` is of, or something done in it. With `quiet` in `args` the person is not at it:
/// it is done without taking their keys, their pointer or what they have in front, or not at all.
#[tauri::command]
pub(crate) async fn anywhere_ask(
    app: AppHandle,
    desk: u64,
    what: String,
    args: Value,
) -> Result<Value, String> {
    let (name, keys) = ASKED
        .into_iter()
        .find(|(name, _)| *name == what)
        .ok_or_else(|| format!("no question is called {what}"))?;
    let keys = keys && args["quiet"] != true;
    let state = app.state::<Anywhere>();
    let held = state.with(|on| {
        let held = on.desk(desk)?;
        if keys {
            on.aside();
        }
        Some(held)
    });
    let held = held.flatten().ok_or(GONE)?;
    let (tell, told) = oneshot::channel();
    held.ask(name, args, Box::new(move |came| drop(tell.send(came))));
    drop(held);
    let came = told.await.map_err(|why| why.to_string())?;
    if keys {
        state.with(On::returns);
    }
    came
}

/// The window of the app as it looks, a JPEG in base64: refused with `sees` where the system does not let the app see it,
/// and asks the person then, or with `unseen` where there is none to see.
#[tauri::command]
pub(crate) async fn anywhere_shot(app: AppHandle, desk: u64) -> Result<String, String> {
    let state = app.state::<Anywhere>();
    let desk = state.with(|on| on.desk(desk)).flatten().ok_or("unseen")?;
    if !desk.allowed().sees {
        desk.allow(Leave::Sees);
        return Err("sees".to_owned());
    }
    let (tell, told) = oneshot::channel();
    desk.shot(Box::new(move |shot| drop(tell.send(shot))));
    drop(desk);
    let seen = told.await.ok().flatten().ok_or("unseen")?;
    Ok(STANDARD.encode(seen))
}

/// The window over `desk` is left; none, there is nothing more to see of it. `stays`: the page draws its stack in that
/// place at once.
#[tauri::command]
pub(crate) fn write_leave(state: State<'_, Anywhere>, desk: Option<u64>, stays: bool) {
    state.with(|on| on.leave(desk, stays));
}

/// Nothing more is asked of that window.
#[tauri::command]
pub(crate) fn anywhere_release(state: State<'_, Anywhere>, desk: u64) {
    state.with(|on| on.release(desk));
}

/// The person asks back the window that is worked in.
#[tauri::command]
pub(crate) fn anywhere_bring(state: State<'_, Anywhere>, desk: u64) {
    state.with(|on| on.bring(desk));
}

/// The window as large as its page drew it; `keys`, it has them; `corner`, it is the stack alone, only
/// to be noticed.
#[tauri::command]
pub(crate) fn write_size(
    state: State<'_, Anywhere>,
    width: f64,
    height: f64,
    keys: bool,
    corner: bool,
) {
    let size = Size { width, height };
    state.with(|on| {
        if corner {
            on.corner(size);
        } else {
            on.show(size, keys);
        }
    });
}

/// Puts `text` in: the window goes out of sight first, so that the app under it has the keys.
#[tauri::command]
pub(crate) async fn write_put(
    app: AppHandle,
    desk: u64,
    text: String,
    how: How,
) -> Result<Put, String> {
    let desk = app.state::<Anywhere>().with(|on| {
        on.yields();
        on.desk(desk)
    });
    let desk = desk.flatten().ok_or(GONE)?;
    let (tell, told) = oneshot::channel();
    desk.put(
        &text,
        how,
        Box::new(move |put| {
            // Nobody waits any more where the page is gone.
            let _ = tell.send(put);
        }),
    );
    told.await.map_err(|why| why.to_string())
}

/// The text goes on in a chat of Localix Code, which comes in front with it.
#[tauri::command]
pub(crate) fn write_chat(app: AppHandle, text: String) -> Result<(), String> {
    (app.state::<Anywhere>().system.chat)(&app, text)
}
