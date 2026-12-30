//! What the person chose in a session, as the store records it: nothing chosen and nothing recorded
//! are two things, and what was chosen last in a harness is told option by option.

use std::collections::BTreeMap;

use localixd_contracts::ids::SessionId;
use localixd_contracts::store::{CHOSEN_READ, Choice, Choices, Mark, SessionChoices};
use localixd_store::SqliteStore;
use rusqlite::Connection;

use super::port::harness;

fn options(of: &[(&str, &str)]) -> Choices {
    let chosen = |(option, value): &(&str, &str)| {
        let value = Choice::Id((*value).to_owned());
        ((*option).to_owned(), value)
    };
    of.iter().map(chosen).collect()
}

fn chosen(of: &str, its: &[(&str, &str)]) -> SessionChoices {
    BTreeMap::from([(harness(of), options(its))])
}

/// A session of `codex` the person wrote in at `at`, with what was chosen in it.
fn written(store: &mut SqliteStore, name: &str, at: u64, choices: SessionChoices) -> SessionId {
    let id = store.id_for(&harness("codex"), name, "/p").unwrap();
    store.mark(&id, &Mark::Prompted(at)).unwrap();
    store.mark(&id, &Mark::Chose(choices)).unwrap();
    id
}

#[test]
fn nothing_chosen_is_not_nothing_recorded() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("daemon.db");
    let mut store = SqliteStore::open(&path).unwrap();
    let made = store.id_for(&harness("codex"), "made", "/p").unwrap();
    let none = Some(SessionChoices::new());
    assert_eq!(store.get(&made).unwrap().unwrap().choices, none);
    // One forgotten again, as a harness refused it, is still a record.
    let refused = written(&mut store, "refused", 1, chosen("codex", &[("e", "max")]));
    let forgotten = Mark::Chose(SessionChoices::new());
    store.mark(&refused, &forgotten).unwrap();
    assert_eq!(store.get(&refused).unwrap().unwrap().choices, none);
    store.close().unwrap();

    // As an older daemon left it, and a text damaged by hand.
    let by_hand = Connection::open(&path).unwrap();
    let insert = "insert into sessions (id, harness, harness_session, cwd, kept, origin, choices) \
                  values (?1, 'codex', ?1, '/p', 1, 'made', ?2)";
    by_hand.execute(insert, ("older", None::<&str>)).unwrap();
    by_hand.execute(insert, ("damaged", Some("{not"))).unwrap();
    drop(by_hand);
    let store = SqliteStore::open(&path).unwrap();
    for id in ["older", "damaged"] {
        let record = store.get(&SessionId::new(id.to_owned())).unwrap().unwrap();
        assert_eq!(record.choices, None, "{id}");
    }
    assert_eq!(store.get(&made).unwrap().unwrap().choices, none);
}

#[test]
fn the_last_choice_of_each_option_is_that_of_the_session_written_in_last() {
    let mut store = SqliteStore::open_in_memory().unwrap();
    let codex = harness("codex");
    assert_eq!(store.last_chosen(&codex).unwrap(), Choices::new());
    // Kept out of order: the last written in is not the last in the file.
    written(&mut store, "last", 30, chosen("codex", &[("e", "max")]));
    let older = chosen("codex", &[("e", "low"), ("mode", "plan")]);
    written(&mut store, "older", 20, older);
    written(&mut store, "nothing", 40, SessionChoices::new());
    // Its choices in the harness it moved from are not that harness's session's.
    written(&mut store, "moved", 50, chosen("other", &[("e", "min")]));
    let last = options(&[("e", "max"), ("mode", "plan")]);
    assert_eq!(store.last_chosen(&codex).unwrap(), last);
    assert_eq!(
        store.last_chosen(&harness("other")).unwrap(),
        Choices::new()
    );
}

#[test]
fn a_choice_the_person_did_not_write_under_is_not_their_last() {
    let mut store = SqliteStore::open_in_memory().unwrap();
    let codex = harness("codex");
    let max = || chosen("codex", &[("e", "max")]);
    for (name, mark) in [("question", Mark::System), ("dialog", Mark::Aside)] {
        let id = written(&mut store, name, 9, max());
        store.mark(&id, &mark).unwrap();
    }
    let left = store.id_for(&codex, "left", "/p").unwrap();
    store.mark(&left, &Mark::Chose(max())).unwrap();
    assert_eq!(store.last_chosen(&codex).unwrap(), Choices::new());
}

/// Bounded (S6): no more sessions are read than that, the last ones first.
#[test]
fn only_the_last_sessions_with_a_choice_are_read() {
    let mut store = SqliteStore::open_in_memory().unwrap();
    written(&mut store, "first", 1, chosen("codex", &[("mode", "plan")]));
    for number in 0..CHOSEN_READ {
        let at = 10 + u64::try_from(number).unwrap();
        let level = chosen("codex", &[("e", if number == 0 { "low" } else { "max" })]);
        written(&mut store, &number.to_string(), at, level);
    }
    let last = store.last_chosen(&harness("codex")).unwrap();
    assert_eq!(last, options(&[("e", "max")]));
}
