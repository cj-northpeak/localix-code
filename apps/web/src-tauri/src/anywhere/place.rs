//! Where the card stands: under the text it is for, or over it where there is no room, whole on its screen. Pure; points
//! from the top left of the first screen.

/// A place on the screens.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Rect {
    pub(crate) x: f64,
    pub(crate) y: f64,
    pub(crate) width: f64,
    pub(crate) height: f64,
}

impl Rect {
    fn bottom(&self) -> f64 {
        self.y + self.height
    }

    fn holds(&self, x: f64, y: f64) -> bool {
        (self.x..self.x + self.width).contains(&x) && (self.y..self.bottom()).contains(&y)
    }
}

/// Between the text and the card, and between the card and the edge of the screen.
const GAP: f64 = 8.0;
/// The tallest and the widest the card grows: the side it stands on is chosen once, for all it may come to.
const MOST: (f64, f64) = (440.0, 420.0);

/// Where a card stands and which way it grows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Stand {
    x: f64,
    /// The edge that stays as it grows: the top, or the bottom where it stands over the text.
    edge: f64,
    over: bool,
    /// The screen's room.
    area: Rect,
}

impl Stand {
    /// By `text`, on the one of `areas` that has its middle, else on the first.
    pub(crate) fn by(text: Rect, areas: &[Rect]) -> Option<Self> {
        let (x, y) = (text.x + text.width / 2.0, text.y + text.height / 2.0);
        let area = *(areas.iter().find(|area| area.holds(x, y))).or(areas.first())?;
        let under = area.bottom() - text.bottom() - 2.0 * GAP;
        let above = text.y - area.y - 2.0 * GAP;
        // A field as tall as its screen has room on neither side: the card stands within its foot.
        let over = under < MOST.1 && above > under;
        let edge = if over {
            text.y - GAP
        } else {
            text.bottom() + GAP
        };
        Some(Self {
            x: text.x,
            edge,
            over,
            area,
        })
    }

    /// The card's place at this size.
    pub(crate) fn at(&self, width: f64, height: f64) -> Rect {
        let room = self.area;
        let right = room.x + room.width - GAP - width.max(MOST.0.min(room.width - 2.0 * GAP));
        let y = if self.over {
            self.edge - height
        } else {
            self.edge
        };
        let lowest = room.bottom() - GAP - height;
        Rect {
            x: self.x.min(right).max(room.x + GAP),
            y: y.min(lowest).max(room.y + GAP),
            width,
            height,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Rect, Stand};

    const SCREEN: Rect = rect(0.0, 25.0, 1440.0, 875.0);

    const fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    fn stands(text: Rect, height: f64) -> Rect {
        let stand = Stand::by(text, &[SCREEN]);
        stand
            .map(|stand| stand.at(440.0, height))
            .unwrap_or_default()
    }

    #[test]
    fn it_is_under_the_text_and_grows_down() {
        let text = rect(100.0, 100.0, 300.0, 20.0);
        assert_eq!(stands(text, 38.0), rect(100.0, 128.0, 440.0, 38.0));
        assert_eq!(stands(text, 300.0).y, 128.0);
    }

    #[test]
    fn at_the_foot_of_a_screen_it_is_over_the_text_and_grows_up() {
        let text = rect(100.0, 860.0, 300.0, 20.0);
        for height in [38.0, 300.0] {
            assert_eq!(stands(text, height).y + height, 852.0);
        }
    }

    #[test]
    fn it_never_leaves_its_screen() {
        let small = stands(rect(1400.0, 100.0, 30.0, 20.0), 38.0);
        // Where the open card has room, so that it does not slide as it opens.
        assert_eq!(small.x, 1440.0 - 8.0 - 440.0);
        let whole = stands(rect(0.0, 25.0, 1440.0, 875.0), 300.0);
        assert!(whole.y >= 33.0 && whole.y + 300.0 <= 892.0);
    }

    #[test]
    fn it_is_on_the_screen_of_its_text() {
        let other = rect(1440.0, 0.0, 1000.0, 800.0);
        let text = rect(1500.0, 100.0, 200.0, 20.0);
        let stand = Stand::by(text, &[SCREEN, other]);
        assert_eq!(stand.map(|stand| stand.at(440.0, 100.0).x), Some(1500.0));
        assert_eq!(Stand::by(text, &[]), None);
    }
}
