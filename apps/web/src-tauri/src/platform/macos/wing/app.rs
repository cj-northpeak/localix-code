//! Localix Wing's own program: the window over other apps and nothing else. Its icon in the Dock opens it over the app the
//! person was in, its shortcut works whether Localix Code runs or not, and what is set for it is set in Localix Code
//! (`door.rs`), whose orders it follows. It says what the system lets it do each time that may have changed.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use localix_desk::Leave;
use localix_macos::dock::{self, Row};
use localix_macos::{apps, signals};
use tauri::menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Builder, Context, Emitter as _, Manager as _, RunEvent, Wry};

use super::super::{chords, keeper, machine, over, told, typing};
use super::record::{Record, Said, build_of};
use super::{
    CHAT, ID, ORDERS, Order, PLACE, QUIET, SAID, SETTINGS, VOICES, own_bundle, system_opens,
};
use crate::anywhere::{self, Anywhere, KEY};
use crate::commands;
use crate::platform::Platform;

/// What the system posts as a program is let read other apps, or no more.
const LEAVES: &str = "com.apple.accessibility.api";
/// It is posted a moment before what the system answers has changed.
const SETTLED: Duration = Duration::from_millis(300);

/// The program.
pub(crate) struct Wing;

/// It is being ended by Localix Code or by the system, not by the person.
#[derive(Default)]
struct Ending(AtomicBool);

impl Wing {
    /// Whether this process is it.
    pub(crate) fn is_this() -> bool {
        apps::own_id().as_deref() == Some(ID)
    }
}

impl Platform for Wing {
    fn context(mut built: Context) -> Context {
        let own = built.config_mut();
        own.identifier = ID.to_owned();
        own.product_name = Some("Localix Wing".to_owned());
        // Its one window is made by `crate::anywhere`.
        own.app.windows.clear();
        built
    }

    fn attach(builder: Builder<Wry>) -> Builder<Wry> {
        typing::turn_off();
        builder
            .activate_ignoring_other_apps(false)
            .plugin(told::plugin())
            .plugin(chords::plugin())
            .manage(chords::Taken::default())
            .manage(Anywhere::of(over::SYSTEM))
            .manage(machine::Lines::default())
            .manage(Arc::new(keeper::Keeper::of_this_app()))
            .manage(Ending::default())
            .setup(|app| begin(app.handle()))
            .invoke_handler(commands::answered(tauri::generate_handler![
                machine::machine_open,
                machine::machine_send,
                machine::machine_close,
                machine::machine_home,
                anywhere::anywhere_hears,
                anywhere::anywhere_look,
                anywhere::anywhere_ask,
                anywhere::anywhere_shot,
                anywhere::anywhere_release,
                anywhere::anywhere_bring,
                anywhere::anywhere_open,
                anywhere::anywhere_go,
                anywhere::anywhere_drag,
                anywhere::anywhere_prefer,
                anywhere::anywhere_voices,
                anywhere::anywhere_keep,
                anywhere::anywhere_unkeep,
                anywhere::anywhere_files,
                anywhere::write_allow,
                anywhere::write_leave,
                anywhere::write_size,
                anywhere::write_put,
                anywhere::write_chat,
            ]))
            .on_menu_event(|app, event| picked(app, event.id().as_ref()))
    }

    fn ran(app: &AppHandle, event: &RunEvent) {
        match event {
            // Its icon in the Dock: the system has put Wing itself in front.
            RunEvent::Reopen { .. } => {
                let app = app.clone();
                apps::give_back(Box::new(move || app.state::<Anywhere>().open()));
            }
            RunEvent::Exit => {
                machine::forget(app, anywhere::CARD);
                let left = !app.state::<Ending>().0.load(Ordering::Relaxed);
                notes(app, left);
            }
            _ => {}
        }
    }

    const CAPABILITIES: &'static [&'static str] = &["this-machine"];
}

fn begin(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    apps::follow_front();
    bar(app)?;
    let chosen = app.clone();
    if dock::follow_dock(Box::new(move |id| picked(&chosen, &id))) {
        dock::show(&[vec![Row {
            id: SETTINGS.to_owned(),
            title: "Settings…".to_owned(),
        }]]);
    }
    app.state::<Anywhere>().begin(app)?;
    reads(app);
    let heard = app.clone();
    signals::follow(
        ORDERS,
        Box::new(move |word| {
            if let Some(order) = Order::read(word) {
                follows(&heard, order);
            }
        }),
    );
    let changed = app.clone();
    signals::follow(
        LEAVES,
        Box::new(move |_| {
            let app = changed.clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(SETTLED).await;
                says(&app);
            });
        }),
    );
    let off = app.clone();
    localix_macos::follow_power_off(Box::new(move || ends(&off)));
    let seen = app.clone();
    localix_macos::follow_display(Box::new(move || told::tell_all(&seen)));
    let woken = app.clone();
    localix_macos::follow_wake(Box::new(move || {
        let _ = woken.emit("shell://wake", ());
    }));
    says(app);
    // The person started it themselves.
    if !std::env::args().any(|arg| arg == QUIET) {
        app.state::<Anywhere>().open();
    }
    Ok(())
}

