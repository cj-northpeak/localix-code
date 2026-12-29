//! macOS: the work is Swift's (`swift/`), and this the one way to it. What Swift is to tell comes back by an address it
//! is given with the question, and hands back once with the answer (`Told` in `swift/Door.swift`).

use std::ffi::c_void;
use std::sync::atomic::{AtomicU64, Ordering};

use localix_steady::steady;
use serde_json::Value;

use crate::ask::answer;
use crate::{Allowed, Desk, Frame, How, Leave, Put, Refused, Taken};

type Read = Box<dyn FnOnce(Result<Taken, Refused>) + Send>;
type Asked = Box<dyn FnOnce(Result<Value, String>) + Send>;
/// With what Swift told, as it told it.
type Raw = Box<dyn FnOnce(Result<Vec<u8>, String>) + Send>;
type Shot = Box<dyn FnOnce(Option<Vec<u8>>) + Send>;
type Done = Box<dyn FnOnce(Put) + Send>;

/// The question's address; 0 or why nothing was read; the text and the app's name in UTF-8, each with its size; four
/// numbers of the frame, or null.
type ReadTold =
    extern "C" fn(*mut c_void, i32, *const u8, usize, *const u8, usize, *const [f64; 4]);
/// The question's address; whether it failed; the answer in JSON, or why there is none, in UTF-8 with its size.
type AskTold = extern "C" fn(*mut c_void, bool, *const u8, usize);
/// The question's address; the picture with its size, or null.
type ShotTold = extern "C" fn(*mut c_void, *const u8, usize);
/// The question's address; 0 or why the text was not put in and copied instead.
type PutTold = extern "C" fn(*mut c_void, i32);

unsafe extern "C" {
    safe fn localix_desk_there() -> bool;
    safe fn localix_desk_reads() -> bool;
    safe fn localix_desk_sees() -> bool;
    safe fn localix_desk_allow(sees: bool);
    safe fn localix_desk_allow_hearing();
    safe fn localix_desk_forget(desk: u64);
    safe fn localix_desk_drop(desk: u64);
    fn localix_desk_read(desk: u64, to: *mut c_void, told: ReadTold);
    fn localix_desk_ask(
        desk: u64,
        name: *const u8,
        name_size: usize,
        args: *const u8,
        args_size: usize,
        to: *mut c_void,
        told: AskTold,
    );
    fn localix_desk_shot(desk: u64, to: *mut c_void, told: ShotTold);
    fn localix_desk_put(
        desk: u64,
        text: *const u8,
        size: usize,
        how: i32,
        to: *mut c_void,
        told: PutTold,
    );
}

/// The strategy. What it has read is with Swift, by its number: one that is asked only what is allowed, and dropped, takes
/// nothing from another.
pub(crate) struct Mac {
    number: u64,
}

impl Mac {
    /// None before macOS 13, which has not all that the work needs.
    pub(crate) fn new() -> Option<Self> {
        static LAST: AtomicU64 = AtomicU64::new(0);
        let one = || Self {
            number: LAST.fetch_add(1, Ordering::Relaxed),
        };
        localix_desk_there().then(one)
    }
}

impl Drop for Mac {
    fn drop(&mut self) {
        localix_desk_drop(self.number);
    }
}

impl Desk for Mac {
    fn allowed(&self) -> Allowed {
        Allowed {
            reads: localix_desk_reads(),
            sees: localix_desk_sees(),
        }
    }

    fn allow(&self, what: Leave) {
        match what {
            Leave::Reads => localix_desk_allow(false),
            Leave::Sees => localix_desk_allow(true),
            Leave::Hears => localix_desk_allow_hearing(),
        }
    }

    fn read(&self, told: Read) {
        // SAFETY: `read` takes the box back, and Swift calls it once.
        unsafe { localix_desk_read(self.number, address(told), read) }
    }

