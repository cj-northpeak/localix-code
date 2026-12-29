//! Whether the window over other apps may be seen, by who is in front. While Localix Code is, it is not: the chat stands there
//! itself. A folded window goes at once and is back with the next app; an open one waits a moment for Localix Code's page to
//! say where the chat stands, and goes home to it. Pure.

use std::time::Duration;

/// So long an open window waits to be told where its chat stands, and so long its way home may take at most: after that it is
/// put away without it.
pub(super) const WAITS: Duration = Duration::from_secs(1);
/// So long after an app was opened from a chat of Localix Code its page has to open the window over it. The folded one is held
/// back meanwhile, which would only be seen to flash.
pub(super) const OPENS: Duration = Duration::from_secs(2);

/// On its way home, or about to be.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
enum Home {
    #[default]
    Away,
    /// Localix Code has come in front, and nobody has said yet where the chat stands. Which time this is.
    Waits(u64),
    Lands(u64),
}

/// What Localix Code coming in front means for the window.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Came {
    /// It goes out of sight at once.
    Hides,
    /// It is open, and waits for its place in the chat until [`WAITS`] have gone by.
    Waits(u64),
    /// It is on its way there already.
    Lands,
}

/// What is to be done once a wait is over.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Late {
    Nothing,
    /// Nobody said where the chat stands: it goes where it is.
    Lands,
    /// It was never told that the way was over.
    Landed,
}

#[derive(Debug, Default)]
pub(super) struct Sight {
    /// Localix Code is the app in front.
    code: bool,
    home: Home,
    /// The number of the last wait or way home, by which its time is told from an earlier one's.
    times: u64,
    /// An app that was opened while Localix Code was in front, by its desk: the window is to open over it.
    brought: Option<u64>,
    /// The page has asked for that already, and the app is not in front yet.
    opens: bool,
}

impl Sight {
    /// `code`: Localix Code is in front now.
    pub(super) fn of(code: bool) -> Self {
        Self {
            code,
            ..Self::default()
        }
    }

    pub(super) const fn is_code(&self) -> bool {
        self.code
    }

    /// Localix Code has come in front; `open`: the window is open and seen. None, it was there already.
    pub(super) fn came(&mut self, open: bool) -> Option<Came> {
        if std::mem::replace(&mut self.code, true) {
            return None;
        }
        // The person is back before the window was there.
        (self.brought, self.opens) = (None, false);
        if matches!(self.home, Home::Lands(_)) {
            return Some(Came::Lands);
        }
        if !open {
            return Some(Came::Hides);
        }
        self.times += 1;
        self.home = Home::Waits(self.times);
        Some(Came::Waits(self.times))
    }

    /// Another app has come in front. The desk the window is to open over now, where its page has asked for it.
    pub(super) fn other(&mut self) -> Option<u64> {
        self.code = false;
        if matches!(self.home, Home::Waits(_)) {
            // The person was only passing by: it stays where it is.
            self.home = Home::Away;
        }
        if std::mem::take(&mut self.opens) {
            self.brought
        } else {
            None
        }
    }

    /// That app is being opened, to be the one in front.
    pub(super) fn brings(&mut self, desk: u64) {
        if self.code {
            self.brought = Some(desk);
        }
    }

    /// The window has opened over that app, or will not. False, it was another one.
    pub(super) fn settles(&mut self, desk: Option<u64>) -> bool {
        let is = desk.is_some() && self.brought == desk;
        if is {
            (self.brought, self.opens) = (None, false);
        }
        is
    }

    /// Whether the window may open now with nobody asking, with the talk of the desk `from`. Over an app that was just opened
    /// it does as soon as that is in front.
    pub(super) fn unasked(&mut self, from: Option<u64>) -> bool {
        self.opens = self.code && from.is_some() && self.brought == from;
        !self.code
    }

    /// The person asks for the window: whatever it was at is over. False, there is no other app for it to be over.
    pub(super) fn asked(&mut self) -> bool {
        if !self.code {
            (self.home, self.brought, self.opens) = (Home::Away, None, false);
        }
        !self.code
    }

    /// Whether the open window is shown as its page draws it; `seen`: it is in sight already.
    pub(super) const fn shows(&self, seen: bool) -> bool {
        !self.is_landing() && (seen || !self.code)
    }

    /// Whether the folded window is kept out of sight.
    pub(super) const fn holds(&self) -> bool {
        self.code || self.is_landing() || self.brought.is_some()
    }

    pub(super) const fn is_landing(&self) -> bool {
        matches!(self.home, Home::Lands(_))
    }

