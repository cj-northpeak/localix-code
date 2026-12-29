//! What the window is open over: each look at an app has a number, which its window is worked in by after. One the person asked
//! for is what it is open over from the start; one that nobody asked for only once it has come, and only where the window is
//! folded still. Pure.

#[derive(Debug, Default)]
pub(super) struct Turns {
    /// The number of the last look.
    last: u64,
    /// The one the window is open over, or is just being looked at for; none, it is folded.
    front: Option<u64>,
    /// One that nobody asked for, and is looked at now.
    comes: Option<u64>,
}

impl Turns {
    /// The number of a look that is no opening.
    pub(super) fn next(&mut self) -> u64 {
        self.last += 1;
        self.last
    }

    /// The person asks for the window.
    pub(super) fn asked(&mut self) -> u64 {
        let turn = self.next();
        (self.front, self.comes) = (Some(turn), None);
        turn
    }

    /// It is to unfold by itself; none, where it is open. A later one takes the place of one that has not come.
    pub(super) fn unasked(&mut self) -> Option<u64> {
        if self.front.is_some() {
            return None;
        }
        self.comes = Some(self.next());
        self.comes
    }

    /// That one was looked at: whether the window opens over it.
    pub(super) fn came(&mut self, turn: u64) -> bool {
        let is = self.comes == Some(turn);
        if is {
            (self.front, self.comes) = (Some(turn), None);
        }
        is
    }

    /// The window that was open over `from` as an app was opened goes on over `to`; false, where it was folded or is over
    /// something else by now.
    pub(super) fn goes_on(&mut self, from: Option<u64>, to: u64) -> bool {
        let is = from.is_some() && self.front == from;
        if is {
            self.front = Some(to);
        }
        is
    }

    pub(super) fn leaves(&mut self) {
        (self.front, self.comes) = (None, None);
    }

    pub(super) const fn front(&self) -> Option<u64> {
        self.front
    }

    pub(super) fn is_front(&self, turn: u64) -> bool {
        self.front == Some(turn)
    }
}

#[cfg(test)]
mod tests {
    use super::Turns;

    #[test]
    fn what_nobody_asked_for_opens_only_a_folded_window() {
        let mut turns = Turns::default();
        let asked = turns.asked();
        assert_eq!(turns.unasked(), None, "it is open");
        assert!(turns.is_front(asked));
        turns.leaves();
        let one = turns.unasked().unwrap_or_default();
        assert_eq!(turns.front(), None, "folded, until the app was looked at");
        assert!(turns.came(one) && turns.is_front(one));
        assert!(!turns.came(one), "once");
    }

    #[test]
    fn whoever_does_something_meanwhile_is_not_interrupted_by_it() {
        let mut turns = Turns::default();
        let late = turns.unasked().unwrap_or_default();
        let asked = turns.asked();
        assert!(!turns.came(late) && turns.is_front(asked));
        turns.leaves();
        let hidden = turns.unasked().unwrap_or_default();
        turns.leaves();
        assert!(!turns.came(hidden), "the window was put away");
        let first = turns.unasked().unwrap_or_default();
        let second = turns.unasked().unwrap_or_default();
        assert!(!turns.came(first) && turns.came(second));
    }

    #[test]
    fn a_window_goes_on_over_the_app_that_was_opened_from_it() {
        let mut turns = Turns::default();
        let from = Some(turns.asked());
        let to = turns.next();
        assert!(turns.goes_on(from, to) && turns.is_front(to));
        // Left or opened elsewhere while the app was starting, it stays as it is.
        let from = turns.front();
        let late = turns.next();
        turns.leaves();
        assert!(!turns.goes_on(from, late) && turns.front().is_none());
        assert!(!turns.goes_on(None, late) && turns.front().is_none());
        let asked = turns.asked();
        assert!(!turns.goes_on(from, late) && turns.is_front(asked));
    }
}
