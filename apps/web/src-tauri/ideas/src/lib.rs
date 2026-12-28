//! Ideas for a project, gathered while the person reads and answers in other apps. Each is a file of its own in the
//! project's folder of ideas (`2026-12/27-a-name.md`), with its date, category, priority and status on top, so a
//! person or an agent changes one and touches no other; `README.md` is the board over them, made anew each time.
//!
//! The app writes them, never the agent. They hold what other people said, so they are no facts of the project. One
//! that was had before is not written twice: where it was seen is added to the first, and what many ask for
//! rises by itself. Everything else in a file is the person's: only its places and its priority are ever changed.

mod alike;
mod board;
mod entry;

use std::fs;
use std::io::{Error, ErrorKind, Result, Write as _};
use std::path::{Path, PathBuf};

pub use entry::{Category, Entry, Priority, Seen, Status};

/// The folder of ideas of a project.
const IDEAS: &str = "ideas";
/// The board's file, in the folder of ideas.
const BOARD: &str = "README.md";
/// Seen in so many places an idea is one that many have.
const MANY: usize = 3;

/// What became of an idea.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Kept {
    /// It is in this file now.
    New(PathBuf),
    /// This one is the same: the place was added to it.
    Again(PathBuf),
}

/// Keeps `idea` in `folder` and makes the board anew. The folder is made where it is not there; what it is in is not,
/// as the project may have gone.
///
/// # Errors
///
/// When a file cannot be read or written, or the idea says nothing.
pub fn keep(folder: &Path, idea: &Entry) -> Result<Kept> {
    if idea.title.trim().is_empty() {
        return Err(Error::new(ErrorKind::InvalidInput, "an idea needs a name"));
    }
    if !entry::is_date(&idea.date) {
        return Err(Error::new(ErrorKind::InvalidInput, "an idea needs its day"));
    }
    if !folder.is_dir() {
        fs::create_dir(folder)?;
    }
    let all = read(folder)?;
    let same = all.iter().find(|(_, one)| alike::same(one, idea));
    let kept = if let Some((file, one)) = same {
        let mut one = one.clone();
        for seen in &idea.seen {
            if !one.seen.iter().any(|had| alike::same_place(had, seen)) {
                one.seen.push(seen.clone());
            }
        }
        // Once, as the place is added that makes them many: a person who lowers it after has the last word.
        let had = all.iter().find(|(each, _)| each == file);
        let before = had.map_or(0, |(_, one)| one.seen.len());
        if before < MANY && one.seen.len() >= MANY && one.status == Status::New {
            one.priority = one.priority.higher();
        }
        write(file, &one.text())?;
        Kept::Again(file.clone())
    } else {
        let file = place(folder, idea)?;
        write(&file, &idea.text())?;
        Kept::New(file)
    };
    board(folder)?;
    Ok(kept)
}

/// Where the ideas of `project` are: the nearest folder of ideas that has a board, in the project or in what it lies in,
/// up to the person's `home`; none there yet, one in the project itself.
#[must_use]
pub fn folder(project: &Path, home: Option<&Path>) -> PathBuf {
    (project.ancestors())
        .take_while(|at| Some(*at) != home)
        .map(|at| at.join(IDEAS))
        .find(|at| at.join(BOARD).is_file())
        .unwrap_or_else(|| project.join(IDEAS))
}

/// Takes an idea away that was just kept: only one that nobody has worked on, and met once.
///
/// # Errors
///
/// When it is no such idea, or a file cannot be read or removed.
pub fn undo(file: &Path) -> Result<()> {
    let folder = file.parent().and_then(Path::parent);
    let idea = Entry::read(&fs::read_to_string(file)?);
    let (Some(folder), Some(idea)) = (folder, idea) else {
        return Err(Error::new(ErrorKind::InvalidInput, "this is no idea"));
    };
    if idea.status != Status::New || idea.seen.len() > 1 {
        return Err(Error::new(ErrorKind::InvalidInput, "it is worked on"));
    }
    fs::remove_file(file)?;
    board(folder)
}

/// Makes the board of `folder` anew from its files: after one of them was changed by hand.
///
/// # Errors
///
/// When a file cannot be read or written.
pub fn board(folder: &Path) -> Result<()> {
    let all = read(folder)?;
    let rows: Vec<_> = (all.iter())
        .map(|(file, one)| (file.strip_prefix(folder).unwrap_or(file), one))
        .collect();
    write(&folder.join(BOARD), &board::text(&rows))
}

/// Every idea there is, by its file. A file that is none is somebody's own, and passed over.
fn read(folder: &Path) -> Result<Vec<(PathBuf, Entry)>> {
    let mut all = Vec::new();
    for month in fs::read_dir(folder)? {
        let month = month?.path();
        if !month.is_dir() {
            continue;
        }
        for file in fs::read_dir(month)? {
            let file = file?.path();
            if file.extension().is_some_and(|end| end == "md")
                && let Some(one) = Entry::read(&fs::read_to_string(&file)?)
            {
                all.push((file, one));
            }
        }
    }
    all.sort_by(|(one, _), (other, _)| one.cmp(other));
    Ok(all)
}

/// A file nobody has yet for `idea`, in the folder of its month.
fn place(folder: &Path, idea: &Entry) -> Result<PathBuf> {
    let (month, day) = idea.date.rsplit_once('-').unwrap_or_default();
    let month = folder.join(month);
    fs::create_dir_all(&month)?;
    let name = format!("{day}-{}", entry::slug(&idea.title));
    let mut file = month.join(format!("{name}.md"));
    let mut next = 2;
    while file.exists() {
        file = month.join(format!("{name}-{next}.md"));
        next += 1;
    }
    Ok(file)
}

/// Whole or not at all: a file half written would be an idea lost.
fn write(file: &Path, text: &str) -> Result<()> {
    let beside = file.with_extension("md.new");
    let mut open = fs::File::create(&beside)?;
    open.write_all(text.as_bytes())?;
    fs::rename(&beside, file)
}

#[cfg(test)]
mod tests;
