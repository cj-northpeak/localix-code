//! The apps of this Mac as the system knows them: which one this program is, whether another runs and when it ends, and the
//! one the person was in, which has the front again after a press on this app's icon in the Dock.

use std::cell::{Cell, RefCell};
use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2::rc::Retained;
use objc2_app_kit::{
    NSApplicationActivationOptions, NSRunningApplication, NSWorkspace, NSWorkspaceApplicationKey,
    NSWorkspaceDidActivateApplicationNotification, NSWorkspaceDidTerminateApplicationNotification,
};
use objc2_foundation::{NSBundle, NSNotification, NSNotificationName, NSString};

thread_local! {
    /// The last app in front that is not this one.
    static LAST: RefCell<Option<Retained<NSRunningApplication>>> = const { RefCell::new(None) };
    /// What waits for it to be in front again.
    static THEN: Cell<Option<Box<dyn FnOnce()>>> = const { Cell::new(None) };
}

/// The id of the bundle this program is of; none, it is of none.
#[must_use]
pub fn own_id() -> Option<String> {
    let id = NSBundle::mainBundle().bundleIdentifier()?;
    Some(id.to_string())
}

/// Whether the app of this id runs.
#[must_use]
pub fn runs(id: &str) -> bool {
    let id = NSString::from_str(id);
    let running = NSRunningApplication::runningApplicationsWithBundleIdentifier(&id);
    running.iter().any(|app| !app.isTerminated())
}

/// What puts the system's own questions up, such as whether a program may hear the microphone.
const ASKER: &str = "com.apple.UserNotificationCenter";

/// Whether that is the system with a question, and no app the person has gone to: answered, the one they were in is in
/// front again.
pub(crate) fn only_asks(app: &NSRunningApplication) -> bool {
    app.bundleIdentifier()
        .is_some_and(|id| id.to_string() == ASKER)
}

/// Calls `heard` each time the app of this id has ended, for this app's whole life.
pub fn follow_ended(id: &'static str, heard: Box<dyn Fn() + Send + Sync>) {
    // SAFETY: AppKit's static name, valid for the process's lifetime.
    let name = unsafe { NSWorkspaceDidTerminateApplicationNotification };
    follow(name, move |app| {
        if app
            .bundleIdentifier()
            .is_some_and(|its| its.to_string() == id)
        {
            heard();
        }
    });
}

/// Keeps in mind the app the person is in, for [`give_back`]. Called once, on the main thread.
pub fn follow_front() {
    let own = NSRunningApplication::currentApplication().processIdentifier();
    let keep = move |app: Retained<NSRunningApplication>| {
        if app.processIdentifier() == own || only_asks(&app) {
            return;
        }
        LAST.set(Some(app));
        if let Some(then) = THEN.take() {
            then();
        }
    };
    if let Some(front) = NSWorkspace::sharedWorkspace().frontmostApplication() {
        keep(front);
    }
    // SAFETY: AppKit's static name, valid for the process's lifetime.
    follow(
        unsafe { NSWorkspaceDidActivateApplicationNotification },
        keep,
    );
}

/// The app the person was in comes in front again, and `then` is called once it is there; at once, where there is none to
/// come. On the main thread.
pub fn give_back(then: Box<dyn FnOnce()>) {
    let own = NSRunningApplication::currentApplication();
    let front = NSWorkspace::sharedWorkspace().frontmostApplication();
    let last = LAST.with_borrow(Clone::clone);
    let Some(last) = last.filter(|last| !last.isTerminated()) else {
        return then();
    };
    // Already in front: the system tells of no app that comes there.
    if front.is_some_and(|front| front.processIdentifier() != own.processIdentifier()) {
        return then();
    }
    THEN.set(Some(then));
    if !last.activateWithOptions(NSApplicationActivationOptions::empty())
        && let Some(then) = THEN.take()
    {
        then();
    }
}

/// Tells `heard` the app each notice of `name` is of, on the main thread, where the system posts them.
fn follow(
    name: &'static NSNotificationName,
    heard: impl Fn(Retained<NSRunningApplication>) + 'static,
) {
    let block = RcBlock::new(move |note: NonNull<NSNotification>| {
        // SAFETY: the center gives a notification that lives through the call, and the key is AppKit's static one.
        let app = unsafe {
            let info = note.as_ref().userInfo();
            info.and_then(|info| info.objectForKey(NSWorkspaceApplicationKey))
        };
        let app = app.and_then(|app| app.downcast::<NSRunningApplication>().ok());
        if let Some(app) = app {
            steady(|| heard(app));
        }
    });
    let center = NSWorkspace::sharedWorkspace().notificationCenter();
    // SAFETY: the block is kept with the token, for the process's lifetime.
    let token = unsafe {
        center.addObserverForName_object_queue_usingBlock(Some(name), None, None, &block)
    };
    std::mem::forget(token);
}
