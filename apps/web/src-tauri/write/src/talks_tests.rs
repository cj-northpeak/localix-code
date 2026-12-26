//! The sessions of the card against a localixd that stands in: hung, slow, gone midway.

use std::sync::Arc;
use std::time::Duration;

use tokio::sync::watch;

use super::{Talks, held};
use crate::contract::{Problem, Work};
use crate::limits::STARTS;
use crate::place::{Place, Use};
use crate::stand::Stand;

fn talks(on: &Stand) -> Arc<Talks> {
    Arc::new(Talks::by(on.daemon()))
}

fn place(use_: Use) -> Place {
    Place {
        use_,
        folder: "/tmp".to_owned(),
        ..Place::default()
    }
}

/// One whose answer is looked up first.
fn project() -> Place {
    Place {
        looks: true,
        ..place(Use::Looks)
    }
}

async fn at(talks: &Arc<Talks>, place: Place, what: &str) -> Result<String, Problem> {
    let (_stop, stopped) = watch::channel(false);
    let text = (what.to_owned(), Vec::new());
    talks
        .once(talks.slot(&Work::Correct), place, text, stopped, |_| {})
        .await
}

async fn asks(talks: &Arc<Talks>, what: &str) -> Result<String, Problem> {
    at(talks, place(Use::Quick), what).await
}

async fn until(so: impl Fn() -> bool) {
    while !so() {
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// The session begun ahead is there.
async fn warmed(talks: &Talks, use_: Use) {
    talks.warm(place(use_));
    until(|| {
        held(&talks.spares)
            .get(&use_)
            .is_some_and(super::Spare::is_finished)
    })
    .await;
}

#[tokio::test]
async fn a_hung_localixd_that_was_replaced_is_asked_again() {
    let on = Stand::new("silent");
    let talks = talks(&on);
    talks.warm(place(Use::Quick));
    tokio::time::sleep(STARTS + STARTS / 3).await;
    on.is("");
    assert_eq!(asks(&talks, "one").await, Ok("ok".to_owned()));
}

#[tokio::test]
async fn an_answer_that_is_slow_to_stop_holds_no_other() {
    let on = Stand::new("waits");
    let talks = talks(&on);
    let (stop, stopped) = watch::channel(false);
    let first = {
        let talks = Arc::clone(&talks);
        let text = ("one".to_owned(), Vec::new());
        tokio::spawn(async move {
            talks
                .once(
                    talks.slot(&Work::Correct),
                    place(Use::Quick),
                    text,
                    stopped,
                    |_| {},
                )
                .await
        })
    };
    until(|| !on.heard("session/prompt").is_empty()).await;
    on.is("");
    stop.send_replace(true);
    assert_eq!(asks(&talks, "other").await, Ok("ok".to_owned()));
    assert!(!first.is_finished());
    assert!(matches!(first.await, Ok(Err(_))));
}

#[tokio::test]
async fn a_correction_does_not_wait_for_a_session_for_replies() {
    let on = Stand::new("");
    let talks = talks(&on);
    warmed(&talks, Use::Quick).await;
    on.is("slow");
    talks.warm(place(Use::Looks));
    until(|| on.heard("session/new").len() == 2).await;
    assert_eq!(asks(&talks, "one").await, Ok("ok".to_owned()));
    let spares = held(&talks.spares);
    assert!(!spares[&Use::Looks].is_finished(), "still on its way");
}

#[tokio::test]
async fn a_question_given_up_leaves_the_session_on_its_way_to_the_next() {
    let on = Stand::new("slow");
    let talks = talks(&on);
    talks.warm(place(Use::Quick));
    let (_stop, stopped) = watch::channel(true);
    let text = ("one".to_owned(), Vec::new());
    let given_up = talks.once(
        talks.slot(&Work::Correct),
        place(Use::Quick),
        text,
        stopped,
        |_| {},
    );
    assert!(given_up.await.is_err());
    assert_eq!(asks(&talks, "two").await, Ok("ok".to_owned()));
    let first = on.begun().first().cloned().unwrap_or_default();
    let asked = on.heard("session/prompt").pop().unwrap_or_default();
    assert!(asked.contains(&first), "the one begun ahead");
}

#[tokio::test]
async fn an_answer_is_changed_where_it_was_given_until_the_card_is_left() {
    let on = Stand::new("");
    let talks = talks(&on);
    assert!(asks(&talks, "one").await.is_ok());
    let changed = async || {
        let (_stop, stopped) = watch::channel(false);
        talks
            .change(&Work::Correct, "shorter".to_owned(), stopped, |_| {})
            .await
    };
    assert_eq!(changed().await, Ok("ok".to_owned()));
    let asked = on.heard("session/prompt");
    let session = on.begun().first().cloned().unwrap_or_default();
    assert!(asked.len() == 2 && asked.iter().all(|one| one.contains(&session)));
    talks.leave();
    assert!(changed().await.is_err());
}

#[tokio::test]
async fn a_session_begun_by_a_localixd_that_hangs_since_is_passed_over() {
    let on = Stand::new("");
    let talks = talks(&on);
    warmed(&talks, Use::Quick).await;
    // The old one answers no more, and one that does is in its place.
    on.hangs();
    assert_eq!(asks(&talks, "one").await, Ok("ok".to_owned()));
}

#[tokio::test]
async fn an_agent_that_looked_and_said_nothing_answers_without_looking() {
    for (place, came) in [(project(), true), (place(Use::Looks), false)] {
        let on = Stand::new("mute");
        let said = at(&talks(&on), place, "one").await;
        assert_eq!(said.is_ok(), came);
        let again = on.heard("Look nothing more up");
        assert_eq!(!again.is_empty(), came, "in the same session");
    }
}

#[tokio::test]
async fn looking_has_an_end_and_an_answer_comes_after_it() {
    let on = Stand::new("waits");
    let talks = talks(&on);
    let then = async {
        until(|| !on.heard("session/cancel").is_empty()).await;
        on.is("");
    };
    let (said, ()) = tokio::join!(at(&talks, project(), "one"), then);
    assert_eq!(said, Ok("ok".to_owned()));
}
