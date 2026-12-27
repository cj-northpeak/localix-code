//! The small window that stands over other apps (`src/anywhere`): a panel of the system's own that has the keys while
//! the app under it stays in front, on every space and over a full screen. A window cannot be made one after it was
//! begun, so the panel is the app's own and the page is moved into it, glass under it; the window it came from is never
//! shown. All of it on the main thread.

use std::cell::{Cell, RefCell};
use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyClass, AnyObject, NSObjectProtocol, ProtocolObject};
use objc2::{DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send};
use objc2_app_kit::{
    NSAppearance, NSAppearanceCustomization as _, NSAppearanceNameAqua, NSAppearanceNameDarkAqua,
    NSApplication, NSAutoresizingMaskOptions, NSBackingStoreType, NSColor, NSEvent, NSEventMask,
    NSPanel, NSScreen, NSView, NSVisualEffectBlendingMode, NSVisualEffectMaterial,
    NSVisualEffectState, NSVisualEffectView, NSWindow, NSWindowCollectionBehavior,
    NSWindowDelegate, NSWindowStyleMask,
};
use objc2_foundation::{NSNotification, NSPoint, NSRect, NSSize};

/// Over the menus of other apps, as the system's own search is.
const LEVEL: isize = 101;
/// How round its corners are.
/// The page draws its own as round (`write.css`).
const CORNER: f64 = 12.0;
/// The window is larger than the card by this on each side, and clear there: the system draws a line round the square of a
/// window that has the keys, and the shadow needs the room.
const MARGIN: f64 = 36.0;

/// Where it stands: from the top left of the first screen, in points.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    /// From the left.
    pub x: f64,
    /// From the top.
    pub y: f64,
    /// How wide it is.
    pub width: f64,
    /// How tall.
    pub height: f64,
}

type Left = Box<dyn Fn()>;

#[derive(Clone)]
struct Held {
    panel: Retained<Panel>,
    page: Retained<NSView>,
    /// The window the page came from, which has it back before it is closed.
    from: Retained<NSWindow>,
}

thread_local! {
    static CARD: RefCell<Option<Held>> = const { RefCell::new(None) };
    /// What listens to the keys of other apps, while the card is seen and has none itself.
    static HEARS: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
    /// Whether it is fixed to the light or the dark; none, it is as the system is.
    static LOOKS: Cell<Option<bool>> = const { Cell::new(None) };
    /// It is put away by the app, and not left by the person.
    static HIDING: Cell<bool> = const { Cell::new(false) };
}

define_class!(
    // SAFETY: NSPanel asks nothing of its subclasses that is not done here, and this one has no Drop.
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[name = "LocalixCard"]
    #[ivars = Left]
    struct Panel;

    unsafe impl NSObjectProtocol for Panel {}

    impl Panel {
        /// A window with no title has the keys only where it says so.
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            true
        }
    }

    unsafe impl NSWindowDelegate for Panel {
        #[unsafe(method(windowDidResignKey:))]
        fn did_resign_key(&self, _note: &NSNotification) {
            if !HIDING.get() {
                steady(|| (self.ivars())());
            }
        }
    }
);

impl Panel {
    fn new(main: MainThreadMarker, left: Left) -> Retained<Self> {
        let this: Allocated<Self> = Self::alloc(main);
        let this = this.set_ivars(left);
        let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
        // SAFETY: NSWindow's designated initializer, with values of its own types.
        unsafe {
            msg_send![super(this), initWithContentRect: NSRect::new(NSPoint::ZERO, NSSize::new(4.0 * MARGIN, 4.0 * MARGIN)), styleMask: style,
                backing: NSBackingStoreType::Buffered, defer: true]
        }
    }
}

/// Moves the page of the app's window at `address` into the card; `left` is called as the person goes on elsewhere. False
/// off the main thread, or where no window with a page stands there.
pub fn stand(address: usize, left: Left) -> bool {
    let Some(main) = MainThreadMarker::new() else {
        return false;
    };
    // One of the app's own, looked up: an address of something else is none of them.
    let windows = NSApplication::sharedApplication(main).windows();
    let from = (0..windows.count())
        .map(|at| windows.objectAtIndex(at))
        .find(|one| Retained::as_ptr(one).addr() == address);
    let Some((from, page)) = from.and_then(|from| Some((from.clone(), from.contentView()?))) else {
        return false;
    };
    let panel = Panel::new(main, left);
    panel.setDelegate(Some(ProtocolObject::from_ref(&*panel)));
    panel.setLevel(LEVEL);
    panel.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Transient,
    );
    panel.setOpaque(false);
    panel.setBackgroundColor(Some(&NSColor::clearColor()));
    panel.setHidesOnDeactivate(false);
    // SAFETY: it is held here until the app ends.
    unsafe { panel.setReleasedWhenClosed(false) };
    look(&panel);
    let whole =
        NSAutoresizingMaskOptions::ViewWidthSizable | NSAutoresizingMaskOptions::ViewHeightSizable;
    let clear = NSView::new(main);
    panel.setContentView(Some(&clear));
    let (ground, shadowed) = ground(main);
    // Glass has a shadow of its own; the window casts that of what has none.
    panel.setHasShadow(!shadowed);
    ground.setFrame(clear.bounds().inset(MARGIN));
    ground.setAutoresizingMask(whole);
    clear.addSubview(&ground);
    page.setFrame(ground.bounds());
    page.setAutoresizingMask(whole);
    rounded(&page);
    ground.addSubview(&page);
    // The window has given its page away, and whoever asks one with no content view for it ends the app.
    from.setContentView(Some(&NSView::new(main)));
    CARD.with(|card| *card.borrow_mut() = Some(Held { panel, page, from }));
    true
}

