//! Localix Code's door to Localix Wing: Wing is started as the person turns it on and with Localix Code from then on, ended as
//! they turn it off, and started anew where Localix Code has a newer one inside. It is told what is open, how the page
//! looks and its shortcut as they change, and what the page is told of it is what Wing itself says and whether it runs.

use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};

use localix_macos::{apps, signals};
use serde::Serialize;
use tauri::{AppHandle, Emitter as _, Manager as _, State};

use super::super::keeper::held;
use super::record::{Record, Said, Told, build_of, laid};
use super::{ID, Order, PLACE, QUIET, SAID, own_bundle, system_opens};
use crate::anywhere::Now;

/// What the page hears each time any of it changes.
const THERE: &str = "wing://there";
/// What it hears as there are preferences chosen in Wing to be kept.
const CHOSEN: &str = "wing://chosen";

/// How Wing stands, as the page is told it.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub(crate) struct There {
    runs: bool,
    reads: bool,
    sees: bool,
    /// The person quit it themselves.
    left: bool,
}

/// What is under way with it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
struct Course {
    /// It was started and has said nothing yet.
    starts: bool,
    /// It was told to end.
    ends: bool,
    /// Once it has ended it is started again.
    again: bool,
    /// Once it is there it opens.
    opens: bool,
}

/// What is to be done about it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Do {
    Start,
    Open,
    End,
    Nothing,
}

impl Course {
    /// The person wants it there. `runs`: it does; `same`: it is the one of this Localix Code.
    fn wanted(&mut self, runs: bool, same: bool) -> Do {
        if self.starts {
            return Do::Nothing;
        }
        if self.ends && runs {
            self.again = true;
            return Do::Nothing;
        }
        if !runs {
            *self = Self {
                starts: true,
                opens: self.opens,
                ..Self::default()
            };
            return Do::Start;
        }
        if same {
            return Do::Nothing;
        }
        (self.ends, self.again) = (true, true);
        Do::End
    }

    fn unwanted(&mut self, runs: bool) -> Do {
        *self = Self {
            ends: runs || self.starts,
            ..Self::default()
        };
        if self.ends { Do::End } else { Do::Nothing }
    }

    /// It said something of itself: it is there, and does what it was asked before it could hear.
    fn said(&mut self) -> Do {
        self.starts = false;
        if self.ends {
            Do::End
        } else if std::mem::take(&mut self.opens) {
            Do::Open
        } else {
            Do::Nothing
        }
    }

    /// It has ended.
    fn ended(&mut self) -> Do {
        let opens = self.again && self.opens;
        let again = std::mem::take(self).again;
        self.opens = opens;
        if again {
            self.wanted(false, false)
        } else {
            Do::Nothing
        }
    }
}

/// Whether the Wing that runs and said that began before it was let see the screen. The system gives that leave to Localix
/// Code, whose bundle Wing stands in, and starts Localix Code anew for it; a program at work never learns of it. `sees`:
/// Localix Code, begun since, has it.
const fn began_blind(said: &Said, sees: bool) -> bool {
    sees && !said.sees
}

/// The Wing inside this Localix Code; none, this build has none, and then nothing of it is shown.
pub(crate) struct Door {
    wing: Option<PathBuf>,
    record: Option<Record>,
    course: Mutex<Course>,
    told: Mutex<Told>,
    /// Wing was started anew to see the screen: once, whatever came of it.
    sighted: AtomicBool,
}

impl Door {
    pub(in super::super) fn of(app: &AppHandle) -> Self {
        let wing = own_bundle().map(|app| app.join(PLACE));
        let record = Record::of(app).inspect_err(|why| eprintln!("Localix Wing: no folder: {why}"));
        let record = record.ok();
        Self {
            wing: wing.filter(|wing| wing.is_dir()),
            course: Mutex::default(),
            told: Mutex::new(record.as_ref().map(Record::told).unwrap_or_default()),
            record,
            sighted: AtomicBool::default(),
        }
    }

