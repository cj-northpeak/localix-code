//! Localix Code, one app on every system: a WebView that shows the Web's page (`apps/web/app`,
//! built into `apps/web/dist-app`). The page is the whole client: it runs the shared chat core
//! and reaches localixd itself; the shell gives it what only an app has, by system
//! (`platform`, one strategy each), tells the page which capabilities it has, and keeps the
//! WebView on it (`stays`).

#[cfg(target_os = "macos")]
mod anywhere;
#[cfg(any(target_os = "macos", target_os = "android"))]
mod commands;
#[cfg(any(target_os = "macos", target_os = "android"))]
mod loopback;
#[cfg(any(target_os = "macos", target_os = "android"))]
mod pages;
mod platform;
mod stays;

use localix_steady::{note_in, steady};
use platform::{Current, Platform, capabilities_script};
use stays::stays_in_app;
use tauri::Manager as _;

/// Starts the app, or, from the bundle of its own that stands in the app's, Localix Wing. On a phone
/// this is the app's entry point.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    if platform::Wing::is_this() {
        return start::<platform::Wing>();
    }
    start::<Current>();
}

/// One program: its window with the page, the opener on every system (a link the person chose
/// goes to their own browser or app), the system's own part, the capabilities' script, and the rule
/// that the window loads the app's own page alone (`stays`).
fn start<P: Platform>() {
    let told = tauri::plugin::Builder::<tauri::Wry>::new("localix-shell")
        .setup(|app, _| {
            // Where the system keeps an app's logs: opened from the Dock, what it prints goes nowhere.
            if let Ok(folder) = app.path().app_log_dir() {
                note_in(folder, app.package_info().version.to_string());
            }
            Ok(())
        })
        .js_init_script(capabilities_script(P::CAPABILITIES))
        .on_navigation(|webview, url| {
            let build = &webview.config().build;
            stays_in_app(url, build.dev_url.as_ref().filter(|_| tauri::is_dev()))
        })
        .build();
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(told);
    match P::attach(app).build(P::context(built())) {
        Ok(app) => app.run(|app, event| {
            steady(|| P::ran(app, &event));
        }),
        // Nothing is shown yet when the app cannot start: the system's log is where it is read.
        Err(error) => eprintln!("Localix Code could not start: {error}"),
    }
}

/// The page and the configuration as the build wrote them, once for both programs.
fn built() -> tauri::Context {
    tauri::generate_context!()
}