/// What the page lies on: the system's glass where there is any, else its material; and whether it has its own shadow.
fn ground(main: MainThreadMarker) -> (Retained<NSView>, bool) {
    if let Some(glass) = AnyClass::get(c"NSGlassEffectView") {
        // SAFETY: a view's own `alloc` and `init`; the class is a subclass of NSView, and `cornerRadius` is its own.
        unsafe {
            let made: Allocated<AnyObject> = msg_send![glass, alloc];
            let made: Retained<AnyObject> = msg_send![made, init];
            let _: () = msg_send![&*made, setCornerRadius: CORNER];
            return (Retained::cast_unchecked(made), true);
        }
    }
    let material = NSVisualEffectView::new(main);
    material.setMaterial(NSVisualEffectMaterial::Popover);
    material.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
    material.setState(NSVisualEffectState::Active);
    rounded(&material);
    (Retained::into_super(material), false)
}

/// Nothing of the view is past its round corners.
fn rounded(view: &NSView) {
    view.setWantsLayer(true);
    if let Some(layer) = view.layer() {
        layer.setCornerRadius(CORNER);
        layer.setMasksToBounds(true);
    }
}

/// Shows it at `frame`, or moves it there; with `keys` it has the keys from then on.
pub fn show(frame: Frame, keys: bool) {
    with(|held| {
        held.panel.setFrame_display(placed(frame), true);
        if keys {
            held.panel.makeKeyAndOrderFront(None);
            held.panel
                .makeFirstResponder(Some(first(&held.page).as_deref().unwrap_or(&held.page)));
        } else {
            held.panel.orderFrontRegardless();
        }
        listen(!held.panel.isKeyWindow());
    });
}

trait Inset {
    /// Smaller by `by` on each side.
    fn inset(self, by: f64) -> Self;
}

impl Inset for NSRect {
    fn inset(self, by: f64) -> Self {
        let NSRect { origin, size } = self;
        Self::new(
            NSPoint::new(origin.x + by, origin.y + by),
            NSSize::new(size.width - 2.0 * by, size.height - 2.0 * by),
        )
    }
}

/// Hears, or no more, whether the person types on or clicks in the app under a card that has not the keys. Which key it was
/// is not looked at.
fn listen(on: bool) {
    if on == HEARS.with(|hears| hears.borrow().is_some()) {
        return;
    }
    if let Some(last) = HEARS.take() {
        // SAFETY: it is what the system gave for a monitor, removed once.
        unsafe { NSEvent::removeMonitor(&last) };
    }
    if on {
        let heard = RcBlock::new(|_: NonNull<NSEvent>| {
            steady(|| with(|held| (held.panel.ivars())()));
        });
        let mask = NSEventMask::KeyDown | NSEventMask::LeftMouseDown;
        HEARS.set(NSEvent::addGlobalMonitorForEventsMatchingMask_handler(
            mask, &heard,
        ));
    }
}

/// The app's windows look so now, and the card as they do, now or once there is one.
pub fn appear(light: Option<bool>) {
    LOOKS.set(light);
    with(|held| look(&held.panel));
}

fn look(panel: &Panel) {
    let named = LOOKS.get().and_then(|light| {
        // SAFETY: AppKit's static names, valid for the process's lifetime.
        let name = unsafe {
            if light {
                NSAppearanceNameAqua
            } else {
                NSAppearanceNameDarkAqua
            }
        };
        NSAppearance::appearanceNamed(name)
    });
    panel.setAppearance(named.as_deref());
}

/// Out of sight; the keys go back to the app in front.
pub fn hide() {
    HIDING.set(true);
    listen(false);
    with(|held| held.panel.orderOut(None));
    HIDING.set(false);
}

/// Gives the page back to its window, which is about to be closed.
pub fn gone() {
    if let Some(held) = CARD.take() {
        held.from.setContentView(Some(&held.page));
        held.panel.setDelegate(None);
        held.panel.close();
    }
}

/// The web view in the page's container: it takes the keys, not what is around it.
fn first(page: &NSView) -> Option<Retained<NSView>> {
    let web = AnyClass::get(c"WKWebView")?;
    if page.isKindOfClass(web) {
        return Some(page.into());
    }
    let all = page.subviews();
    (0..all.count()).find_map(|at| first(&all.objectAtIndex(at)))
}

/// The system counts from the bottom of the first screen.
fn placed(frame: Frame) -> NSRect {
    let top = MainThreadMarker::new()
        .and_then(|main| NSScreen::screens(main).firstObject())
        .map_or(0.0, |screen| screen.frame().size.height);
    NSRect::new(
        NSPoint::new(frame.x, top - frame.y - frame.height),
        NSSize::new(frame.width, frame.height),
    )
    .inset(-MARGIN)
}

fn with(work: impl FnOnce(&Held)) {
    // Showing or hiding it calls `left`, which may come back here: nothing is borrowed meanwhile.
    let held = CARD.with(|card| card.borrow().clone());
    if let Some(held) = held {
        work(&held);
    }
}
