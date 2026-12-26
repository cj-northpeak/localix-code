//! A question put to the agent and its answer told as it comes: which words go to it, and what of what it says is an
//! answer.

use std::sync::Arc;

use localixd_sdk::{Picture, Told};

use crate::contract::{Event, Problem, Work};
use crate::diff::pieces;
use crate::live::Stop;
use crate::place::Place;
use crate::talks::{Held, Talks};
use crate::words;

/// Who hears of a question. It is told its end once, whatever becomes of the question: dropped before, it is told that
/// the question was stopped.
pub(crate) struct Heard {
    tell: Box<dyn Fn(Event) + Send + Sync>,
    over: bool,
}

impl Heard {
    pub(crate) fn by(tell: impl Fn(Event) + Send + Sync + 'static) -> Self {
        Self {
            tell: Box::new(tell),
            over: false,
        }
    }

    pub(crate) fn end(mut self, came: Result<Event, Problem>) {
        self.over = true;
        (self.tell)(came.unwrap_or_else(Event::from));
    }
}

impl Drop for Heard {
    fn drop(&mut self) {
        if !self.over {
            (self.tell)(Problem::stopped().into());
        }
    }
}

/// What is asked, and of which text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct About {
    pub(crate) work: Work,
    pub(crate) text: String,
}

/// A question under way: how it is given up, and who hears of it.
pub(crate) struct Question {
    pub(crate) talks: Arc<Talks>,
    pub(crate) about: About,
    pub(crate) stop: Stop,
    pub(crate) heard: Heard,
}

impl Question {
    /// Asks it at `place`, in a session of its own: what was seen in another window is no part of it. That stays in
    /// `slot`. Only a reply takes the picture.
    pub(crate) async fn ask(self, slot: Held, place: Place, picture: Option<Vec<u8>>) {
        let came = self.asked(slot, place, picture).await;
        self.heard.end(came);
    }

    async fn asked(
        &self,
        slot: Held,
        place: Place,
        picture: Option<Vec<u8>>,
    ) -> Result<Event, Problem> {
        let (text, looks) = (&self.about.text, place.looks);
        let mut pictures: Vec<Picture> = Vec::new();
        let asked = match &self.about.work {
            Work::Correct => words::correction(text),
            Work::Translate { into } => words::translation(text, into),
            Work::Continue => words::continuation(text, looks),
            Work::Reply => {
                // The model would only say that it sees nothing.
                let unseen = || Problem::of(&"This window cannot be seen");
                pictures.push(crate::daemon::picture(&picture.ok_or_else(unseen)?));
                words::suggestion(text, looks)
            }
        };
        let hear = self.hears(looks);
        let asked = (asked, pictures);
        let said = self
            .talks
            .once(slot, place, asked, self.stop.clone(), hear)
            .await?;
        given(&self.about, &said)
    }

    /// Asks for the last answer another way, in the session that gave it.
    pub(crate) async fn change(self, wish: &str) {
        let lines = matches!(self.about.work, Work::Continue | Work::Reply);
        let (wish, hear) = (words::change(wish, lines), self.hears(false));
        let said = self
            .talks
            .change(&self.about.work, wish, self.stop.clone(), hear)
            .await;
        let came = said.and_then(|said| given(&self.about, &said));
        self.heard.end(came);
    }

    /// Tells what of an answer so far can be shown: all of a translation, and the replies that are whole.
    fn hears(&self, looks: bool) -> impl FnMut(Told<'_>) + use<'_> {
        let translates = matches!(self.about.work, Work::Translate { .. });
        let lines = matches!(self.about.work, Work::Continue | Work::Reply);
        let mut shown = 0;
        move |told| match told {
            // A mark the model has begun to repeat is no part of a translation.
            Told::Said(far) if translates && !far.trim_start().starts_with('<') => {
                (self.heard.tell)(Event::Part {
                    text: far.to_owned(),
                });
            }
            // Before it looks an agent may say what it is about to do: no reply.
            Told::Said(far) if lines && !looks => {
                let found = words::replies(far, false);
                if found.len() > shown && !words::blind(&found) {
                    shown = found.len();
                    let replies = shaped(&self.about, &found);
                    (self.heard.tell)(Event::Replies { replies });
                }
            }
            Told::Does(what) if lines => (self.heard.tell)(Event::Does {
                what: what.to_owned(),
            }),
            _ => {}
        }
    }
}

/// What the agent `said` to it, taken apart.
fn given(about: &About, said: &str) -> Result<Event, Problem> {
    let bare = || something(words::bare(said, &about.text));
    match &about.work {
        Work::Correct => Ok(Event::Corrected {
            pieces: pieces(&about.text, &bare()?),
        }),
        Work::Translate { .. } => Ok(Event::Translated { text: bare()? }),
        Work::Continue | Work::Reply => {
            let found = words::replies(said, true);
            if about.work == Work::Reply && words::blind(&found) {
                let blind = "This model does not see pictures: open a chat with another";
                return Err(Problem::of(&blind));
            }
            something(&found.concat())?;
            Ok(Event::Replied {
                replies: shaped(about, &found),
            })
        }
    }
}

/// Nothing said is no answer: the card would wait for it, or offer to take the whole text away.
fn something(said: &str) -> Result<String, Problem> {
    if said.trim().is_empty() {
        return Err(Problem::of(&"The model gave no answer"));
    }
    Ok(said.to_owned())
}

/// The replies as they are put in: what goes on after a text begins as it has to there.
fn shaped(about: &About, all: &[&str]) -> Vec<String> {
    let one = |one: &&str| match about.work {
        Work::Continue => words::goes_on(&about.text, one),
        _ => (*one).to_owned(),
    };
    all.iter().map(one).collect()
}
