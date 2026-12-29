//! How the card goes from one size to the next. It grows out of its lower right corner and folds back into it: the page is drawn at its new size
//! at once and lies still, and only what is cut out of it moves, so no frame of the way asks the page for a drawing.

use block2::RcBlock;
use objc2_app_kit::{NSAnimatablePropertyContainer as _, NSAnimationContext, NSPanel, NSWorkspace};
use objc2_foundation::{NSRect, NSSize};
use objc2_quartz_core::{CAMediaTimingFunction, kCAMediaTimingFunctionEaseOut};
use std::ptr::NonNull;

use super::Frame;

/// How long it takes: the ui's own time for a part that opens (`--lx-duration-section`).
const TAKES: f64 = 0.2;

/// As much of `frame` as the page can fill, by its foot: past the page there would be a clear strip.
pub(super) fn within(frame: Frame, page: NSSize) -> Frame {
    let height = frame.height.min(page.height);
    Frame {
        y: frame.y + frame.height - height,
        width: frame.width.min(page.width),
        height,
        ..frame
    }
}

/// Less than this is a line or two of an answer that comes. The page has them already, and a card on its way to each would
/// have its first line cut off all the while.
const STEP: f64 = 60.0;

/// Whether the card gets much larger or smaller where it stands. Any other way it is there at once.
pub(super) fn grows(from: NSRect, to: NSRect) -> bool {
    let apart = |one: f64, other: f64| (one - other).abs();
    let right = |of: NSRect| of.origin.x + of.size.width;
    apart(right(from), right(to)) < 1.0
        && apart(from.origin.y, to.origin.y) < 1.0
        && (apart(from.size.height, to.size.height) >= STEP
            || apart(from.size.width, to.size.width) >= STEP)
}

/// Brings the panel to `to`: in `TAKES` where it `glides` and the person has not asked for less motion, else at once.
/// Begun again on its way, it goes on from where it is.
pub(super) fn bring(panel: &NSPanel, to: NSRect, glides: bool) {
    let calm = NSWorkspace::sharedWorkspace().accessibilityDisplayShouldReduceMotion();
    let glides = glides && !calm;
    let moves = RcBlock::new(|context: NonNull<NSAnimationContext>| {
        // SAFETY: the system hands the block its own context, alive while the block runs.
        let context = unsafe { context.as_ref() };
        context.setDuration(if glides { TAKES } else { 0.0 });
        // SAFETY: Core Animation's static name, valid for the process's lifetime.
        let eases = unsafe { kCAMediaTimingFunctionEaseOut };
        context.setTimingFunction(Some(&CAMediaTimingFunction::functionWithName(eases)));
        panel.animator().setFrame_display(to, true);
    });
    NSAnimationContext::runAnimationGroup(&moves);
    if !glides {
        // The group ends the way it was on; the size itself is not left to the next turn of the loop.
        panel.setFrame_display(to, true);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use objc2_foundation::NSPoint;

    const PAGE: NSSize = NSSize {
        width: 480.0,
        height: 640.0,
    };

    const fn rect(x: f64, y: f64, width: f64, height: f64) -> NSRect {
        NSRect::new(NSPoint::new(x, y), NSSize::new(width, height))
    }

    #[test]
    fn a_card_taller_than_its_page_is_as_tall_as_the_page_and_keeps_its_foot() {
        let asked = Frame {
            x: 900.0,
            y: 100.0,
            width: 440.0,
            height: 676.0,
        };
        let shown = within(asked, PAGE);
        assert_eq!((shown.width, shown.height), (440.0, 640.0));
        assert_eq!(shown.y + shown.height, asked.y + asked.height);
        assert_eq!(within(shown, PAGE), shown);
    }

    #[test]
    fn it_glides_only_far_and_where_its_corner_stays() {
        let from = rect(900.0, 80.0, 512.0, 160.0);
        assert!(grows(from, rect(900.0, 80.0, 512.0, 480.0)));
        assert!(!grows(from, rect(900.0, 80.0, 512.0, 181.0)));
        // Folded into its corner, and out of it again.
        let folded = rect(1304.0, 80.0, 108.0, 108.0);
        assert!(grows(from, folded) && grows(folded, from));
        assert!(!grows(from, rect(900.0, 80.0, 368.0, 160.0)));
        assert!(!grows(from, rect(900.0, 300.0, 512.0, 480.0)));
    }
}
