//! What the window hears of the person, and who is told of it.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Manager as _};

use super::{Anywhere, Heard, tell};

/// So long after the last click or key in the app under the window it is looked at again.
const SETTLED: Duration = Duration::from_millis(150);

/// What the window hears of the person comes to its page, and to `keys`, which says whether it has them.
pub(super) fn hears(app: &AppHandle, keys: &Arc<AtomicBool>) -> Box<dyn Fn(Heard) + Send + Sync> {
    let (app, keys, last) = (app.clone(), Arc::clone(keys), Arc::new(AtomicU64::new(0)));
    Box::new(move |heard| match heard {
        Heard::Away => {
            keys.store(false, Ordering::Relaxed);
            tell(&app, "anywhere://closed", ());
        }
        Heard::Came => keys.store(true, Ordering::Relaxed),
        Heard::Went => keys.store(false, Ordering::Relaxed),
        Heard::Pointed(is) => tell(&app, "anywhere://pointed", json!({ "is": is })),
        Heard::Moved(at) => {
            app.state::<Anywhere>().with(|on| on.moved(at));
        }
        Heard::Touched => {
            let (app, last) = (app.clone(), Arc::clone(&last));
            let this = last.fetch_add(1, Ordering::Relaxed) + 1;
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(SETTLED).await;
                // The last of several is the one it has come to.
                if last.load(Ordering::Relaxed) == this {
                    app.state::<Anywhere>().with(|on| on.touched());
                }
            });
        }
    })
}
