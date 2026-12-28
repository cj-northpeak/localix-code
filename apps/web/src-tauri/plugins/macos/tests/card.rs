//! The card takes the page out of the app's window, and that window must still have a content view: whoever asks a
//! window for its own (every one is asked as the fingers come down on the trackpad) ends the app where there is none.

#[cfg(target_os = "macos")]
fn main() -> Result<(), &'static str> {
    use localix_macos::card;
    use objc2::rc::Retained;
    use objc2::{MainThreadMarker, MainThreadOnly as _};
    use objc2_app_kit::{NSApplication, NSBackingStoreType, NSWindow, NSWindowStyleMask};
    use objc2_foundation::{NSPoint, NSRect, NSSize};

    let main = MainThreadMarker::new().ok_or("a test without the harness is on the main thread")?;
    let _app = NSApplication::sharedApplication(main);
    let room = NSRect::new(NSPoint::ZERO, NSSize::new(400.0, 300.0));
    // SAFETY: NSWindow's designated initializer; the window is held here to the end and never closed.
    #[allow(unsafe_code)]
    let window = unsafe {
        let window = NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(main),
            room,
            NSWindowStyleMask::Borderless,
            NSBackingStoreType::Buffered,
            false,
        );
        window.setReleasedWhenClosed(false);
        window
    };
    let page = window.contentView().ok_or("a new window has a page")?;

    let stands = card::stand(Retained::as_ptr(&window).addr(), Box::new(|_| {}));
    assert!(stands, "the card stands on the window's page");
    let left = window
        .contentView()
        .ok_or("the window the page was taken from still has a content view")?;
    assert!(left != page, "and it is not the page, which is in the card");
    let holder = left.window().ok_or("the view is in its window")?;
    assert!(holder == window, "so the window is found by its view");

    card::gone();
    assert!(
        window.contentView() == Some(page),
        "the page is back in its window"
    );
    println!("the window behind the card keeps a content view: ok");
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn main() {}
