//! The small window that stands over other apps (`src/anywhere`): a panel of the system's own that has the keys while
//! the app under it stays in front, on every space and over a full screen. A window cannot be made one after it was
//! begun, so the panel is the app's own and the page is moved into it, glass under it; the window it came from is never
//! shown. The page never changes its size: it is drawn a moment after it is told of one, and a corner drawn by it would come
//! and go. The card is cut out of it here, with its round corners and its line. All of it on the main thread.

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
    NSWindowDelegate, NSWindowStyleMask, NSWorkspace,
    NSWorkspaceDidActivateApplicationNotification,
};
use objc2_foundation::{NSNotification, NSPoint, NSRect, NSSize};

/// Over the menus of other apps, as the system's own search is.
const LEVEL: isize = 101;
/// How round its corners are.
const CORNER: f64 = 12.0;
/// The page's size: no smaller than the card ever is (`spot.css`).
const PAGE: NSSize = NSSize {
    width: 480.0,
    height: 640.0,
};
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

/// Whether the card has the keys of the keyboard.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Keys {
    /// It takes them.
    Taken,
    /// They stay where they are.
    Left,
    /// The app under it has them for a moment, and nothing is heard.
    Lent,
    /// It stands over every app, only to be noticed, and a press on it takes none.
    Never,
}

/// What the person does while the card is seen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Told {
    /// They go to another app.
    Away,
    /// They came to the card: it has the keys.
    Came,
    /// They went from it into the app under it, which has the keys now.
    Went,
    /// They clicked or typed there. Which key it was is not looked at.
    Touched,
}

type Hears = Box<dyn Fn(Told)>;

#[derive(Clone)]
struct Held {
    panel: Retained<Panel>,
    page: Retained<NSView>,
    /// What cuts the card out of the page.
    cut: Retained<NSView>,
    /// What the page lies on.
    ground: Retained<NSView>,
    /// The window the page came from, which has it back before it is closed.
    from: Retained<NSWindow>,
}

thread_local! {
    static CARD: RefCell<Option<Held>> = const { RefCell::new(None) };
    /// The app it stands over, by its process.
    static UNDER: Cell<i32> = const { Cell::new(0) };
    /// What hears that another app has come to the front.
    static FRONT: RefCell<Option<Retained<ProtocolObject<dyn NSObjectProtocol>>>> = const { RefCell::new(None) };
    /// What listens to the keys and clicks in other apps, while the card is seen.
    static HEARS: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
    /// Whether it is fixed to the light or the dark; none, it is as the system is.
    static LOOKS: Cell<Option<bool>> = const { Cell::new(None) };
    /// It is put away by the app, and not left by the person.
    static HIDING: Cell<bool> = const { Cell::new(false) };
    /// How it was shown last.
    static HAS: Cell<Keys> = const { Cell::new(Keys::Left) };
}

define_class!(
    // SAFETY: NSPanel asks nothing of its subclasses that is not done here, and this one has no Drop.
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[name = "LocalixCard"]
    #[ivars = Hears]
    struct Panel;

    unsafe impl NSObjectProtocol for Panel {}

    impl Panel {
        /// A window with no title has the keys only where it says so.
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            HAS.get() != Keys::Never
        }
    }

    unsafe impl NSWindowDelegate for Panel {
        #[unsafe(method(windowDidResignKey:))]
        fn did_resign_key(&self, _note: &NSNotification) {
            if !HIDING.get() {
                steady(|| (self.ivars())(Told::Went));
            }
        }

        #[unsafe(method(windowDidBecomeKey:))]
        fn did_become_key(&self, _note: &NSNotification) {
            steady(|| (self.ivars())(Told::Came));
        }
    }
);

impl Panel {
    fn new(main: MainThreadMarker, hears: Hears) -> Retained<Self> {
        let this: Allocated<Self> = Self::alloc(main);
        let this = this.set_ivars(hears);
        let style = NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel;
        // SAFETY: NSWindow's designated initializer, with values of its own types.
        unsafe {
            msg_send![super(this), initWithContentRect: NSRect::new(NSPoint::ZERO, NSSize::new(4.0 * MARGIN, 4.0 * MARGIN)), styleMask: style,
                backing: NSBackingStoreType::Buffered, defer: true]
        }
    }
}

