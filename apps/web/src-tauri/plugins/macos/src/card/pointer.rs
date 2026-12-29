//! The pointer on the card. The system tells a page of its own pointer only in a window that has the keys, and the folded
//! card never has them: so what is under the page says when the pointer comes and goes. The folded card is dragged
//! where the person wants it, by any part of it: a press that does not move is the page's.

use std::cell::{Cell, RefCell};
use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2::rc::{Allocated, Retained};
use objc2::runtime::{AnyObject, NSObjectProtocol};
use objc2::{
    AnyThread as _, DefinedClass as _, MainThreadMarker, MainThreadOnly, define_class, msg_send,
};
use objc2_app_kit::{
    NSEvent, NSEventMask, NSEventModifierFlags, NSEventType, NSPanel, NSTrackingArea,
    NSTrackingAreaOptions, NSView,
};
use objc2_foundation::{NSPoint, NSRect, NSSize};

use super::{HAS, Held, Told, standing, with};

/// So far the pointer goes with its button down before it drags: a hand that presses shakes.
const SHAKES: f64 = 4.0;

/// A press on the folded card.
#[derive(Clone, Copy)]
struct Press {
    /// Where the pointer was, and the panel's lower right corner, on the screen: the page may draw the card wider on its way.
    at: NSPoint,
    corner: NSPoint,
    drags: bool,
}

thread_local! {
    static PRESS: Cell<Option<Press>> = const { Cell::new(None) };
    static WATCH: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
    /// What was said last of the pointer.
    static OVER: Cell<bool> = const { Cell::new(false) };
}

define_class!(
    // SAFETY: NSView asks nothing of its subclasses that is not done here, and this one has no Drop.
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[name = "LocalixCardSight"]
    struct Sight;

    unsafe impl NSObjectProtocol for Sight {}

    impl Sight {
        #[unsafe(method(mouseEntered:))]
        fn entered(&self, _event: &NSEvent) {
            steady(|| over(true));
        }

        #[unsafe(method(mouseExited:))]
        fn exited(&self, _event: &NSEvent) {
            steady(|| over(false));
        }
    }
);

/// A view that says when the pointer is on it, whichever window has the keys.
pub(super) fn sight(main: MainThreadMarker) -> Retained<NSView> {
    let view: Allocated<Sight> = Sight::alloc(main);
    let view = view.set_ivars(());
    // SAFETY: NSView's own `init`; the area's owner is the view that holds it, and both live as long.
    unsafe {
        let view: Retained<Sight> = msg_send![super(view), init];
        let area = NSTrackingArea::initWithRect_options_owner_userInfo(
            NSTrackingArea::alloc(),
            view.bounds(),
            NSTrackingAreaOptions::MouseEnteredAndExited
                | NSTrackingAreaOptions::ActiveAlways
                | NSTrackingAreaOptions::InVisibleRect,
            Some(&view),
            None,
        );
        view.addTrackingArea(&area);
        Retained::into_super(view)
    }
}

fn over(is: bool) {
    // On its way to another place it is under the pointer all along.
    if PRESS.get().is_none_or(|press| !press.drags) && OVER.replace(is) != is {
        with(|held| (held.panel.ivars())(Told::Pointed(is)));
    }
}

/// The card is out of sight: nothing of the pointer is known.
pub(super) fn lost() {
    OVER.set(false);
    PRESS.set(None);
}

/// Listens to the presses on the card, until it is gone.
pub(super) fn drags() {
    let heard = RcBlock::new(|event: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit hands the monitor a live event for the call.
        let told = steady(|| pressed(unsafe { event.as_ref() }));
        match told.flatten() {
            // The system takes it over as it is given back.
            Some(other) => Retained::autorelease_ptr(other),
            None => event.as_ptr(),
        }
    });
    let mask =
        NSEventMask::LeftMouseDown | NSEventMask::LeftMouseDragged | NSEventMask::LeftMouseUp;
    // SAFETY: the handler returns the event it was handed, or a new one that is autoreleased.
    let watch = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(mask, &heard) };
    WATCH.set(watch);
}

pub(super) fn gone() {
    lost();
    if let Some(watch) = WATCH.take() {
        // SAFETY: it is what the system gave for a monitor, removed once.
        unsafe { NSEvent::removeMonitor(&watch) };
    }
}

/// What the page hears in the event's place; none, the event itself.
fn pressed(event: &NSEvent) -> Option<Retained<NSEvent>> {
    let mut instead = None;
    with(|held| {
        let kind = event.r#type();
        let ours = event.windowNumber() == held.panel.windowNumber();
        if kind == NSEventType::LeftMouseDown {
            PRESS.set((ours && HAS.get().folded()).then(|| Press {
                at: NSEvent::mouseLocation(),
                corner: corner(held.panel.frame()),
                drags: false,
            }));
        } else if let Some(press) = PRESS.get() {
            if kind == NSEventType::LeftMouseDragged {
                drag(held, press);
            } else {
                PRESS.set(None);
                if press.drags {
                    instead = away(event);
                    (held.panel.ivars())(Told::Moved(standing(held.panel.frame())));
                }
            }
        }
    });
    instead
}

/// The lower right corner.
fn corner(of: NSRect) -> NSPoint {
    NSPoint::new(of.origin.x + of.size.width, of.origin.y)
}

const fn cornered(size: NSSize, at: NSPoint) -> NSRect {
    NSRect::new(NSPoint::new(at.x - size.width, at.y), size)
}

/// Where the card goes: to `to`, or, while it is dragged, where the hand has it.
pub(super) fn held(panel: &NSPanel, to: NSRect) -> NSRect {
    if PRESS.get().is_some_and(|press| press.drags) {
        cornered(to.size, corner(panel.frame()))
    } else {
        to
    }
}

fn drag(held: &Held, press: Press) {
    let now = NSEvent::mouseLocation();
    let (right, up) = (now.x - press.at.x, now.y - press.at.y);
    if press.drags || right.hypot(up) >= SHAKES {
        PRESS.set(Some(Press {
            drags: true,
            ..press
        }));
        let to = NSPoint::new(press.corner.x + right, press.corner.y + up);
        held.panel
            .setFrameOrigin(cornered(held.panel.frame().size, to).origin);
    }
}

/// The button let go far from everything in the page: a drag presses nothing there, and leaves nothing pressed.
fn away(event: &NSEvent) -> Option<Retained<NSEvent>> {
    NSEvent::mouseEventWithType_location_modifierFlags_timestamp_windowNumber_context_eventNumber_clickCount_pressure(
        NSEventType::LeftMouseUp,
        NSPoint::new(-10_000.0, -10_000.0),
        NSEventModifierFlags::empty(),
        event.timestamp(),
        event.windowNumber(),
        None,
        event.eventNumber(),
        1,
        0.0,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_card_drawn_wider_under_the_hand_keeps_its_corner() {
        let folded = NSRect::new(NSPoint::new(1300.0, 80.0), NSSize::new(108.0, 108.0));
        let wider = cornered(NSSize::new(132.0, 108.0), corner(folded));
        assert_eq!(wider.origin, NSPoint::new(1276.0, 80.0));
        assert_eq!(corner(wider), corner(folded));
    }
}