    fn ask(&self, what: &str, args: Value, told: Asked) {
        let (name, args) = (what.to_owned(), args.to_string());
        let raw: Raw = Box::new(move |came| told(answer(&name, came)));
        let (what, args) = (what.as_bytes(), args.as_bytes());
        // SAFETY: the name and the arguments are whole for the call, which copies them; `ask` takes the box back, and Swift
        // calls it once.
        unsafe {
            localix_desk_ask(
                self.number,
                what.as_ptr(),
                what.len(),
                args.as_ptr(),
                args.len(),
                address(raw),
                ask,
            );
        }
    }

    fn shot(&self, told: Shot) {
        // SAFETY: `shot` takes the box back, and Swift calls it once.
        unsafe { localix_desk_shot(self.number, address(told), shot) }
    }

    fn put(&self, text: &str, how: How, told: Done) {
        let (from, size) = (text.as_ptr(), text.len());
        // As `Placing` has them (`swift/Put.swift`).
        let how = match how {
            How::Instead => 0,
            How::After => 1,
            How::Here => 2,
        };
        // SAFETY: the text is whole for the call, which copies it; `put` takes the box back, and Swift calls it once.
        unsafe { localix_desk_put(self.number, from, size, how, address(told), put) }
    }

    fn forget(&self) {
        localix_desk_forget(self.number);
    }
}

/// Where `told` is kept until its answer comes. It is a box of a box: a closure's own address takes two words.
fn address<T>(told: T) -> *mut c_void {
    Box::into_raw(Box::new(told)).cast()
}

/// What was kept at the address.
///
/// # Safety
/// `to` is of [`address`] with the same `T`, and is given here once.
unsafe fn kept<T>(to: *mut c_void) -> T {
    // SAFETY: the caller's word.
    *unsafe { Box::from_raw(to.cast::<T>()) }
}

/// The bytes at `from`; none at a null.
///
/// # Safety
/// `size` bytes stand at `from` until this returns, unless it is null.
unsafe fn copied(from: *const u8, size: usize) -> Option<Vec<u8>> {
    // SAFETY: the caller's word, and not a null.
    (!from.is_null()).then(|| unsafe { std::slice::from_raw_parts(from, size) }.to_vec())
}

extern "C" fn read(
    to: *mut c_void,
    refused: i32,
    text: *const u8,
    text_size: usize,
    app: *const u8,
    app_size: usize,
    frame: *const [f64; 4],
) {
    // SAFETY: Swift hands back what `Desk::read` gave it, once, and keeps the rest whole until this returns.
    let (told, text, app, frame) = unsafe {
        let told = kept::<Read>(to);
        (
            told,
            copied(text, text_size),
            copied(app, app_size),
            frame.as_ref(),
        )
    };
    let words =
        |bytes: Option<Vec<u8>>| String::from_utf8_lossy(&bytes.unwrap_or_default()).into_owned();
    let read = match refused {
        0 => Ok(Taken {
            text: words(text),
            frame: frame.map(|&[x, y, width, height]| Frame {
                x,
                y,
                width,
                height,
            }),
            app: words(app),
        }),
        1 => Err(Refused::Secret),
        2 => Err(Refused::Closed),
        3 => Err(Refused::Long),
        4 => Err(Refused::Silent),
        _ => Err(Refused::None),
    };
    steady(|| told(read));
}

extern "C" fn ask(to: *mut c_void, failed: bool, bytes: *const u8, size: usize) {
    // SAFETY: Swift hands back what `Desk::ask` gave it, once, and keeps the bytes whole until this returns.
    let (told, bytes) = unsafe { (kept::<Raw>(to), copied(bytes, size).unwrap_or_default()) };
    let said = if failed {
        Err(String::from_utf8_lossy(&bytes).into_owned())
    } else {
        Ok(bytes)
    };
    steady(|| told(said));
}

extern "C" fn shot(to: *mut c_void, picture: *const u8, size: usize) {
    // SAFETY: Swift hands back what `Desk::shot` gave it, once, and keeps the picture whole until this returns.
    let (told, picture) = unsafe { (kept::<Shot>(to), copied(picture, size)) };
    steady(|| told(picture));
}

