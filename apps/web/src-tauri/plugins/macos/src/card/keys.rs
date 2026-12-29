//! The keys pressed in the card. It is a window of Localix Code, whose menu bar hears every chord that no window takes, though
//! another app is in front: Quit would end the app, and Close Tab shut a chat nobody looks at. So a chord with ⌘ goes to the
//! card's page, then to the system's own editing, and no further.

use objc2::sel;
use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSMenu};
use objc2_foundation::MainThreadMarker;

/// The bar's menu that edits, whatever it is called: the one with Paste.
fn edits(bar: &NSMenu) -> Option<objc2::rc::Retained<NSMenu>> {
    let menus = bar.itemArray();
    menus.iter().filter_map(|item| item.submenu()).find(|menu| {
        let items = menu.itemArray();
        items.iter().any(|item| item.action() == Some(sel!(paste:)))
    })
}

/// The page did not take that chord: whether it ends here. One with no ⌘ is the page's to hear as a key.
pub(super) fn ends(event: &NSEvent) -> bool {
    if !event
        .modifierFlags()
        .contains(NSEventModifierFlags::Command)
    {
        return false;
    }
    let bar =
        MainThreadMarker::new().and_then(|main| NSApplication::sharedApplication(main).mainMenu());
    if let Some(menu) = bar.and_then(|bar| edits(&bar)) {
        menu.performKeyEquivalent(event);
    }
    true
}
