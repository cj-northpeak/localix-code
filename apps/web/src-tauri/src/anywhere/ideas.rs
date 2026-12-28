//! A thought for the project that the agent met in another app, kept in the project's folder of ideas (`localix_ideas`).

use std::path::{Path, PathBuf};

use localix_ideas::{Category, Entry, Kept, Priority, Seen, Status};
use serde::{Deserialize, Serialize};

/// An idea as the page has it (`idea.ts`).
#[derive(Debug, Deserialize)]
pub(crate) struct Idea {
    category: String,
    priority: String,
    area: String,
    title: String,
    thought: String,
    /// The person's day, as 2026-12-27.
    date: String,
    /// The site or the app it was met in, and the page's address where there is one.
    place: String,
    page: String,
}

/// Where it is now; `again`, it was there before.
#[derive(Debug, Serialize)]
pub(crate) struct Where {
    file: PathBuf,
    again: bool,
}

/// Keeps it for `project`: in the folder of ideas nearest to it, upwards, or in one of its own.
#[tauri::command]
pub(crate) async fn anywhere_keep(project: PathBuf, idea: Idea) -> Result<Where, String> {
    let folder = localix_ideas::folder(&project, std::env::home_dir().as_deref());
    let seen = Seen {
        date: idea.date.clone(),
        place: idea.place,
        about: String::new(),
        page: idea.page,
    };
    let entry = Entry {
        date: idea.date,
        category: Category::of(&idea.category).unwrap_or(Category::Research),
        area: idea.area,
        // An agent's word never goes before all else.
        priority: Priority::of(&idea.priority)
            .unwrap_or(Priority::P3)
            .max(Priority::P1),
        status: Status::New,
        title: idea.title,
        thought: idea.thought,
        seen: vec![seen],
    };
    let kept = localix_ideas::keep(&folder, &entry).map_err(|why| why.to_string())?;
    let (file, again) = match kept {
        Kept::New(file) => (file, false),
        Kept::Again(file) => (file, true),
    };
    Ok(Where { file, again })
}

/// The person does not want it: only a file that `anywhere_keep` has just made is asked for, and only a new idea goes.
#[tauri::command]
pub(crate) async fn anywhere_unkeep(file: PathBuf) -> Result<(), String> {
    localix_ideas::undo(Path::new(&file)).map_err(|why| why.to_string())
}