extern "C" fn put(to: *mut c_void, why: i32) {
    // SAFETY: Swift hands back what `Desk::put` gave it, once.
    let told = unsafe { kept::<Done>(to) };
    steady(|| told(became(why)));
}

/// What became of a text, by the number `Untaken` has for it (`swift/Put.swift`).
fn became(why: i32) -> Put {
    match why {
        0 => Put::Done,
        7 => Put::Nowhere,
        why => Put::Copied { why: words(why) },
    }
}

/// Why a text was copied and not put in, by the same number.
fn words(why: i32) -> &'static str {
    match why {
        1 => "The text has changed. Copied instead.",
        2 => "Another conversation is open. Copied instead.",
        3 => "The caret is in another field. Copied instead.",
        4 => "Something is selected there. Copied instead.",
        5 => "The app did not come back. Copied instead.",
        _ => "The app did not take the text. Copied instead.",
    }
}

#[cfg(test)]
mod tests {
    use std::ptr::null;
    use std::sync::mpsc::channel;

    use super::{Mac, Raw, Read, Shot, address, ask, became, read, shot};
    use crate::{Allowed, Desk as _, Frame, Put};

    /// What `read` hears as Swift tells it these.
    fn told(refused: i32, text: &str, frame: Option<[f64; 4]>) -> Option<super::Taken> {
        let (said, heard) = channel();
        let to: Read = Box::new(move |came| drop(said.send(came)));
        let frame = frame.as_ref().map_or(null(), std::ptr::from_ref);
        let (app, to) = ("Mail", address(to));
        read(
            to,
            refused,
            text.as_ptr(),
            text.len(),
            app.as_ptr(),
            app.len(),
            frame,
        );
        heard.recv().ok()?.ok()
    }

    #[test]
    fn what_swift_tells_is_heard_whole() {
        let taken = told(0, "привет", Some([1.0, 2.0, 3.0, 4.0]));
        assert!(taken.is_some_and(|taken| {
            let (x, y, width, height) = (1.0, 2.0, 3.0, 4.0);
            let frame = Frame {
                x,
                y,
                width,
                height,
            };
            (&*taken.text, &*taken.app, taken.frame) == ("привет", "Mail", Some(frame))
        }));
        assert!(told(0, "", None).is_some_and(|taken| taken.frame.is_none()));
        assert_eq!(told(4, "", None), None);
    }

    #[test]
    fn an_answer_and_a_refusal_are_told_apart() {
        let (said, heard) = channel();
        for failed in [false, true] {
            let said = said.clone();
            let to: Raw = Box::new(move |came| drop(said.send(came)));
            let bytes = "ответ";
            ask(address(to), failed, bytes.as_ptr(), bytes.len());
        }
        assert_eq!(heard.recv(), Ok(Ok("ответ".as_bytes().to_vec())));
        assert_eq!(heard.recv(), Ok(Err("ответ".to_owned())));
    }

    #[test]
    fn a_text_with_no_place_for_it_is_told_apart_from_one_that_was_only_copied() {
        assert_eq!(became(0), Put::Done);
        assert_eq!(became(7), Put::Nowhere);
        for why in 1..7 {
            assert!(matches!(became(why), Put::Copied { .. }), "{why}");
        }
    }

    #[test]
    fn no_picture_is_none() {
        let (said, heard) = channel();
        for picture in [&b"jpeg"[..], &[]] {
            let said = said.clone();
            let to: Shot = Box::new(move |came| drop(said.send(came)));
            let from = if picture.is_empty() {
                null()
            } else {
                picture.as_ptr()
            };
            shot(address(to), from, picture.len());
        }
        assert_eq!(heard.recv(), Ok(Some(b"jpeg".to_vec())));
        assert_eq!(heard.recv(), Ok(None));
    }

    /// Asks the system only what it lets the test do, which it answers with no word to the person.
    #[test]
    fn a_strategy_that_is_made_asks_nothing() {
        let Some(mac) = Mac::new() else { return };
        let Allowed { reads, sees } = mac.allowed();
        assert_eq!(mac.allowed(), Allowed { reads, sees });
    }
}
