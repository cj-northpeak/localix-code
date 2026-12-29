//! The app the card stands over, and when the person has left it. What an agent does there may bring another app in front, and an
//! app may be opened for the person: they have gone nowhere by that, and the card stands over the one that came. As its own app
//! comes in front, that app itself says what becomes of the card (`apps::follow_front`).

use std::cell::{Cell, RefCell};
use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2::DefinedClass as _;
use objc2::rc::Retained;
use objc2::runtime::{NSObjectProtocol, ProtocolObject};
use objc2_app_kit::{NSWorkspace, NSWorkspaceDidActivateApplicationNotification};
use objc2_foundation::NSNotification;

use super::{HAS, Keys, Told, with};

thread_local! {
    /// The app it stands over, by its process.
    static UNDER: Cell<i32> = const { Cell::new(0) };
    /// So many apps are being opened now.
    static GOES: Cell<u32> = const { Cell::new(0) };
    /// What hears that another app has come to the front.
    static FRONT: RefCell<Option<Retained<ProtocolObject<dyn NSObjectProtocol>>>> = const { RefCell::new(None) };
}

/// The process of the app in front; 0, there is none.
pub(super) fn in_front() -> i32 {
    (NSWorkspace::sharedWorkspace().frontmostApplication()).map_or(0, |app| app.processIdentifier())
}

/// The system has a question in front, which is no app: it may be the card's page that it asks for.
fn is_asked() -> bool {
    let front = NSWorkspace::sharedWorkspace().frontmostApplication();
    front.as_deref().is_some_and(crate::apps::only_asks)
}

/// It stands over the app in front from now on.
pub(super) fn stands() {
    if !is_asked() {
        UNDER.set(in_front());
    }
}

/// Whether the card, shown as `now` after it was as `last`, stands over whatever is in front by now: as it opens, and as it has
/// its place back.
pub(super) fn anew(last: Keys, now: Keys, seen: bool) -> bool {
    !now.folded() && (last.folded() || !seen || last == Keys::Lent)
}

/// Whether the person has left the app under a card shown as `has`: another is in front (`other`), and it is none that was brought.
fn is_away(has: Keys, goes: bool, other: bool) -> bool {
    other && !goes && !has.folded() && has != Keys::Lent
}

/// An app is opened for the person, or `is` no more: one that comes in front meanwhile is none they have gone to, and the card
/// stands over the one that is in front after.
pub fn goes(is: bool) {
    let now = GOES.get();
    GOES.set(if is { now + 1 } else { now.saturating_sub(1) });
    if !is && GOES.get() == 0 {
        with(|held| {
            if held.panel.isVisible() && !HAS.get().folded() {
                stands();
            }
        });
    }
}

/// Hears of each app that comes to the front, until the card is gone.
pub(super) fn follow_front() {
    let heard = RcBlock::new(|_: NonNull<NSNotification>| {
        steady(|| {
            with(|held| {
                let other = !is_asked() && !crate::apps::is_front() && in_front() != UNDER.get();
                if held.panel.isVisible() && is_away(HAS.get(), GOES.get() > 0, other) {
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

pub(super) fn gone() {
    if let Some(token) = FRONT.take() {
        // SAFETY: it is what the center gave for the block, removed once.
        unsafe {
            let center = NSWorkspace::sharedWorkspace().notificationCenter();
            center.removeObserver(token.as_ref());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_app_that_was_brought_is_none_the_person_went_to() {
        for has in [Keys::Taken, Keys::Left] {
            assert!(is_away(has, false, true));
            assert!(!is_away(has, false, false), "the same app, once more");
            assert!(!is_away(has, true, true), "one is being opened");
        }
        assert!(!is_away(Keys::Lent, false, true), "something is done there");
        for has in [Keys::Never, Keys::Quiet] {
            assert!(!is_away(has, false, true), "folded, it is over every app");
        }
    }

    #[test]
    fn it_stands_over_what_is_in_front_as_it_opens_and_as_it_is_back() {
        assert!(anew(Keys::Quiet, Keys::Taken, true));
        assert!(anew(Keys::Never, Keys::Left, true));
        assert!(anew(Keys::Left, Keys::Taken, false), "it was out of sight");
        for keys in [Keys::Taken, Keys::Left] {
            assert!(anew(Keys::Lent, keys, true), "its place is given back");
        }
        // An answer that grows moves nothing under it.
        assert!(!anew(Keys::Taken, Keys::Left, true));
        assert!(!anew(Keys::Lent, Keys::Quiet, true));
    }
}
