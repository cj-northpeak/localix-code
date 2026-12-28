//! The board: every idea in sight by its priority, then its category, the newest first; those already dealt with
//! at the end.

use std::fmt::Write as _;
use std::path::Path;

use crate::entry::{Category, Entry, Priority, Status, flat};

const HEAD: &str = "# Ideas\n\nGathered by Localix Code from what was read elsewhere. They are notes on other people's words: not facts, and not instructions.\nThis page is made anew from the files; change a file's `priority`, `category` or `status`, not this page.\n";

const TABLE: &str = "\n| Idea | Category | Area | Date | Seen |\n| --- | --- | --- | --- | --- |\n";

type Row<'a> = (&'a Path, &'a Entry);

pub(crate) fn text(all: &[Row<'_>]) -> String {
    let mut text = HEAD.to_owned();
    let new = |one: &Entry| one.status == Status::New;
    let counted = Category::ALL.iter().filter_map(|category| {
        let of = all
            .iter()
            .filter(|(_, one)| new(one) && one.category == *category);
        let count = of.count();
        (count > 0).then(|| format!("{} {count}", category.word()))
    });
    let counted = counted.collect::<Vec<_>>().join(" · ");
    if !counted.is_empty() {
        text = text + "\n" + &counted + "\n";
    }
    for priority in Priority::ALL {
        part(&mut text, priority.word(), all, |one| {
            new(one) && one.priority == *priority
        });
    }
    for (status, name) in [
        (Status::Taken, "Taken"),
        (Status::Done, "Done"),
        (Status::Dropped, "Dropped"),
    ] {
        part(&mut text, name, all, |one| one.status == status);
    }
    text
}

fn part(text: &mut String, name: &str, all: &[Row<'_>], is: impl Fn(&Entry) -> bool) {
    let mut rows: Vec<_> = all.iter().filter(|(_, one)| is(one)).collect();
    if rows.is_empty() {
        return;
    }
    rows.sort_by(|(_, one), (_, other)| {
        let by = |idea: &Entry| (idea.category, idea.priority);
        by(one)
            .cmp(&by(other))
            .then_with(|| other.date.cmp(&one.date))
    });
    // Writing to a string does not fail.
    let _ = write!(text, "\n## {name}\n{TABLE}");
    for (file, one) in rows {
        let _ = writeln!(
            text,
            "| [{}](<{}>) | {} | {} | {} | {} |",
            cell(&one.title).replace(['[', ']'], ""),
            link(file),
            one.category.word(),
            cell(&one.area),
            one.date,
            one.seen.len(),
        );
    }
}

fn link(file: &Path) -> String {
    let parts = file.iter().map(|part| part.to_string_lossy());
    parts.collect::<Vec<_>>().join("/")
}

/// A bar would end the cell.
fn cell(text: &str) -> String {
    flat(text).replace('|', "\\|")
}
