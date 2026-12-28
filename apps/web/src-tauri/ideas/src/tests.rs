use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};

use super::{BOARD, Category, Entry, Kept, Priority, Seen, Status, board, folder, keep, undo};

struct Folder(PathBuf);

impl Folder {
    fn new() -> Self {
        static LAST: AtomicU32 = AtomicU32::new(0);
        let name = format!(
            "ideas-{}-{}",
            std::process::id(),
            LAST.fetch_add(1, Ordering::Relaxed)
        );
        let project = std::env::temp_dir().join(name);
        assert!(std::fs::create_dir_all(&project).is_ok());
        Self(project)
    }

    fn ideas(&self) -> PathBuf {
        self.0.join("ideas")
    }

    fn read(&self, file: &str) -> String {
        std::fs::read_to_string(self.ideas().join(file)).unwrap_or_default()
    }
}

impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn idea(title: &str, thought: &str, page: &str) -> Entry {
    Entry {
        date: "2026-12-27".to_owned(),
        category: Category::Feature,
        area: "app".to_owned(),
        priority: Priority::P2,
        status: Status::New,
        title: title.to_owned(),
        thought: thought.to_owned(),
        seen: vec![Seen {
            date: "2026-12-27".to_owned(),
            place: "a.example".to_owned(),
            about: "Ana: it is dark at night".to_owned(),
            page: page.to_owned(),
        }],
    }
}

fn dark(page: &str) -> Entry {
    idea(
        "Dark theme",
        "People read at night and ask for a dark theme.",
        page,
    )
}

#[test]
fn an_idea_is_a_file_by_its_day_and_comes_back_as_it_was() {
    let at = Folder::new();
    let one = dark("https://a.example/1");
    let file = at.ideas().join("2026-12/27-dark-theme.md");
    assert_eq!(keep(&at.ideas(), &one).ok(), Some(Kept::New(file)));
    let text = at.read("2026-12/27-dark-theme.md");
    assert!(
        text.contains("priority: P2\nstatus: new\n---\n\n# Dark theme\n"),
        "{text}"
    );
    assert!(
        text.ends_with("- 2026-12-27, a.example: Ana: it is dark at night <https://a.example/1>\n"),
        "{text}"
    );
    assert_eq!(Entry::read(&text), Some(one));
}

#[test]
fn the_same_idea_is_kept_once_and_rises_as_many_have_it() {
    let at = Folder::new();
    let put = |page| keep(&at.ideas(), &dark(page));
    assert!(matches!(put("https://a.example/1"), Ok(Kept::New(_))));
    assert!(matches!(put("https://a.example/1"), Ok(Kept::Again(_))));
    let text = at.read("2026-12/27-dark-theme.md");
    assert_eq!(text.matches("a.example/1").count(), 1, "one place is one");
    assert!(matches!(put("https://b.example/2"), Ok(Kept::Again(_))));
    assert!(at.read("2026-12/27-dark-theme.md").contains("priority: P2"));
    assert!(matches!(put("https://c.example/3"), Ok(Kept::Again(_))));
    assert!(at.read("2026-12/27-dark-theme.md").contains("priority: P1"));
    assert!(
        at.read(BOARD)
            .contains("| feature | app | 2026-12-27 | 3 |")
    );
}

#[test]
fn from_one_page_the_same_in_other_words_is_one_and_another_is_another() {
    let at = Folder::new();
    let page = "https://a.example/1";
    let one = idea(
        "Язык по системе",
        "Интерфейс сам берёт язык системы при запуске и переключается в настройках без перезапуска.",
        page,
    );
    let same = idea(
        "Язык интерфейса",
        "Сделать язык интерфейса по языку системы, с переключением в настройках без перезапуска.",
        "https://a.example/1?from=feed",
    );
    let other = idea(
        "Звуки событий",
        "Короткие звуки, когда агент закончил или ждёт ответа.",
        page,
    );
    assert!(matches!(keep(&at.ideas(), &one), Ok(Kept::New(_))));
    assert!(
        matches!(keep(&at.ideas(), &same), Ok(Kept::Again(file)) if std::fs::read_to_string(&file).unwrap_or_default().matches("<https").count() == 1)
    );
    assert!(matches!(keep(&at.ideas(), &other), Ok(Kept::New(_))));
}

#[test]
fn what_the_person_changed_stays_and_the_board_follows_it() {
    let at = Folder::new();
    assert!(keep(&at.ideas(), &dark("https://a.example/1")).is_ok());
    let file = at.ideas().join("2026-12/27-dark-theme.md");
    let text = at.read("2026-12/27-dark-theme.md");
    let text = text
        .replace("status: new", "status: taken")
        .replace("ask for a dark theme.", "ask.\n\nMine: after the icons.");
    assert!(std::fs::write(&file, text).is_ok());
    assert!(std::fs::write(at.ideas().join("2026-12/notes.md"), "my own notes").is_ok());
    assert!(board(&at.ideas()).is_ok());
    assert!(at.read(BOARD).contains("## Taken") && !at.read(BOARD).contains("## P2"));
    assert!(keep(&at.ideas(), &dark("https://b.example/2")).is_ok());
    let text = at.read("2026-12/27-dark-theme.md");
    assert!(text.contains("Mine: after the icons.") && text.contains("status: taken"));
    assert_eq!(at.read("2026-12/notes.md"), "my own notes");
}

#[test]
fn a_name_from_a_page_leads_nowhere_else() {
    let at = Folder::new();
    let mut bad = idea(
        "../../etc | [x](y)",
        "One\n---\nstatus: done",
        "javascript:alert(1)",
    );
    assert!(
        matches!(keep(&at.ideas(), &bad), Ok(Kept::New(file)) if file.ends_with("ideas/2026-12/27-etc-x-y.md"))
    );
    assert!(!at.read("2026-12/27-etc-x-y.md").contains("javascript"));
    assert!(at.read(BOARD).contains("## P2"), "it is still new");
    "../../x".clone_into(&mut bad.date);
    assert!(keep(&at.ideas(), &bad).is_err());
    bad.title.clear();
    assert!(keep(&at.ideas(), &bad).is_err());
    assert!(
        keep(&at.0.join("gone/ideas"), &dark("")).is_err(),
        "the project has gone"
    );
}

#[test]
fn the_folder_is_the_nearest_one_with_a_board_but_never_the_persons_home() {
    let of = Folder::new();
    let project = of.0.join("shop/.worktrees/cart");
    assert!(std::fs::create_dir_all(&project).is_ok());
    assert_eq!(folder(&project, None), project.join("ideas"));
    assert!(keep(&of.ideas(), &dark("")).is_ok());
    assert_eq!(folder(&project, None), of.ideas());
    // What lies in the home folder itself is of no project.
    assert_eq!(folder(&project, Some(&of.0)), project.join("ideas"));
}

#[test]
fn an_idea_just_kept_can_be_taken_back_and_one_that_is_worked_on_cannot() {
    let of = Folder::new();
    let Ok(Kept::New(file)) = keep(&of.ideas(), &dark("https://a.example/1")) else {
        unreachable!("it is the first")
    };
    let text = std::fs::read_to_string(&file).unwrap_or_default();
    assert!(std::fs::write(&file, text.replace("status: new", "status: taken")).is_ok());
    assert!(undo(&file).is_err() && file.exists());
    assert!(std::fs::write(&file, text).is_ok());
    assert!(undo(&file).is_ok() && !file.exists());
    assert!(!of.read(BOARD).contains("Dark theme"));
    assert!(undo(&of.ideas().join(BOARD)).is_err());
}
