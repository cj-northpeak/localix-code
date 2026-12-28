//! Where the card stands: in the lower right corner of the screen the person works on, whole or folded into its stack, so
//! that it is always in one place and never over what they are at. Pure; points from the top left of the first screen.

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

/// The window as its page drew it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub(crate) struct Size {
    pub(crate) width: f64,
    pub(crate) height: f64,
}

/// Between the card and the edges of the screen.
const GAP: f64 = 8.0;

/// The room of the screen, one of `areas`, that has the middle of `at`; else of the first.
pub(crate) fn area_of(at: Rect, areas: &[Rect]) -> Option<Rect> {
    let (x, y) = (at.x + at.width / 2.0, at.y + at.height / 2.0);
    (areas.iter().find(|area| area.holds(x, y)))
        .or(areas.first())
        .copied()
}

/// The lower right corner of a screen's room: the card grows up from there, and never past the room's top.
pub(crate) fn corner(area: Rect, size: Size) -> Rect {
    let height = size.height.min(area.height - 2.0 * GAP);
    Rect {
        x: area.x + area.width - GAP - size.width,
        y: area.bottom() - GAP - height,
        width: size.width,
        height,
    }
}

#[cfg(test)]
mod tests {
    use super::{Rect, Size, area_of, corner};

    const SCREEN: Rect = rect(0.0, 25.0, 1440.0, 875.0);

    const fn rect(x: f64, y: f64, width: f64, height: f64) -> Rect {
        Rect {
            x,
            y,
            width,
            height,
        }
    }

    const fn size(width: f64, height: f64) -> Size {
        Size { width, height }
    }

    #[test]
    fn it_is_in_the_lower_right_corner_and_grows_up_from_its_foot() {
        let one = corner(SCREEN, size(280.0, 36.0));
        assert_eq!(one, rect(1152.0, 856.0, 280.0, 36.0));
        let open = corner(SCREEN, size(444.0, 300.0));
        assert_eq!((open.y + open.height, open.x + open.width), (892.0, 1432.0));
    }

    #[test]
    fn it_never_leaves_its_screen() {
        let low = rect(0.0, 0.0, 800.0, 200.0);
        assert_eq!(
            corner(low, size(444.0, 500.0)),
            rect(348.0, 8.0, 444.0, 184.0)
        );
    }

    #[test]
    fn it_is_on_the_screen_of_the_place() {
        let other = rect(1440.0, 0.0, 1000.0, 800.0);
        let at = rect(1500.0, 100.0, 200.0, 20.0);
        assert_eq!(area_of(at, &[SCREEN, other]), Some(other));
        assert_eq!(
            area_of(rect(9000.0, 0.0, 1.0, 1.0), &[SCREEN, other]),
            Some(SCREEN)
        );
        assert_eq!(area_of(at, &[]), None);
    }
}
