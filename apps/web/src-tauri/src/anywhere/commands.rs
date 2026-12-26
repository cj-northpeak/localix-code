//! What the pages ask of it: the card's own, and what the main page tells.

use localix_desk::{Allowed, How, Leave, Put};
use localix_write::{Now, Work};
use serde::Serialize;
use tauri::{AppHandle, Emitter as _, Manager as _, State};
use tokio::sync::oneshot;

use super::Anywhere;
use super::on::On;
use crate::platform::{Current, Platform as _};

/// The person's switch, told as a page starts too; `asked`, they pressed it just now, so the system asks them whether the
/// app may read what they type.
#[tauri::command]
pub(crate) fn write_on(app: AppHandle, on: bool, asked: bool) -> Result<(), String> {
    let state = app.state::<Anywhere>();
    state.turn(&app, on)?;
    if on && asked {
        state.with(|on| {
            if !on.desk.allowed().reads {
                on.desk.allow(Leave::Reads);
            }
        });
    }
    Ok(())
}

/// Whether this system has it, and what it may do there; none, it has not.
#[tauri::command]
pub(crate) fn write_there(state: State<'_, Anywhere>) -> Option<Allowed> {
    Some((state.system.desk)()?.allowed())
}

#[tauri::command]
pub(crate) fn write_allow(state: State<'_, Anywhere>, what: Leave) {
    if let Some(desk) = (state.system.desk)() {
        desk.allow(what);
    }
}

/// What is open in the window that tells it, which is the one in front, or was last.
#[tauri::command]
pub(crate) fn write_now(state: State<'_, Anywhere>, now: Now) {
    state.opened(now);
}

/// The card asks. `picture`, the window the text is of goes too: refused with `sees` where the system does not let the app
/// see it, and asks the person then, or with `unseen` where there is none to see.
#[tauri::command]
pub(crate) async fn write_ask(
    app: AppHandle,
    work: Work,
    text: String,
    picture: bool,
) -> Result<(), String> {
    let state = app.state::<Anywhere>();
    let Some((desk, turn)) = state.with(|on| (on.desk.clone(), on.turn())) else {
        return Ok(());
    };
    let mut seen = None;
    if picture {
        if !desk.allowed().sees {
            desk.allow(Leave::Sees);
            return Err("sees".to_owned());
        }
        let (tell, told) = oneshot::channel();
        desk.shot(Box::new(move |shot| drop(tell.send(shot))));
        seen = told.await.ok().flatten();
        if seen.is_none() {
            return Err("unseen".to_owned());
        }
    }
    drop(desk);
    // It may be turned off by now, or the card be another text's.
    state.with(|on| {
        if on.turn() == turn {
            on.ask(work, Some(text), String::new(), seen);
        }
    });
    Ok(())
}

/// The last answer to `work` another way.
#[tauri::command]
pub(crate) fn write_change(state: State<'_, Anywhere>, work: Work, wish: String) {
    state.with(|on| on.ask(work, None, wish, None));
}

#[tauri::command]
pub(crate) fn write_stop(state: State<'_, Anywhere>) {
    state.with(On::stop);
}

#[tauri::command]
pub(crate) fn write_leave(state: State<'_, Anywhere>) {
    state.with(On::leave);
}

/// The card as large as its page drew it; `keys`, it takes them.
#[tauri::command]
pub(crate) fn write_size(state: State<'_, Anywhere>, width: f64, height: f64, keys: bool) {
    state.with(|on| on.show(width, height, keys));
}

/// Puts `text` in: the card goes out of sight first, so that the app under it has the keys.
#[tauri::command]
pub(crate) async fn write_put(app: AppHandle, text: String, how: How) -> Result<Put, String> {
    let desk = app.state::<Anywhere>().with(|on| {
        on.yields();
        on.desk.clone()
    });
    let desk = desk.ok_or("it is off")?;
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

/// The text goes on in a chat: a window of the person's comes in front, and its page is told.
#[tauri::command]
pub(crate) fn write_chat(app: AppHandle, text: String) -> Result<(), String> {
    #[derive(Clone, Serialize)]
    struct Chat {
        text: String,
    }
    let label = Current::in_front(&app).ok_or("Localix Code has no window")?;
    app.emit_to(label, "write://chat", Chat { text })
        .map_err(|why| why.to_string())
}
