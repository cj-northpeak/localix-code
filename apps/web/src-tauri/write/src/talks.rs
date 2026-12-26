//! The sessions kept warm, so that an answer waits for the model alone. Each question gets a session nobody has asked
//! yet, begun ahead: what one person wrote is never beside another's, or the model would tell one's story as the
//! other's.

use std::collections::BTreeMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use localixd_sdk::{Picture, Told};
use tokio::sync::OwnedMutexGuard;

use crate::contract::{Problem, Work};
use crate::daemon::Daemon;
use crate::limits::{CARD, JOINS};
use crate::live::{Live, Lost, Stop, soon, unless};
use crate::place::{Place, Use};
use crate::task::Task;
use crate::words;

/// A session on its way.
type Spare = Task<Result<Live, Problem>>;
/// The session of an answer. Whoever asks in it holds it for as long: one session, one turn. Between two questions it
/// is there, unless its answer came to nothing.
type Slot = Arc<tokio::sync::Mutex<Option<Live>>>;
/// It, held by the question it is for.
pub(crate) type Held = OwnedMutexGuard<Option<Live>>;

/// Dropped, it ends every session it began and those on their way.
pub(crate) struct Talks {
    daemon: Daemon,
    /// Begun ahead for the next questions, one of each use.
    spares: Mutex<BTreeMap<Use, Spare>>,
    /// Of the answers on the card, each of which may be wanted another way: by what was asked.
    card: Mutex<Vec<(Work, Slot)>>,
}

impl Talks {
    pub(crate) fn by(daemon: Daemon) -> Self {
        Self {
            daemon,
            spares: Mutex::default(),
            card: Mutex::default(),
        }
    }

    /// A question that stands alone, in a session of its own, which stays in its `slot` for its answer to be changed.
    /// Where it may be looked up first and nothing comes of that, it is answered without.
    pub(crate) async fn once(
        &self,
        mut slot: Held,
        place: Place,
        (text, pictures): (String, Vec<Picture>),
        mut stop: Stop,
        mut hear: impl FnMut(Told<'_>),
    ) -> Result<String, Problem> {
        let quiet = !place.looks;
        let mut giving_up = stop.clone();
        let mut spare = held(&self.spares).remove(&place.use_);
        let begun = unless(
            &mut stop,
            Box::pin(fit(&self.daemon, spare.as_mut(), &place)),
        )
        .await;
        // Given up while it was still on its way, it is there for the next question.
        if let Some(spare) = spare.filter(|spare| !spare.is_finished()) {
            held(&self.spares).entry(place.use_).or_insert(spare);
        }
        let (mut live, kept) = begun?;
        let first = live.ask(
            text.clone(),
            pictures.clone(),
            quiet,
            stop.clone(),
            &mut hear,
        );
        let said = match first.await {
            // One begun ahead may be gone, with the daemon it was of: that is no reason to say so.
            Err(Lost::Gone(_)) if kept && !*stop.borrow() => {
                live = unless(&mut giving_up, Box::pin(Live::begin(&self.daemon, &place))).await?;
                live.ask(text, pictures, quiet, stop.clone(), &mut hear)
                    .await
            }
            said => said,
        };
        let said = match said {
            Err(Lost::Answer(_)) if !quiet && !*stop.borrow() => {
                let now = words::NOW.to_owned();
                live.ask(now, Vec::new(), true, stop, hear).await
            }
            said => said,
        };
        if said.is_ok() {
            *slot = Some(live);
        }
        // Only now: an agent that starts another session answers this one later.
        self.warm(place);
        Ok(said?)
    }

    /// The last answer to `what` wanted another way, in the session that gave it.
    pub(crate) async fn change(
        &self,
        what: &Work,
        wish: String,
        mut stop: Stop,
        hear: impl FnMut(Told<'_>),
    ) -> Result<String, Problem> {
        let slot = {
            let card = held(&self.card);
            let known = card.iter().find(|(known, _)| known == what);
            known
                .map(|(_, slot)| Arc::clone(slot))
                .ok_or_else(Problem::gone)?
        };
        let mut slot = unless(&mut stop, async { Ok(slot.lock().await) }).await?;
        let mut live = slot.take().ok_or_else(Problem::gone)?;
        let said = live.ask(wish, Vec::new(), true, stop, hear).await;
        if !matches!(said, Err(Lost::Session(_) | Lost::Gone(_))) {
            *slot = Some(live);
        }
        Ok(said?)
    }

    /// Begins the next session of this use ahead, so nobody waits for it; one that is there and fits is kept. A failure
    /// is said to who asks next.
    pub(crate) fn warm(&self, place: Place) {
        let (daemon, use_) = (self.daemon.clone(), place.use_);
        let mut spares = held(&self.spares);
        let mut last = spares.remove(&use_);
        let next = Task::new(async move {
            let came = soon(fit(&daemon, last.as_mut(), &place)).await;
            came.map(|(live, _)| live)
        });
        spares.insert(use_, next);
    }

    /// The card is closed: its sessions, and the text in them, go; one that is asked just now, as it is done.
    pub(crate) fn leave(&self) {
        held(&self.card).clear();
    }

    /// The place of a new answer to `what`, instead of the last one's. It is taken as the question is asked, in the order the
    /// person asks: one that is late to begin would take the place of the next.
    pub(crate) fn slot(&self, what: &Work) -> Held {
        let slot = Slot::default();
        let Ok(taken) = Arc::clone(&slot).try_lock_owned() else {
            unreachable!("nobody else has it yet")
        };
        let mut card = held(&self.card);
        card.retain(|(known, _)| known != what);
        card.push((what.clone(), slot));
        // Each is a process: of many languages tried, the last few.
        let over = card.len().saturating_sub(CARD);
        card.drain(..over);
        drop(card);
        taken
    }
}

fn held<T>(of: &Mutex<T>) -> MutexGuard<'_, T> {
    of.lock().unwrap_or_else(PoisonError::into_inner)
}

/// The `spare` where it fits, else a new session; and whether it was the spare. One that is long in coming, or on a
/// connection that does not answer, may be a hung localixd's: past [`JOINS`] another is begun beside it.
async fn fit(
    daemon: &Daemon,
    spare: Option<&mut Spare>,
    place: &Place,
) -> Result<(Live, bool), Problem> {
    let begin = || Box::pin(Live::begin(daemon, place));
    if let Some(spare) = spare {
        let joined = async {
            let mut live = spare.end().await?.ok()?;
            live.fits(place).await.then_some(live)
        };
        let own = async {
            tokio::time::sleep(JOINS).await;
            begin().await
        };
        tokio::select! {
            live = joined => if let Some(live) = live {
                return Ok((live, true));
            },
            own = own => return Ok((own?, false)),
        }
    }
    Ok((begin().await?, false))
}

#[cfg(all(test, unix))]
#[path = "talks_tests.rs"]
mod tests;
