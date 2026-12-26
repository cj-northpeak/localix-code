//! Where a question is asked, with which model, and whether its answer may be looked up first. Pure.

use crate::contract::{Now, Work};

/// What a session is for: one of each is begun ahead.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Use {
    /// What the person waits for in the middle of a line: from what the agent is given, as quick as it can.
    #[default]
    Quick,
    /// What is thought about as long as was chosen and, in a project, looked up there first.
    Looks,
}

/// Where a session is and with whom.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Place {
    pub(crate) use_: Use,
    /// The folder the agent is in.
    pub(crate) folder: String,
    /// The agent may read there first; else it answers from what it is given alone.
    pub(crate) looks: bool,
    /// The model named; none, the one chosen last in any of localixd's clients.
    pub(crate) model: Option<String>,
    /// How long it thinks; none, as briefly as it can.
    pub(crate) thinks: Option<String>,
}

impl Place {
    /// Where `work` is asked while `now` is open; `empty` is the folder of no project.
    pub(crate) fn of(work: &Work, now: &Now, empty: &str) -> Self {
        match work {
            Work::Correct | Work::Translate { .. } => Self::quick(now, empty),
            Work::Continue | Work::Reply => Self::looks(now, empty),
        }
    }

    pub(crate) fn quick(now: &Now, empty: &str) -> Self {
        Self {
            use_: Use::Quick,
            folder: empty.to_owned(),
            looks: false,
            model: named(now.model.as_ref()),
            thinks: None,
        }
    }

    pub(crate) fn looks(now: &Now, empty: &str) -> Self {
        let project = named(now.project.as_ref());
        Self {
            use_: Use::Looks,
            looks: project.is_some(),
            folder: project.unwrap_or_else(|| empty.to_owned()),
            model: named(now.model.as_ref()),
            thinks: named(now.thinks.as_ref()),
        }
    }
}

/// A name that says nothing is none.
fn named(name: Option<&String>) -> Option<String> {
    name.filter(|name| !name.is_empty()).cloned()
}

#[cfg(test)]
mod tests {
    use super::{Now, Place, Work};

    #[test]
    fn only_what_is_thought_about_is_asked_in_the_project() {
        let some = |name: &str| Some(name.to_owned());
        let open = Now {
            project: some("/work"),
            model: some("a/b"),
            thinks: some("high"),
        };
        let place = Place::of(&Work::Correct, &open, "/empty");
        assert_eq!((&*place.folder, place.looks), ("/empty", false));
        assert_eq!((place.model, place.thinks), (some("a/b"), None));
        for work in [Work::Continue, Work::Reply] {
            let place = Place::of(&work, &open, "/empty");
            assert_eq!((&*place.folder, place.looks), ("/work", true));
            assert_eq!(place.thinks, some("high"));
            let none = Now {
                project: some(""),
                ..Now::default()
            };
            let place = Place::of(&work, &none, "/empty");
            assert_eq!((&*place.folder, place.looks), ("/empty", false));
        }
    }
}
