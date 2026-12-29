//! What the window's page asks of the shell.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use localix_desk::{How, Leave, Put};
use serde::Serialize;
use serde_json::{Value, json};
use tauri::{AppHandle, Manager as _, State};
use tokio::sync::oneshot;

use super::Anywhere;
use super::place::Size;

/// The page gave the window back, or it was never looked at.
const GONE: &str = "the window is no longer open";

/// So long a menu that was opened in the app is left open for what is picked there next.
const MENU_MS: u64 = 15_000;

/// The questions of the desk that a page may ask, and whether the app needs its keys for it.
const ASKED: [(&str, bool); 13] = [
    ("again", false),
    ("where", false),
    ("icon", false),
    ("around", false),
    ("outline", false),
    ("commands", false),
    ("picture", false),
    ("chosen", false),
    ("shut", false),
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
/// it is done without taking their keys, their pointer or what they have in front, or not at all. What the system shows over
/// every app (`place` is `system`) needs no app's keys, and shuts as any window takes them.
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
    let keys = keys && args["quiet"] != true && args["place"] != "system";
    let state = app.state::<Anywhere>();
    let held = state.with(|on| {
        let held = on.desk(desk)?;
        let time = if keys { on.aside() } else { 0 };
        Some((held, time))
    });
    let (held, time) = held.flatten().ok_or(GONE)?;
    let (tell, told) = oneshot::channel();
    held.ask(name, args, Box::new(move |came| drop(tell.send(came))));
    drop(held);
    let came = told.await.map_err(|why| why.to_string())?;
    if keys && came.as_ref().is_ok_and(|came| came["menu"] == true) {
        // It would shut as the window takes the keys, before anything in it is picked.
        let until = json!({ "within": MENU_MS });
        let app = app.clone();
        let back = move |_| {
            app.state::<Anywhere>().with(|on| on.returns(time));
        };
        match state.with(|on| on.desk(desk)).flatten() {
            Some(held) => held.ask("shut", until, Box::new(back)),
            None => back(Ok(Value::Null)),
        }
    } else if keys {
        state.with(|on| on.returns(time));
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

/// It opens over the app in front, with the talk of the desk `from`: `asked`, the person pressed the folded window. Else it takes no
/// keys, and nothing comes of it where it is open already or may not look into that app.
#[tauri::command]
pub(crate) fn anywhere_open(state: State<'_, Anywhere>, from: Option<u64>, asked: bool) {
    state.with(|on| on.open(from, asked));
}

/// The window of an app that was opened, for the page.
#[derive(Serialize)]
pub(crate) struct Gone {
    desk: u64,
    look: Value,
}

/// Opens the app of that name, id or file and takes a desk of its own for its window. It comes in front, under this window, or,
/// `quiet`, stays behind what the person has. An error is words for the agent.
#[tauri::command]
pub(crate) async fn anywhere_go(
    shell: AppHandle,
    app: String,
    quiet: bool,
) -> Result<Gone, String> {
    let state = shell.state::<Anywhere>();
    let going = state.with(|on| on.goes(quiet)).flatten();
    let going = going.ok_or("no app can be opened here")?;
    let desk = going.desk;
    let (tell, told) = oneshot::channel();
    let args = json!({ "app": app, "quiet": quiet });
    let answer = Box::new(move |came| drop(tell.send(came)));
    going.held.ask("go", args, answer);
    // Whatever came of it, the window has its place back.
    let came = told.await.unwrap_or_else(|why| Err(why.to_string()));
    state.with(|on| on.went(going, &came));
    came.map(|look| Gone { desk, look })
}

/// The button is down on ground of the page's own, folded or open: the window goes with the pointer until it is let go.
#[tauri::command]
pub(crate) fn anywhere_drag(state: State<'_, Anywhere>) {
    state.system.over.drag();
}

/// The person chose preferences here, a JSON object: Localix Code is to keep them.
#[tauri::command]
pub(crate) fn anywhere_prefer(app: AppHandle, chosen: String) -> Result<(), String> {
    let state = app.state::<Anywhere>();
    state.chose((state.system.prefer)(&app, &chosen)?);
    Ok(())
}

/// The person asks back the window that is worked in.
#[tauri::command]
pub(crate) fn anywhere_bring(state: State<'_, Anywhere>, desk: u64) {
    state.with(|on| on.bring(desk));
}

/// The window as large as its page drew it; `keys`, it has them; `corner`, it is folded, only to
/// be noticed, and `quiet`, there is nothing in it to notice.
#[tauri::command]
pub(crate) fn write_size(
    state: State<'_, Anywhere>,
    width: f64,
    height: f64,
    keys: bool,
    corner: bool,
    quiet: bool,
) {
    let size = Size { width, height };
    state.with(|on| {
        if corner {
            on.corner(size, quiet);
        } else {
            on.show(size, keys);
        }
    });
}

/// Puts `text` in, as `how` says: the window goes out of sight first, so that the app under it has the keys.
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

/// Localix Code comes in front with its Settings at the languages that can be spoken.
#[tauri::command]
pub(crate) fn anywhere_voices(state: State<'_, Anywhere>) {
    (state.system.voices)();
}

/// The text goes on in a chat of Localix Code, which comes in front with it.
#[tauri::command]
pub(crate) fn write_chat(app: AppHandle, text: String) -> Result<(), String> {
    (app.state::<Anywhere>().system.chat)(&app, text)
}
