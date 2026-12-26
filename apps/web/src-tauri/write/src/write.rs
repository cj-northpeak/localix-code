//! The crate as a shell has it: what is open, a question about a text, and what is heard of it. One question at a time:
//! a new one gives the last one up.

use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use tokio::runtime::Handle;
use tokio::sync::watch;
use tokio::task::JoinSet;

use crate::answer::{About, Heard, Question};
use crate::contract::{Event, Now, Problem, Work};
use crate::daemon::Daemon;
use crate::limits::RESTS;
use crate::live::Stop;
use crate::place::Place;
use crate::talks::Talks;
use crate::task::Task;

/// The feature while it is on. Making it starts nothing: the first session is begun as it is told what is open, or
/// asked. Dropping it ends everything it began, sessions, tasks and the programs their connections go through, and a
/// question under way is told that it was stopped.
pub struct Write {
    runtime: Handle,
    talks: Arc<Talks>,
    /// The empty folder an agent is asked in where there is no project, or no need of one: nothing to read.
    empty: String,
    state: Mutex<State>,
}

#[derive(Default)]
struct State {
    now: Option<Now>,
    /// Waits for what is open to rest, then begins the next sessions for it.
    rests: Option<Task<()>>,
    /// The text the card is for.
    text: Option<String>,
    /// Gives the question under way up.
    stop: Option<watch::Sender<bool>>,
    /// The questions: the one under way, and those given up whose agents have not stopped yet.
    questions: JoinSet<()>,
}

impl State {
    /// The question under way is given up, and `next` is under way.
    fn instead(&mut self, next: Option<watch::Sender<bool>>) {
        if let Some(last) = std::mem::replace(&mut self.stop, next) {
            last.send_replace(true);
        }
    }

    fn begin(&mut self) -> Stop {
        let (stop, stopped) = watch::channel(false);
        self.instead(Some(stop));
        stopped
    }

    fn spawn(&mut self, on: &Handle, question: impl Future<Output = ()> + Send + 'static) {
        // Those that are over are forgotten.
        while self.questions.try_join_next().is_some() {}
        self.questions.spawn_on(question, on);
    }
}

impl Write {
    /// `runtime` has its clock and its input and output on; `empty` is a folder that is there and holds nothing.
    #[must_use]
    pub fn new(runtime: Handle, daemon: Daemon, empty: PathBuf) -> Self {
        let empty = empty.into_os_string().into_string();
        Self {
            runtime,
            talks: Arc::new(Talks::by(daemon)),
            empty: empty.unwrap_or_else(|raw| raw.to_string_lossy().into_owned()),
            state: Mutex::default(),
        }
    }

    /// This is open from now: the next question is asked there. Its sessions are begun ahead once it has been so for a
    /// moment; the same told again changes nothing.
    pub fn now(&self, now: Now) {
        let mut state = self.state();
        if state.now.as_ref() == Some(&now) {
            return;
        }
        let places = [
            Place::quick(&now, &self.empty),
            Place::looks(&now, &self.empty),
        ];
        let talks = Arc::clone(&self.talks);
        let _on = self.runtime.enter();
        state.rests = Some(Task::new(async move {
            tokio::time::sleep(RESTS).await;
            for place in places {
                talks.warm(place);
            }
        }));
        state.now = Some(now);
    }

    /// Asks for `work` on `text`. `picture`, a JPEG of the window it is typed in, is for [`Work::Reply`], which is a
    /// problem without one. `heard` is told on a thread of the runtime's, and its end once.
    pub fn ask(
        &self,
        work: Work,
        text: String,
        picture: Option<Vec<u8>>,
        heard: impl Fn(Event) + Send + Sync + 'static,
    ) {
        let mut state = self.state();
        let now = state.now.clone().unwrap_or_default();
        let place = Place::of(&work, &now, &self.empty);
        let about = About { work, text };
        state.text = Some(about.text.clone());
        let question = Question {
            talks: Arc::clone(&self.talks),
            about,
            stop: state.begin(),
            heard: Heard::by(heard),
        };
        let slot = self.talks.slot(&question.about.work);
        state.spawn(&self.runtime, question.ask(slot, place, picture));
    }

    /// Asks for the last answer to `work` another way, as `wish` says or, where that is empty, just another.
    pub fn change(&self, work: Work, wish: String, heard: impl Fn(Event) + Send + Sync + 'static) {
        let mut state = self.state();
        let (stop, heard) = (state.begin(), Heard::by(heard));
        let Some(text) = state.text.clone() else {
            // Told outside of the lock: who hears it may call here.
            drop(state);
            return heard.end(Err(Problem::gone()));
        };
        let question = Question {
            talks: Arc::clone(&self.talks),
            about: About { work, text },
            stop,
            heard,
        };
        state.spawn(&self.runtime, async move { question.change(&wish).await });
    }

    /// The question under way is given up; the answer on the card may still be changed.
    pub fn stop(&self) {
        self.state().instead(None);
    }

    /// The card is closed: the text on it is forgotten too, here and with its agent.
    pub fn leave(&self) {
        let mut state = self.state();
        state.instead(None);
        state.text = None;
        self.talks.leave();
    }

    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

impl std::fmt::Debug for Write {
    /// Nothing of a text.
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Write").finish_non_exhaustive()
    }
}

#[cfg(all(test, unix))]
#[path = "write_tests.rs"]
mod tests;
