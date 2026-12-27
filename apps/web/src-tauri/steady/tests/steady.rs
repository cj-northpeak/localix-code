//! What a person has of it: the app goes on after a fault, and the fault can be found.

use std::cell::RefCell;

use localix_steady::{NOTES, note_in, steady};

/// One test, as the note of a panic is the whole program's.
#[test]
fn a_fault_is_held_and_noted_and_the_next_call_is_as_ever() {
    let folder = std::env::temp_dir().join(format!("localix-steady-{}", std::process::id()));
    note_in(folder.clone(), "1.2.3".to_owned());
    let kept = RefCell::new(1);
    // Real faults: one whose words are the program's, and one that quotes the text it was at.
    let empty = || String::new().remove(0);
    let private = "привет".to_owned();

    assert_eq!(steady(|| *kept.borrow()), Some(1));
    let failed = steady(|| {
        let _held = kept.borrow_mut();
        empty()
    });
    assert_eq!(failed, None);
    assert_eq!(steady(|| private[1..].len()), None);
    // What was borrowed as it failed is free again.
    assert_eq!(steady(|| kept.replace(2)), Some(1));

    let notes = std::fs::read_to_string(folder.join(NOTES)).unwrap_or_default();
    let lines: Vec<&str> = notes.lines().collect();
    assert_eq!(lines.len(), 2, "{notes}");
    assert!(
        lines
            .iter()
            .all(|line| line.contains(" 1.2.3 ") && line.contains("steady.rs:"))
    );
    assert!(
        lines
            .first()
            .is_some_and(|line| line.contains("cannot remove a char"))
    );
    assert!(!notes.contains(&private));

    // Long notes are begun anew.
    let filled = std::fs::write(folder.join(NOTES), "x".repeat(100 * 1024));
    assert!(filled.is_ok());
    assert_eq!(steady(empty), None);
    let notes = std::fs::read_to_string(folder.join(NOTES)).unwrap_or_default();
    assert_eq!(notes.lines().count(), 1);
    drop(std::fs::remove_dir_all(folder));
}
