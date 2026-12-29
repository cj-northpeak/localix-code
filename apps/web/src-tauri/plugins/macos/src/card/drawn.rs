//! When the card's page is drawn, asked of the page itself: out of sight it draws nothing, and its first picture comes some
//! frames after it is shown.

use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;

use block2::RcBlock;
use localix_steady::steady;
use objc2::MainThreadMarker;
use objc2::runtime::AnyObject;
use objc2_app_kit::NSView;
use objc2_foundation::{NSError, NSString};
use objc2_web_kit::{WKContentWorld, WKWebView};

use crate::pages::after;

/// It is not waited for longer: a page that hangs would keep the card from ever coming.
const MOST: Duration = Duration::from_millis(400);

/// Calls `then` once: as the page in `page` is drawn, or [`MOST`] is over. At once where there is no page.
pub(super) fn once(page: &NSView, then: impl FnOnce() + 'static) {
    let web = super::first(page).and_then(|web| web.downcast::<WKWebView>().ok());
    let (Some(main), Some(web)) = (MainThreadMarker::new(), web) else {
        return then();
    };
    let then = Rc::new(Cell::new(Some(then)));
    let late = Rc::clone(&then);
    let calls = move |then: &Cell<Option<_>>| {
        if let Some(then) = then.take() {
            steady(then);
        }
    };
    asks(main, &web, move || calls(&then));
    after(main, MOST, move || calls(&late));
}

/// A page draws no frame until WebKit takes it for seen, so its second one from now comes after the first is on the screen.
const TWO_FRAMES: &str =
    "await new Promise((two) => requestAnimationFrame(() => requestAnimationFrame(two)))";

/// WebKit answers once the page has drawn, in a world of its own that nothing of the page reaches.
fn asks(main: MainThreadMarker, web: &WKWebView, drawn: impl Fn() + 'static) {
    let heard = RcBlock::new(move |_: *mut AnyObject, _: *mut NSError| drawn());
    // SAFETY: a script of ours in a world of the app's own, with no arguments, on the main thread, and a completion that lives
    // as long as WebKit keeps it.
    unsafe {
        web.callAsyncJavaScript_arguments_inFrame_inContentWorld_completionHandler(
            &NSString::from_str(TWO_FRAMES),
            None,
            None,
            &WKContentWorld::defaultClientWorld(main),
            Some(&heard),
        );
    }
}