    /// Hears Wing from now on.
    pub(in super::super) fn follow(app: &AppHandle) {
        let (said, ended) = (app.clone(), app.clone());
        signals::follow(
            SAID,
            Box::new(move |_| {
                let door = said.state::<Self>();
                let next = held(&door.course).said();
                door.does(next);
                door.tells(&said);
                let chosen = door.record.as_ref().is_some_and(Record::has_chosen);
                if chosen && let Err(why) = said.emit(CHOSEN, ()) {
                    eprintln!("Localix Wing: the page was not told what was chosen: {why}");
                }
            }),
        );
        apps::follow_ended(
            ID,
            Box::new(move || {
                let door = ended.state::<Self>();
                let next = held(&door.course).ended();
                door.does(next);
                door.tells(&ended);
            }),
        );
    }

    fn there(&self) -> Option<There> {
        self.wing.as_ref()?;
        let said = self.said();
        let runs = apps::runs(ID) && !held(&self.course).ends;
        Some(There {
            runs,
            reads: said.reads,
            sees: said.sees,
            left: said.left && !runs,
        })
    }

    fn said(&self) -> Said {
        self.record.as_ref().map(Record::said).unwrap_or_default()
    }

    fn tells(&self, app: &AppHandle) {
        if let Err(why) = app.emit(THERE, self.there()) {
            eprintln!("Localix Wing: the page was not told of it: {why}");
        }
    }

    fn wanted(&self) {
        let Some(wing) = &self.wing else { return };
        let (runs, said) = (apps::runs(ID), self.said());
        let sees = || localix_desk::desk().is_some_and(|desk| desk.allowed().sees);
        let blind =
            runs && began_blind(&said, sees()) && !self.sighted.swap(true, Ordering::Relaxed);
        let same = said.build == build_of(wing) && !blind;
        let next = held(&self.course).wanted(runs, same);
        self.does(next);
    }

    fn does(&self, what: Do) {
        match (what, &self.wing) {
            (Do::Start, Some(wing)) => {
                // How it ended last is over; what it may do it says itself.
                self.notes(|record| {
                    record.say(&Said {
                        left: false,
                        ..record.said()
                    })
                });
                let args = [
                    "-g".as_ref(),
                    wing.as_os_str(),
                    "--args".as_ref(),
                    QUIET.as_ref(),
                ];
                system_opens(args);
            }
            (Do::Open, _) => Order::Open.post(),
            (Do::End, _) => Order::Quit.post(),
            _ => {}
        }
    }

    fn opens(&self) {
        let there = {
            let mut course = held(&self.course);
            let there = apps::runs(ID) && !course.starts && !course.ends;
            course.opens = !there;
            there
        };
        if there {
            Order::Open.post();
        } else {
            self.wanted();
        }
    }

    /// Changes what Wing is told, and says so where anything of it is new.
    fn told(&self, change: impl FnOnce(&mut Told)) {
        let mut told = held(&self.told);
        let last = told.clone();
        change(&mut told);
        if *told == last {
            return;
        }
        self.notes(|record| record.tell(&told));
        Order::Told.post();
    }

    fn notes(&self, write: impl FnOnce(&Record) -> std::io::Result<()>) {
        if let Some(Err(why)) = self.record.as_ref().map(write) {
            eprintln!("Localix Wing: its record was not written: {why}");
        }
    }

    /// What was chosen in Wing, once. Wing is told it as kept already: the page may tell of something else before it says so
    /// itself, and Wing would go back to what there was.
    fn chosen(&self) -> Option<String> {
        let chosen = self.record.as_ref()?.take_chosen()?;
        self.told(|told| told.looks = Some(laid(told.looks.take(), &chosen)));
        serde_json::to_string(&chosen).ok()
    }

    /// Its shortcut, which Wing itself takes from the system.
    pub(in super::super) fn keys(&self, keys: Option<String>) {
        self.told(|told| told.keys = keys);
    }
}

/// How it stands; none, this app has no Wing in it.
#[tauri::command]
pub(crate) fn wing_there(door: State<'_, Door>) -> Option<There> {
    door.there()
}

/// The person's switch, told as each page starts too.
#[tauri::command]
pub(crate) fn wing_on(door: State<'_, Door>, on: bool) {
    if on {
        return door.wanted();
    }
    let next = held(&door.course).unwanted(apps::runs(ID));
    door.does(next);
}

