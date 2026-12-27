//! The page's commands, held to the app's rule that a failure in one part ends no other (`localix_steady`).

use localix_steady::steady;
use tauri::Wry;
use tauri::ipc::Invoke;

/// `handler`, which the page is answered by even where a command panics: the page would wait for it for good.
pub(crate) fn answered(
    handler: impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
    move |invoke| {
        let page = invoke.resolver.clone();
        steady(|| handler(invoke)).unwrap_or_else(|| {
            page.reject("Something went wrong in the app. Try again.");
            true
        })
    }
}
