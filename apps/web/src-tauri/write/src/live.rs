//! A session that is open: the connection it is on, and how it is asked, stopped and found to be gone.

use localixd_sdk::{Localixd, NoAnswer, Picture, Question, Talk, Told, last_model};
use tokio::sync::watch;

use crate::contract::{Kind, Problem};
use crate::daemon::Daemon;
use crate::limits::{LOOKS, PATIENCE, STARTS, STOPS};
use crate::place::Place;

/// Says that the question is to be given up.
pub(crate) type Stop = watch::Receiver<bool>;

/// Why a question came to nothing, and what is left of its session.
pub(crate) enum Lost {
    /// The session is good for the next question.
    Answer(Problem),
    /// It is not: the agent did not stop, or did more than it may.
    Session(Problem),
    /// The connection was gone, or the session at its other end: another may be asked the same.
    Gone(Problem),
}

impl From<Lost> for Problem {
    fn from(lost: Lost) -> Self {
        match lost {
            Lost::Answer(why) | Lost::Session(why) | Lost::Gone(why) => why,
        }
    }
}

/// Dropped, it ends its session and the program its connection goes through.
pub(crate) struct Live {
    daemon: Localixd,
    talk: Talk,
    place: Place,
    /// The model it is with.
    model: Option<String>,
}

impl Live {
    /// Begins one, with nothing asked in it yet.
    pub(crate) async fn begin(daemon: &Daemon, place: &Place) -> Result<Self, Problem> {
        let mut open = daemon.open().await?;
        let model = match &place.model {
            None => {
                let last = last_model(&mut open.connection).await;
                last.map_err(|why| Problem::of(&why))?
            }
            named => named.clone(),
        };
        let about = about(place, model.clone());
        let talk = Talk::begin(&mut open.connection, &about).await?;
        Ok(Self {
            daemon: open,
            talk,
            place: place.clone(),
            model,
        })
    }

    /// Whether it stands, and is still with the model that is wanted.
    pub(crate) async fn fits(&mut self, place: &Place) -> bool {
        // Work even where the model is named: it tells a connection that is gone.
        let last = last_model(&mut self.daemon.connection).await;
        let wanted = |last| place.model.clone().or(last);
        self.place == *place && last.is_ok_and(|last| wanted(last) == self.model)
    }

    /// Asks. A `quiet` question is answered from what the agent has before it: it is stopped as it reaches for
    /// more, which the words of a window may have led it to.
    pub(crate) async fn ask(
        &mut self,
        text: String,
        pictures: Vec<Picture>,
        quiet: bool,
        stop: Stop,
        mut hear: impl FnMut(Told<'_>),
    ) -> Result<String, Lost> {
        let patience = if quiet { PATIENCE } else { LOOKS };
        let (mut stopping, mut stopped) = (stop.clone(), stop);
        // Out of patience the agent is stopped too, and not left answering nobody.
        let end = tokio::time::Instant::now() + patience;
        let reached = watch::Sender::new(false);
        let (mut reaching, mut has_reached) = (reached.subscribe(), reached.subscribe());
        let until = async |stop: &mut Stop, reached: &mut Stop, end| {
            tokio::select! {
                () = on_stop(stop) => {}
                () = on_stop(reached) => {}
                () = tokio::time::sleep_until(end) => {}
            }
        };
        let asked = self.talk.ask(
            &mut self.daemon.connection,
            text,
            pictures,
            until(&mut stopping, &mut reaching, end),
            |told| {
                if quiet && matches!(told, Told::Does(_)) {
                    reached.send_replace(true);
                } else {
                    hear(told);
                }
            },
        );
        let late = || Problem::new(Kind::Late, "The model did not answer in time");
        let came = tokio::select! {
            came = asked => came,
            () = async { until(&mut stopped, &mut has_reached, end).await; tokio::time::sleep(STOPS).await; } => {
                let given_up = *stopped.borrow();
                return Err(Lost::Session(if given_up { Problem::stopped() } else { late() }));
            }
        };
        if *reached.borrow() {
            return Err(Lost::Answer(NoAnswer::Reached.into()));
        }
        came.map_err(|why| match why {
            NoAnswer::Nothing(_) if *stopped.borrow() => Lost::Answer(Problem::stopped()),
            NoAnswer::Nothing(_) if tokio::time::Instant::now() >= end => Lost::Answer(late()),
            why @ NoAnswer::Nothing(_) => Lost::Answer(why.into()),
            why @ NoAnswer::Failed(_) => Lost::Gone(why.into()),
            why => Lost::Session(why.into()),
        })
    }
}

/// What `work` comes to, unless it is given up, or takes longer than anybody waits: nothing under it says how
/// long a daemon or an agent may take to start.
pub(crate) async fn unless<T>(
    stop: &mut Stop,
    work: impl Future<Output = Result<T, Problem>>,
) -> Result<T, Problem> {
    tokio::select! {
        biased;
        () = on_stop(stop) => Err(Problem::stopped()),
        came = soon(work) => came,
    }
}

/// The same for what nobody gives up: a localixd that hangs holds nothing for good.
pub(crate) async fn soon<T>(work: impl Future<Output = Result<T, Problem>>) -> Result<T, Problem> {
    let came = tokio::time::timeout(STARTS, work).await;
    came.unwrap_or_else(|_| Err(Problem::new(Kind::Late, "The agent did not start in time")))
}

/// Waits for the question to be given up; for ever, where nobody can any more.
async fn on_stop(stop: &mut Stop) {
    if stop.wait_for(|stop| *stop).await.is_err() {
        std::future::pending::<()>().await;
    }
}

fn about(place: &Place, model: Option<String>) -> Question {
    Question {
        folder: place.folder.clone(),
        model,
        looks: place.looks,
        briefly: true,
        thinks: place.thinks.clone(),
        ..Question::default()
    }
}
