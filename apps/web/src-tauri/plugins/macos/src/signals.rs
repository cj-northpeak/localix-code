//! A word from one program of this Mac to another, the system's own among them: posted under a name the two know, heard by
//! whoever follows it, also while another app is in front. Every program of the person's hears it, so it says only that there is
//! something to do or to read, never what.

use std::ptr::NonNull;

use block2::RcBlock;
use localix_steady::steady;
use objc2_foundation::{NSDistributedNotificationCenter, NSNotification, NSString};

/// Posts `word` under `name`.
pub fn post(name: &str, word: &str) {
    let center = NSDistributedNotificationCenter::defaultCenter();
    // SAFETY: two strings and no other values; delivered at once, though the app that hears it is behind others.
    unsafe {
        center.postNotificationName_object_userInfo_deliverImmediately(
            &NSString::from_str(name),
            Some(&NSString::from_str(word)),
            None,
            true,
        );
    }
}

/// Tells `heard` each word posted under `name`, for the app's whole life, on the main thread it is called on.
pub fn follow(name: &str, heard: Box<dyn Fn(&str) + Send + Sync>) {
    let block = RcBlock::new(move |note: NonNull<NSNotification>| {
        // SAFETY: the center gives a notification that lives through the call.
        let word = unsafe { note.as_ref() }.object();
        let word = word.and_then(|word| word.downcast::<NSString>().ok());
        let word = word.map(|word| word.to_string()).unwrap_or_default();
        steady(|| heard(&word));
    });
    let center = NSDistributedNotificationCenter::defaultCenter();
    // SAFETY: the name is a string of its own and the block is kept with the token, for the process's lifetime.
    let token = unsafe {
        center.addObserverForName_object_queue_usingBlock(
            Some(&NSString::from_str(name)),
            None,
            None,
            &block,
        )
    };
    std::mem::forget(token);
}