/// Its bar, seen only as it is in front itself; Edit's keys work in the window all the while. Quit has no key: pressed there,
/// ⌘Q is meant for the app under the window.
fn bar(app: &AppHandle) -> tauri::Result<()> {
    let about = AboutMetadata {
        name: Some("Localix Wing".to_owned()),
        version: Some(app.package_info().version.to_string()),
        ..AboutMetadata::default()
    };
    let own = Submenu::with_items(
        app,
        "Localix Wing",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("About Localix Wing"), Some(about))?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, SETTINGS, "Settings…", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, QUIT, "Quit Localix Wing", true, None::<&str>)?,
        ],
    )?;
    let edit = super::super::menu::edit_menu(app, None)?;
    app.set_menu(Menu::with_items(app, &[&own, &edit])?)?;
    Ok(())
}

const QUIT: &str = "quit";

fn picked(app: &AppHandle, id: &str) {
    match id {
        SETTINGS => opens_code(SETTINGS),
        QUIT => app.exit(0),
        _ => {}
    }
}

/// Does what Localix Code asks.
fn follows(app: &AppHandle, order: Order) {
    match order {
        Order::Told => reads(app),
        Order::Open => app.state::<Anywhere>().open(),
        Order::Look => says(app),
        Order::AllowReads => allows(Leave::Reads),
        Order::AllowSees => allows(Leave::Sees),
        Order::Quit => {
            ends(app);
            app.exit(0);
        }
    }
}

/// Whoever ends it now, it is not the person.
fn ends(app: &AppHandle) {
    app.state::<Ending>().0.store(true, Ordering::Relaxed);
}

/// Goes by what Localix Code has told.
fn reads(app: &AppHandle) {
    let (told, looks) = match Record::of(app) {
        Ok(record) => (record.told(), record.looks()),
        Err(why) => return eprintln!("Localix Wing: no folder: {why}"),
    };
    if let Err(why) = chords::take(app, KEY.to_owned(), told.keys) {
        eprintln!("Localix Wing: its shortcut was not taken: {why}");
    }
    let state = app.state::<Anywhere>();
    state.opened(told.now);
    state.looks(looks);
}

fn allows(what: Leave) {
    if let Some(desk) = localix_desk::desk() {
        desk.allow(what);
    }
}

/// Says what the system lets it do, and that it is there.
fn says(app: &AppHandle) {
    notes(app, false);
    signals::post(SAID, "said");
}

/// Writes down how it stands; `left`: the person quit it.
fn notes(app: &AppHandle, left: bool) {
    let allowed = localix_desk::desk().map(|desk| desk.allowed());
    let allowed = allowed.unwrap_or_default();
    let said = Said {
        reads: allowed.reads,
        sees: allowed.sees,
        left,
        build: own_bundle().map_or(0, |own| build_of(&own)),
    };
    let written = Record::of(app).and_then(|to| to.say(&said).map_err(|why| why.to_string()));
    if let Err(why) = written {
        eprintln!("Localix Wing: its record was not written: {why}");
    }
}

/// The Localix Code whose bundle this one stands in.
fn code() -> Option<PathBuf> {
    let own = own_bundle()?;
    let up = Path::new(PLACE).components().count();
    own.ancestors().nth(up).map(Path::to_path_buf)
}

/// Opens `url`, an address of Localix Code's, in that very one, whichever other copies this Mac has.
fn opens_code(url: &str) {
    if let Some(code) = code() {
        system_opens(["-a".as_ref(), code.as_os_str(), url.as_ref()]);
    }
}

/// Shows the languages that can be spoken in Localix Code's Settings.
pub(in super::super) fn voices() {
    opens_code(VOICES);
}

/// Has Localix Code keep what was `chosen` here, now or as it is started next; the preferences with that in them.
pub(in super::super) fn prefer(app: &AppHandle, chosen: &str) -> Result<String, String> {
    let record = Record::of(app)?;
    let kept = record.prefer(chosen);
    kept.map_err(|why| format!("what was chosen was not kept: {why}"))?;
    signals::post(SAID, "said");
    Ok(record.looks().unwrap_or_else(|| chosen.to_owned()))
}

/// Has `text` go on in a chat of Localix Code.
pub(in super::super) fn send(app: &AppHandle, text: String) -> Result<(), String> {
    let sent = Record::of(app)?.send(text);
    sent.map_err(|why| format!("the text was not handed over: {why}"))?;
    opens_code(CHAT);
    Ok(())
}
