//! The card over other apps on the Mac (`crate::anywhere`): a panel of the system's own that has the keys while the app
//! under it stays in front (`localix_macos::card`).

use localix_macos::card::{self, Frame};
use tauri::WebviewWindow;

use crate::anywhere::{Over, Rect, System};

/// What the Mac gives to write in any app.
pub(super) const SYSTEM: System = System {
    desk: localix_desk::desk,
    over: &Panel,
};

struct Panel;

impl Over for Panel {
    fn stand(&self, window: &WebviewWindow, left: Box<dyn Fn() + Send + Sync>) -> bool {
        window
            .ns_window()
            .is_ok_and(|window| card::stand(window.addr(), left))
    }

    fn show(&self, at: Rect, keys: bool) {
        let Rect {
            x,
            y,
            width,
            height,
        } = at;
        let frame = Frame {
            x,
            y,
            width,
            height,
        };
        card::show(frame, keys);
    }

    fn hide(&self) {
        card::hide();
    }

    fn gone(&self) {
        card::gone();
    }
}
