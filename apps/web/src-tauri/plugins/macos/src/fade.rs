//! A window that comes in front from out of sight, and does not pop: it is clear as the system shows it, and fades in. One that
//! can be seen already, only behind another, is let be, since it would blink.

use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2::MainThreadMarker;
use objc2::rc::Retained;
use objc2_app_kit::{
    NSAnimatablePropertyContainer as _, NSAnimationContext, NSApplication, NSWindow,
    NSWindowOcclusionState,
};

/// How long it takes, in seconds.
const TAKES: f64 = 0.18;

/// Whether a window fades in: not where some of it is seen, nor where it is on its way already.
fn fades(seen: bool, clear: f64) -> bool {
    !seen && clear >= 1.0
}

/// Calls `shows`, which brings windows of the app in front, and has those at `windows`, by their addresses, fade in that nobody
/// could see before. On the main thread.
pub fn shows(windows: &[usize], shows: impl FnOnce()) {
    let Some(main) = MainThreadMarker::new() else {
        return shows();
    };
    let is_new = |window: &Retained<NSWindow>| {
        let state = window.occlusionState();
        let seen = window.isVisible() && state.contains(NSWindowOcclusionState::Visible);
        windows.contains(&Retained::as_ptr(window).addr()) && fades(seen, window.alphaValue())
    };
    let all = NSApplication::sharedApplication(main).windows();
    let new: Vec<_> = all.iter().filter(is_new).collect();
    for window in &new {
        window.setAlphaValue(0.0);
    }
    // Whatever becomes of it, none of them stays clear.
    steady(shows);
    let changes = RcBlock::new(|context: NonNull<NSAnimationContext>| {
        // SAFETY: the system hands the block its own context, alive while the block runs.
        unsafe { context.as_ref() }.setDuration(TAKES);
        for window in &new {
            window.animator().setAlphaValue(1.0);
        }
    });
    let whole = new.clone();
    let ended = RcBlock::new(move || {
        for window in &whole {
            window.setAlphaValue(1.0);
        }
    });
    NSAnimationContext::runAnimationGroup_completionHandler(&changes, Some(&ended));
}

#[cfg(test)]
mod tests {
    use super::fades;

    #[test]
    fn only_a_window_nobody_could_see_fades_in_and_once() {
        assert!(fades(false, 1.0));
        assert!(!fades(true, 1.0), "it would blink");
        assert!(!fades(false, 0.4), "it is coming already");
    }
}