/// Moves the page of the app's window at `address` into the card; `hears` is told what the person does. False
/// off the main thread, or where no window with a page stands there.
pub fn stand(address: usize, hears: Hears) -> bool {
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
    let panel = Panel::new(main, hears);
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
    let clear = NSView::new(main);
    panel.setContentView(Some(&clear));
    let (ground, shadowed) = ground(main);
    // Glass has a shadow of its own; the window casts that of what has none.
    panel.setHasShadow(!shadowed);
    clear.addSubview(&ground);
    page.setAutoresizingMask(NSAutoresizingMaskOptions::ViewNotSizable);
    page.setFrame(NSRect::new(NSPoint::ZERO, PAGE));
    let cut = NSView::new(main);
    rounded(&cut);
    cut.addSubview(&page);
    clear.addSubview(&cut);
    // The window has given its page away, and whoever asks one with no content view for it ends the app.
    from.setContentView(Some(&NSView::new(main)));
    CARD.with(|card| {
        *card.borrow_mut() = Some(Held {
            panel,
            page,
            cut,
            ground,
            from,
        });
    });
    follow_front();
    true
}

/// The process of the app in front; 0, there is none.
fn in_front() -> i32 {
    (NSWorkspace::sharedWorkspace().frontmostApplication()).map_or(0, |app| app.processIdentifier())
}

/// Hears of each app that comes to the front, until the card is gone.
fn follow_front() {
    let heard = RcBlock::new(|_: NonNull<NSNotification>| {
        steady(|| {
            with(|held| {
                if held.panel.isVisible() && HAS.get() != Keys::Never && in_front() != UNDER.get() {
                    (held.panel.ivars())(Told::Away);
                }
            });
        });
    });
    let center = NSWorkspace::sharedWorkspace().notificationCenter();
    // SAFETY: AppKit's static name; the block is held by what is given back, and told on the main thread, where the
    // system posts it.
    let token = unsafe {
        center.addObserverForName_object_queue_usingBlock(
            Some(NSWorkspaceDidActivateApplicationNotification),
            None,
            None,
            &heard,
        )
    };
    FRONT.set(Some(token));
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

/// The line round the card, in the colour the system has for one between two of its own surfaces.
fn lined(held: &Held) {
    let line = RcBlock::new(|| {
        if let Some(layer) = held.cut.layer() {
            layer.setBorderWidth(1.0);
            layer.setBorderColor(Some(&NSColor::separatorColor().CGColor()));
        }
    });
    let looks = held.panel.effectiveAppearance();
    looks.performAsCurrentDrawingAppearance(&line);
}

/// Shows it at `frame`, or moves it there: the foot of the page is what stays.
pub fn show(frame: Frame, keys: Keys) {
    with(|held| {
        if matches!(keys, Keys::Never | Keys::Lent) && held.panel.isKeyWindow() {
            // Gone and there again within one drawing, it has given the keys to the app in front.
            out(held);
        }
        let last = HAS.replace(keys);
        if keys != Keys::Never && (last == Keys::Never || !held.panel.isVisible()) {
            UNDER.set(in_front());
        }
        let card = NSRect::new(
            NSPoint::new(MARGIN, MARGIN),
            NSSize::new(frame.width, frame.height),
        );
        held.ground.setFrame(card);
        held.cut.setFrame(card);
        held.page.setFrameOrigin(NSPoint::ZERO);
        lined(held);
        held.panel.setFrame_display(placed(frame), true);
        if keys == Keys::Taken {
            held.panel.makeKeyAndOrderFront(None);
            held.panel
                .makeFirstResponder(Some(first(&held.page).as_deref().unwrap_or(&held.page)));
        } else {
            held.panel.orderFrontRegardless();
        }
        listen(matches!(keys, Keys::Taken | Keys::Left));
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

/// Hears, or no more, the person type and click in the app under the card: as each is let go, since what they choose by it
/// is chosen then. All the while the card is in sight, though it has the keys: begun by the press that takes them from it,
/// the end of that very press is never told.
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
            steady(|| with(|held| (held.panel.ivars())(Told::Touched)));
        });
        let mask = NSEventMask::KeyUp | NSEventMask::LeftMouseUp;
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
    listen(false);
    with(out);
}

fn out(held: &Held) {
    HIDING.set(true);
    held.panel.orderOut(None);
    HIDING.set(false);
}

/// Gives the page back to its window, which is about to be closed.
pub fn gone() {
    if let Some(token) = FRONT.take() {
        // SAFETY: it is what the center gave for the block, removed once.
        unsafe {
            let center = NSWorkspace::sharedWorkspace().notificationCenter();
            center.removeObserver(token.as_ref());
        }
    }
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
    // Showing or hiding it tells what hears, which may come back here: nothing is borrowed meanwhile.
    let held = CARD.with(|card| card.borrow().clone());
    if let Some(held) = held {
        work(&held);
    }
}
