//! One idea and its file: what is known of it on top, its name, the thought, and where it was seen.

use std::fmt::Write as _;

/// A word of the file's top, one of a few.
macro_rules! words {
    ($(#[$of:meta])* $name:ident { $($(#[$one:meta])* $each:ident = $word:literal),+ $(,)? }) => {
        $(#[$of])*
        #[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
        pub enum $name { $($(#[$one])* $each),+ }

        impl $name {
            /// All of them, in their order.
            pub const ALL: &[Self] = &[$(Self::$each),+];

            /// It, as the file has it.
            #[must_use]
            pub fn word(self) -> &'static str {
                match self { $(Self::$each => $word),+ }
            }

            /// The one this word is of, however it is written.
            #[must_use]
            pub fn of(word: &str) -> Option<Self> {
                let word = word.trim();
                Self::ALL.iter().copied().find(|one| one.word().eq_ignore_ascii_case(word))
            }
        }
    };
}

words! {
    /// What an idea is about, whatever the project is.
    Category {
        /// Something people cannot do yet.
        Feature = "feature",
        /// Something that hurts them.
        Problem = "problem",
        /// Something that is there and could be better or surer.
        Quality = "quality",
        /// A number worth having, or a comparison.
        Measure = "measure",
        /// How the project is told of and found.
        Growth = "growth",
        /// A question to find out about first.
        Research = "research",
    }
}

words! {
    /// How soon. An agent's own word is at most [`Priority::P1`]: what comes before all else a person says.
    Priority {
        /// Before all else.
        P0 = "P0",
        /// Next: many ask for it, or it stops them.
        P1 = "P1",
        /// Of clear use.
        P2 = "P2",
        /// Perhaps.
        P3 = "P3",
    }
}

words! {
    /// What was made of it.
    Status {
        /// Nobody has looked at it.
        New = "new",
        /// It is in the project's plan.
        Taken = "taken",
        /// It is there.
        Done = "done",
        /// It will not be.
        Dropped = "dropped",
    }
}

impl Priority {
    /// One higher, and never before all else by itself.
    pub(crate) fn higher(self) -> Self {
        match self {
            Self::P0 => Self::P0,
            Self::P1 | Self::P2 => Self::P1,
            Self::P3 => Self::P2,
        }
    }
}

/// Where an idea was met.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Seen {
    /// The day, as 2026-12-27.
    pub date: String,
    /// The site, or the app.
    pub place: String,
    /// Who said what, in a sentence.
    pub about: String,
    /// The page's address.
    pub page: String,
}

/// An idea.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Entry {
    /// The day it came, as 2026-12-27.
    pub date: String,
    /// What it is about.
    pub category: Category,
    /// The part of the project it is for, by the project's own word; empty: all of it.
    pub area: String,
    /// How soon.
    pub priority: Priority,
    /// What was made of it.
    pub status: Status,
    /// Its name, a few words.
    pub title: String,
    /// The thought, and why it is worth it. A person may write on here.
    pub thought: String,
    /// Where it was met, the first first.
    pub seen: Vec<Seen>,
}

const TOP: &str = "---";
const SEEN: &str = "\n## Seen\n";

impl Entry {
    /// The whole file.
    pub(crate) fn text(&self) -> String {
        let mut text = format!(
            "{TOP}\ndate: {}\ncategory: {}\narea: {}\npriority: {}\nstatus: {}\n{TOP}\n\n# {}\n\n{}\n",
            flat(&self.date),
            self.category.word(),
            flat(&self.area),
            self.priority.word(),
            self.status.word(),
            flat(&self.title),
            self.thought.trim(),
        );
        if !self.seen.is_empty() {
            text.push_str(SEEN);
            text.push('\n');
            for one in &self.seen {
                // Writing to a string does not fail.
                let _ = writeln!(text, "- {}", one.line());
            }
        }
        text
    }

    /// The idea of a file; none, where it is none.
    pub(crate) fn read(text: &str) -> Option<Self> {
        let (top, body) = text.strip_prefix(TOP)?.split_once(&format!("\n{TOP}\n"))?;
        let said = |name: &str| {
            let mut lines = top.lines().filter_map(|line| line.split_once(':'));
            lines
                .find(|(each, _)| each.trim() == name)
                .map(|(_, said)| said.trim())
        };
        let (body, seen) = body.split_once(SEEN).unwrap_or((body, ""));
        let (title, thought) = body
            .trim()
            .strip_prefix("# ")?
            .split_once('\n')
            .unwrap_or((body.trim(), ""));
        Some(Self {
            date: said("date").filter(|date| is_date(date))?.to_owned(),
            // A word of the person's own is no reason to lose the idea.
            category: said("category")
                .and_then(Category::of)
                .unwrap_or(Category::Research),
            area: said("area").unwrap_or_default().to_owned(),
            priority: said("priority")
                .and_then(Priority::of)
                .unwrap_or(Priority::P3),
            status: said("status").and_then(Status::of).unwrap_or(Status::New),
            title: title.trim_start_matches("# ").trim().to_owned(),
            thought: thought.trim().to_owned(),
            seen: seen
                .lines()
                .filter_map(|line| Seen::read(line.trim()))
                .collect(),
        })
    }
}

impl Seen {
    /// `2026-12-27, a.example: Ana asks for it <https://a.example/1>`.
    fn line(&self) -> String {
        let mut line = format!(
            "{}, {}",
            flat(&self.date),
            flat(&self.place).replace(':', " ")
        );
        if !self.about.is_empty() {
            line = line + ": " + &flat(&self.about).replace(['<', '>'], " ");
        }
        // Only an address a browser opens, and one that ends where it says.
        let page = self.page.trim();
        if page.starts_with("http")
            && !page.contains(|one: char| one.is_whitespace() || "<>".contains(one))
        {
            line = line + " <" + page + ">";
        }
        line
    }

    fn read(line: &str) -> Option<Self> {
        let (date, rest) = line.strip_prefix("- ")?.split_once(", ")?;
        let (rest, page) = match rest
            .strip_suffix('>')
            .and_then(|rest| rest.rsplit_once(" <"))
        {
            Some((rest, page)) => (rest, page),
            None => (rest, ""),
        };
        let (place, about) = rest.split_once(": ").unwrap_or((rest, ""));
        let own = str::to_owned;
        Some(Self {
            date: own(date),
            place: own(place),
            about: own(about),
            page: own(page),
        })
    }
}

/// One line, whatever it was.
pub(crate) fn flat(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// A day as 2026-12-27: it is part of a file's name, so nothing else is taken for one.
pub(crate) fn is_date(date: &str) -> bool {
    let is = |(at, one): (usize, char)| {
        if at == 4 || at == 7 {
            one == '-'
        } else {
            one.is_ascii_digit()
        }
    };
    date.len() == 10 && date.chars().enumerate().all(is)
}

/// The title as a file's name: its letters and digits, in any script, a few words of them.
pub(crate) fn slug(title: &str) -> String {
    const LONGEST: usize = 48;
    let mut name = String::new();
    for word in title
        .to_lowercase()
        .split(|one: char| !one.is_alphanumeric())
    {
        let longer = name.chars().count() + word.chars().count();
        if word.is_empty() || !name.is_empty() && longer > LONGEST {
            continue;
        }
        if !name.is_empty() {
            name.push('-');
        }
        name.extend(word.chars().take(LONGEST));
    }
    if name.is_empty() {
        "idea".to_owned()
    } else {
        name
    }
}