/// Opens it over the app in front, started first where it does not run.
#[tauri::command]
pub(crate) fn wing_open(door: State<'_, Door>) {
    door.opens();
}

/// Has the system ask the person for what Wing needs: `reads` other apps, or `sees` the screen.
#[tauri::command]
pub(crate) fn wing_allow(what: localix_desk::Leave) {
    match what {
        localix_desk::Leave::Reads => Order::AllowReads.post(),
        localix_desk::Leave::Sees => Order::AllowSees.post(),
        // Wing's own page asks for it, as the microphone is first pressed there.
        localix_desk::Leave::Hears => {}
    }
}

/// Has Wing say again what it may do: the person may have been in the system's settings.
#[tauri::command]
pub(crate) fn wing_look() {
    Order::Look.post();
}

/// What is open in the window that tells it, which is the one in front, or was last.
#[tauri::command]
pub(crate) fn wing_now(door: State<'_, Door>, now: Now) {
    door.told(|told| told.now = now);
}

/// The person's preferences, as the page keeps them.
#[tauri::command]
pub(crate) fn wing_looks(door: State<'_, Door>, looks: String) {
    door.told(|told| told.looks = Some(looks));
}

/// A text of Wing's that goes on in a chat here; the first window to ask has it.
#[tauri::command]
pub(crate) fn wing_chat(door: State<'_, Door>) -> Option<String> {
    door.record.as_ref()?.take()
}

/// Preferences the person chose in Wing, a JSON object, for this page to keep; the first window to ask has them.
#[tauri::command]
pub(crate) fn wing_chosen(door: State<'_, Door>) -> Option<String> {
    door.chosen()
}

#[cfg(test)]
mod tests {
    use super::super::record::Said;
    use super::{Course, Do, began_blind};

    #[test]
    fn one_that_began_before_it_was_let_see_the_screen_is_known() {
        let said = |sees| Said {
            sees,
            ..Said::default()
        };
        assert!(began_blind(&said(false), true));
        assert!(!began_blind(&said(true), true));
        assert!(!began_blind(&said(false), false), "nobody may");
    }

    #[test]
    fn it_is_started_once_however_many_windows_ask() {
        let mut course = Course::default();
        assert_eq!(course.wanted(false, false), Do::Start);
        assert_eq!(course.wanted(false, false), Do::Nothing);
        // The system has it running before it has said a word.
        assert_eq!(course.wanted(true, false), Do::Nothing);
        assert_eq!(course.said(), Do::Nothing);
        assert_eq!(course.wanted(true, true), Do::Nothing);
    }

    #[test]
    fn one_of_an_older_app_ends_and_the_new_one_opens_in_its_place() {
        let mut course = Course {
            opens: true,
            ..Course::default()
        };
        assert_eq!(course.wanted(true, false), Do::End);
        assert_eq!(course.wanted(true, false), Do::Nothing);
        // The old one's last word opens nothing.
        assert_eq!(course.said(), Do::End);
        assert_eq!(course.ended(), Do::Start);
        assert_eq!(course.said(), Do::Open);
        assert_eq!(course.said(), Do::Nothing, "once");
    }

    #[test]
    fn turned_off_it_ends_and_turned_on_meanwhile_it_comes_back() {
        let mut course = Course::default();
        assert_eq!(course.unwanted(false), Do::Nothing);
        assert_eq!(course.unwanted(true), Do::End);
        assert_eq!(course.ended(), Do::Nothing);
        assert_eq!(course.unwanted(true), Do::End);
        assert_eq!(course.wanted(true, true), Do::Nothing);
        assert_eq!(course.ended(), Do::Start);
        // Turned off before it could hear, it ends as soon as it does.
        assert_eq!(course.unwanted(false), Do::End);
        assert_eq!(course.said(), Do::End);
    }

    #[test]
    fn one_that_ended_by_itself_is_not_started_until_it_is_asked_for() {
        let mut course = Course::default();
        assert_eq!(course.wanted(false, false), Do::Start);
        assert_eq!(course.ended(), Do::Nothing);
        assert_eq!(course.wanted(false, false), Do::Start);
    }
}
