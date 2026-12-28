//! The names of what the project has, told to the agent with a text that may need its facts: a name says at once which file
//! to open, where a search by the words of a chat in another language finds nothing. No file is opened.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::mpsc;
use std::time::{Duration, Instant};

/// As many as are read at a glance; the agent can look for more itself.
const MOST: usize = 60;
const DEEP: usize = 3;
/// A project may be a whole disk: what is found by then is told.
const TIME: Duration = Duration::from_millis(150);
/// What a person writes facts down in, before all else.
const WRITTEN: [&str; 9] = [
    "md", "mdx", "txt", "rtf", "csv", "pdf", "doc", "docx", "xlsx",
];
/// Folders of what is made or fetched.
const MADE: [&str; 8] = [
    "node_modules",
    "target",
    "dist",
    "build",
    "out",
    "vendor",
    "Library",
    "__pycache__",
];

/// Of `project`, from the top down, what is written for people first. None of a home folder: it is no project, and the
/// system asks the person about each of their own folders in it.
#[tauri::command]
pub(crate) async fn anywhere_files(project: PathBuf) -> Vec<String> {
    if std::env::home_dir().is_some_and(|home| home.starts_with(&project)) {
        return Vec::new();
    }
    let until = Instant::now() + TIME;
    let (tell, told) = mpsc::channel();
    let look = move || drop(tell.send(names(&project, || Instant::now() < until)));
    // A folder the system asks the person about is not waited for: the message goes without the names.
    let wait = move || {
        std::thread::spawn(look);
        told.recv_timeout(2 * TIME).unwrap_or_default()
    };
    tauri::async_runtime::spawn_blocking(wait)
        .await
        .unwrap_or_default()
}

fn names(project: &Path, goes_on: impl Fn() -> bool) -> Vec<String> {
    let (mut written, mut others) = (Vec::new(), Vec::new());
    let mut folders = VecDeque::from([(project.to_path_buf(), 1)]);
    while let Some((folder, deep)) = folders.pop_front() {
        if written.len() >= MOST || !goes_on() {
            break;
        }
        // One that may not be read has nothing to tell.
        let Ok(entries) = std::fs::read_dir(&folder) else {
            continue;
        };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(std::fs::DirEntry::file_name);
        for entry in entries {
            let (path, name) = (entry.path(), entry.file_name());
            let name = name.to_string_lossy();
            let kind = entry.file_type();
            if name.starts_with('.') || MADE.contains(&&*name) {
                continue;
            }
            if kind.as_ref().is_ok_and(std::fs::FileType::is_dir) {
                if deep < DEEP {
                    folders.push_back((path, deep + 1));
                }
            } else if kind.is_ok_and(|kind| kind.is_file()) {
                let list = if is_written(&path) {
                    &mut written
                } else {
                    &mut others
                };
                if let Ok(inner) = path.strip_prefix(project) {
                    list.push(inner.to_string_lossy().into_owned());
                }
            }
        }
    }
    written.extend(others);
    written.truncate(MOST);
    written
}

fn is_written(path: &Path) -> bool {
    path.extension()
        .and_then(|kind| kind.to_str())
        .is_some_and(|kind| WRITTEN.contains(&kind.to_ascii_lowercase().as_str()))
}

#[cfg(test)]
mod tests {
    use super::{MOST, names};
    use std::fs;
    use std::path::PathBuf;

    fn project(name: &str, files: &[&str]) -> PathBuf {
        let root = std::env::temp_dir().join(format!("lx-files-{name}-{}", std::process::id()));
        for file in files {
            let path = root.join(file);
            assert!(fs::create_dir_all(path.parent().unwrap_or(&root)).is_ok());
            assert!(fs::write(path, "").is_ok());
        }
        root
    }

    #[test]
    fn what_is_written_comes_first_and_what_is_made_never() {
        let root = project(
            "order",
            &[
                "main.ts",
                "prices.md",
                "docs/terms.PDF",
                ".env",
                "node_modules/a/README.md",
                "a/b/c/too-deep.md",
            ],
        );
        assert_eq!(
            names(&root, || true),
            ["prices.md", "docs/terms.PDF", "main.ts"]
        );
        assert!(names(&root, || false).is_empty());
        assert!(fs::remove_dir_all(root).is_ok());
    }

    #[test]
    fn a_large_one_is_told_in_part_and_a_missing_one_not_at_all() {
        let many: Vec<String> = (0..90).map(|at| format!("n{at:02}.txt")).collect();
        let many: Vec<&str> = many.iter().map(String::as_str).collect();
        let root = project("large", &many);
        assert_eq!(names(&root, || true).len(), MOST);
        assert!(fs::remove_dir_all(&root).is_ok());
        assert!(names(&root, || true).is_empty());
    }
}
