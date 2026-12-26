//! What a shell says and hears: the values of the crate's face, as the page reads and writes them in JSON.

use serde::{Deserialize, Serialize};

use crate::diff::Piece;

/// What is open in the window: every question is asked there and so.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Now {
    /// The project's folder on this computer; none, there is none here.
    pub project: Option<String>,
    /// The model of the open chat, by the id localixd has for it, which begins with its agent's (`codex/…`); none, the
    /// one used last.
    pub model: Option<String>,
    /// How long that model thinks, by its own name for it; none, as briefly as it can. Corrections and translations are
    /// brief whatever stands here.
    pub thinks: Option<String>,
}

/// What is wanted of a text.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Work {
    /// It is put right.
    Correct,
    /// It is translated.
    Translate {
        /// The language's name in English, as the model is told.
        into: String,
    },
    /// Ways to go on after it.
    Continue,
    /// Replies to the window in the picture, where nothing is typed yet or in the place of what is.
    Reply,
}

/// What is heard of a question: any number of the first three, then exactly one of the others.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Event {
    /// All of a translation so far.
    Part {
        /// It.
        text: String,
    },
    /// The replies, or the ways to go on, that are whole by now.
    Replies {
        /// They.
        replies: Vec<String>,
    },
    /// What the agent does before it answers, in its own words.
    Does {
        /// It.
        what: String,
    },
    /// The text put right.
    Corrected {
        /// Of these the text is made. Where nothing was to be put right none is another than was typed.
        pieces: Vec<Piece>,
    },
    /// The text translated.
    Translated {
        /// It.
        text: String,
    },
    /// The replies; to [`Work::Continue`], each only what comes after the text, with the space it begins with.
    Replied {
        /// They.
        replies: Vec<String>,
    },
    /// There is no answer.
    Problem {
        /// Why, in words for a person.
        why: String,
        /// localixd is what is wrong: it is not there, or too old.
        localixd: bool,
    },
}

/// Why a question came to nothing.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Problem {
    pub(crate) kind: Kind,
    /// In words for a person.
    pub(crate) why: String,
}

/// What can be done about it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Kind {
    /// localixd is to be installed.
    Install,
    /// localixd is to be replaced by a newer one.
    Update,
    /// There is no agent to answer.
    Agent,
    /// What was asked about is no more.
    Gone,
    /// It took longer than anybody waits.
    Late,
    /// It was given up.
    Stopped,
    Other,
}

impl Problem {
    pub(crate) fn of(why: &impl ToString) -> Self {
        Self::new(Kind::Other, &why.to_string())
    }

    pub(crate) fn new(kind: Kind, why: &str) -> Self {
        Self {
            kind,
            why: why.to_owned(),
        }
    }

    /// The question was given up: by the person, by the next one, or as the feature was turned off.
    pub(crate) fn stopped() -> Self {
        Self::new(Kind::Stopped, "The question was stopped")
    }

    pub(crate) fn gone() -> Self {
        Self::new(Kind::Gone, "That answer is gone: ask again")
    }
}

impl From<Problem> for Event {
    fn from(problem: Problem) -> Self {
        Self::Problem {
            localixd: matches!(problem.kind, Kind::Install | Kind::Update),
            why: problem.why,
        }
    }
}

#[cfg(test)]
mod tests {
    use serde_json::{from_value, json, to_value};

    use super::{Event, Kind, Now, Piece, Problem, Work};

    #[test]
    fn a_question_is_read_as_the_page_writes_it() {
        let work = |value| from_value::<Work>(value).ok();
        assert_eq!(work(json!({"kind": "correct"})), Some(Work::Correct));
        assert_eq!(work(json!({"kind": "continue"})), Some(Work::Continue));
        assert_eq!(work(json!({"kind": "reply"})), Some(Work::Reply));
        let into = "Greek".to_owned();
        assert_eq!(
            work(json!({"kind": "translate", "into": "Greek"})),
            Some(Work::Translate { into })
        );
        let now = from_value::<Now>(json!({"project": "/a", "model": null})).ok();
        let project = Some("/a".to_owned());
        assert_eq!(
            now,
            Some(Now {
                project,
                ..Now::default()
            })
        );
    }

    #[test]
    fn what_is_heard_is_written_as_the_page_reads_it() {
        let pieces = vec![Piece {
            typed: "helo".to_owned(),
            put: "hello".to_owned(),
        }];
        let told = |event: Event| to_value(event).ok();
        assert_eq!(
            told(Event::Corrected { pieces }),
            Some(json!({"kind": "corrected", "pieces": [{"typed": "helo", "put": "hello"}]}))
        );
        assert_eq!(
            told(Problem::new(Kind::Update, "old").into()),
            Some(json!({"kind": "problem", "why": "old", "localixd": true}))
        );
        assert_eq!(
            told(Problem::stopped().into()),
            Some(json!({"kind": "problem", "why": "The question was stopped", "localixd": false}))
        );
    }
}
