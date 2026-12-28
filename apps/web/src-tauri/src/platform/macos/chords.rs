//! The shortcuts that work in any app: New Session from Any App, which is Localix Code's, and the one that opens Localix Wing,
//! which Wing itself has from the system (`wing.rs`), so it works with Localix Code shut too. The page
//! tells each one's chord from the one shortcut table as it starts and whenever the person changes it or takes it off, and
//! the system gives its press to the app alone. Needs no permission of the person's: the system tells the app of these
//! chords and of no other key.

use std::collections::HashMap;
use std::sync::Mutex;

use localix_steady::steady;
use tauri::{AppHandle, Manager as _, Wry};
use tauri_plugin_global_shortcut::{Builder, GlobalShortcutExt as _, Shortcut, ShortcutState};

use super::keeper::held;
use super::wing::Door;
use super::{dock, menu};

/// The chords the system gives the app now, by the ids of the page's table.
#[derive(Default)]
pub(super) struct Taken(Mutex<HashMap<String, Shortcut>>);

/// The plugin that hears them.
pub(super) fn plugin() -> tauri::plugin::TauriPlugin<Wry> {
    Builder::new()
        .with_handler(|app, chord, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            let id = {
                let taken = app.state::<Taken>();
                let taken = held(&taken.0);
                let mut all = taken.iter();
                all.find(|(_, one)| *one == chord).map(|(id, _)| id.clone())
            };
            let Some(id) = id else { return };
            steady(|| {
                if !crate::anywhere::pressed(app, &id) {
                    // The window comes in front on a new chat, as New Session does in the Dock's menu.
                    dock::picked(app, dock::NEW.0);
                }
            });
        })
        .build()
}

/// The table's chord as the system takes it; none for one it cannot read.
fn shortcut(keys: &str) -> Option<Shortcut> {
    menu::accelerator(keys)?.parse().ok()
}

/// The person's chord for the shortcut `id`, or none: Wing's is told to Wing.
#[tauri::command]
pub(crate) fn anywhere(app: AppHandle, id: String, keys: Option<String>) -> Result<(), String> {
    if id == crate::anywhere::KEY {
        app.state::<Door>().keys(keys);
        return Ok(());
    }
    take(&app, id, keys)
}

/// Takes `keys` from the system for the shortcut `id` in place of its chord before; none gives that back.
pub(super) fn take(app: &AppHandle, id: String, keys: Option<String>) -> Result<(), String> {
    let wanted = keys
        .map(|keys| shortcut(&keys).ok_or(format!("{keys} is no key the system takes")))
        .transpose()?;
    let state = app.state::<Taken>();
    let mut taken = held(&state.0);
    // Every window's page tells the same chords: the one already taken stays.
    if taken.get(&id).copied() == wanted {
        return Ok(());
    }
    let system = app.global_shortcut();
    if let Some(last) = taken.remove(&id) {
        system.unregister(last).map_err(|why| why.to_string())?;
    }
    if let Some(wanted) = wanted {
        system.register(wanted).map_err(|why| why.to_string())?;
        taken.insert(id, wanted);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use tauri_plugin_global_shortcut::{Code, Modifiers};

    use super::*;

    #[test]
    fn the_tables_chord_is_the_systems() {
        let held = Modifiers::CONTROL | Modifiers::ALT | Modifiers::SUPER;
        assert_eq!(
            shortcut("ctrl+alt+cmd+n"),
            Some(Shortcut::new(Some(held), Code::KeyN))
        );
    }

    #[test]
    fn every_key_a_person_can_record_is_read() {
        for key in "abcdefghijklmnopqrstuvwxyz0123456789[],./;'-=`\\".chars() {
            assert!(shortcut(&format!("alt+cmd+{key}")).is_some(), "{key}");
        }
        for key in ["enter", "tab", "space", "backspace", "delete", "up", "left"] {
            assert!(shortcut(&format!("alt+cmd+{key}")).is_some(), "{key}");
        }
    }
}