    /// It goes home now: which time this is. None, it is on its way.
    pub(super) fn lands(&mut self) -> Option<u64> {
        if self.is_landing() {
            return None;
        }
        self.times += 1;
        self.home = Home::Lands(self.times);
        Some(self.times)
    }

    /// It is there; false, it was called elsewhere on its way.
    pub(super) fn landed(&mut self) -> bool {
        let is = self.is_landing();
        if is {
            self.home = Home::Away;
        }
        is
    }

    /// [`WAITS`] have gone by since that time.
    pub(super) fn late(&self, time: u64) -> Late {
        match self.home {
            Home::Waits(this) if this == time => Late::Lands,
            Home::Lands(this) if this == time => Late::Landed,
            _ => Late::Nothing,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Came, Late, Sight};

    /// Localix Code comes in front of an open window: which wait begins; 0, none does.
    fn waits(sight: &mut Sight) -> u64 {
        match sight.came(true) {
            Some(Came::Waits(time)) => time,
            _ => 0,
        }
    }

    #[test]
    fn a_folded_window_is_out_of_sight_while_localix_code_is_in_front() {
        let mut sight = Sight::of(false);
        assert!(!sight.holds());
        assert_eq!(sight.came(false), Some(Came::Hides));
        assert_eq!(sight.came(false), None, "it was there already");
        assert!(sight.holds() && !sight.shows(false));
        assert_eq!(sight.other(), None);
        assert!(!sight.holds() && sight.shows(false));
    }

    #[test]
    fn an_open_one_waits_for_its_place_and_goes_without_it_after_a_while() {
        let mut sight = Sight::of(false);
        let time = waits(&mut sight);
        assert!(time > 0 && sight.shows(true), "its page may still draw it");
        assert_eq!(sight.late(time), Late::Lands);
        let way = sight.lands().unwrap_or_default();
        assert_eq!(sight.late(time), Late::Nothing, "it was told in time");
        assert!(!sight.shows(true) && sight.holds(), "nothing moves it now");
        assert_eq!(sight.lands(), None, "once");
        assert_eq!(sight.late(way), Late::Landed);
        assert!(sight.landed() && !sight.landed());
        assert_eq!(sight.late(way), Late::Nothing);
    }

    #[test]
    fn who_only_passes_by_localix_code_finds_it_where_it_was() {
        let mut sight = Sight::of(false);
        let time = waits(&mut sight);
        sight.other();
        assert_eq!(sight.late(time), Late::Nothing);
        assert!(sight.shows(true));
    }

    #[test]
    fn it_may_be_on_its_way_home_before_localix_code_is_there() {
        let mut sight = Sight::of(false);
        assert!(sight.lands().is_some());
        assert_eq!(sight.came(true), Some(Came::Lands));
        assert!(sight.is_landing());
        // Called over another app on its way, it goes there.
        sight.other();
        assert!(sight.asked() && !sight.landed());
    }

    #[test]
    fn nothing_opens_over_localix_code() {
        let mut sight = Sight::of(true);
        assert!(!sight.asked() && !sight.unasked(None) && !sight.unasked(Some(3)));
        assert_eq!(sight.other(), None, "nor later, by itself");
        assert!(sight.asked() && sight.unasked(None));
    }

    #[test]
    fn it_opens_over_an_app_that_a_chat_has_opened_as_soon_as_that_is_in_front() {
        // The page asks before the app is there, and after.
        let mut sight = Sight::of(true);
        sight.brings(4);
        assert!(!sight.unasked(Some(4)));
        assert_eq!(sight.other(), Some(4));
        assert!(sight.holds(), "the folded one does not flash meanwhile");
        assert!(sight.settles(Some(4)) && !sight.holds());
        let mut sight = Sight::of(true);
        sight.brings(4);
        assert_eq!(sight.other(), None);
        assert!(sight.holds() && sight.unasked(Some(4)));
        assert!(!sight.settles(Some(3)) && !sight.settles(None));
    }

    #[test]
    fn whoever_goes_back_to_localix_code_meanwhile_is_not_taken_away_again() {
        let mut sight = Sight::of(true);
        sight.brings(4);
        sight.other();
        assert_eq!(sight.came(false), Some(Came::Hides));
        assert!(!sight.unasked(Some(4)));
        assert_eq!(sight.other(), None);
    }

    #[test]
    fn an_app_opened_from_another_one_holds_nothing_back() {
        let mut sight = Sight::of(false);
        sight.brings(4);
        assert!(!sight.holds());
    }
}
