//! What macOS calls a control, in the words every system shares ([`Part`]): the page's table of kinds
//! (`packages/ui/src/spot`) is read by these, and knows no system. Pure, so it is tested on any.
//!
//! The subrole is asked first, as it says more. A role of an app's own, or a new one of the system's, is
//! [`Part::Unknown`], and is then told by what can be done with it.

use serde::Serialize;

/// A control, whatever its system calls it: the page's `PARTS`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
#[allow(
    missing_docs,
    reason = "each is named by the page's table, which says what it is"
)]
pub enum Part {
    Line,
    Text,
    Search,
    Secret,
    Choice,
    Choices,
    Switch,
    Number,
    Slider,
    Date,
    Colour,
    File,
    Rating,
    Button,
    Link,
    Menu,
    Tab,
    Fold,
    List,
    Table,
    Tree,
    Row,
    Cell,
    HeadingCell,
    Words,
    Heading,
    Picture,
    Video,
    Formula,
    Progress,
    Level,
    Form,
    Dialog,
    Page,
    Toolbar,
    Group,
    Window,
    Unknown,
}

const SUBROLES: &[(Part, &[&str])] = &[
    (Part::Secret, &["AXSecureTextField"]),
    (Part::Search, &["AXSearchField"]),
    (Part::Switch, &["AXSwitch", "AXToggle"]),
    (Part::Tab, &["AXTabButton"]),
    (Part::File, &["AXFileUploadButton"]),
    (Part::Rating, &["AXRatingIndicator"]),
    (
        Part::Dialog,
        &[
            "AXDialog",
            "AXSystemDialog",
            "AXApplicationAlert",
            "AXApplicationAlertDialog",
            "AXApplicationDialog",
        ],
    ),
    (Part::Form, &["AXLandmarkForm"]),
    (Part::Fold, &["AXSummary", "AXDetails"]),
    (Part::Video, &["AXVideo", "AXAudio", "AXTimeline"]),
    (Part::Formula, &["AXDocumentMath"]),
    (Part::HeadingCell, &["AXSortButton"]),
    (Part::Link, &["AXTextLink"]),
    (Part::Button, &["AXSuggestion", "AXToolbarButton"]),
    (Part::File, &["AXTextAttachment"]),
];

const ROLES: &[(Part, &[&str])] = &[
    (Part::Line, &["AXTextField"]),
    (Part::Text, &["AXTextArea"]),
    (
        Part::Choice,
        &[
            "AXPopUpButton",
            "AXComboBox",
            "AXRadioButton",
            "AXRadioGroup",
        ],
    ),
    (Part::Switch, &["AXCheckBox"]),
    (Part::Number, &["AXIncrementor", "AXIncrementorArrow"]),
    (Part::Slider, &["AXSlider", "AXHandle"]),
    (
        Part::Date,
        &["AXDateTimeArea", "AXDateField", "AXTimeField"],
    ),
    (Part::Colour, &["AXColorWell"]),
    (Part::Button, &["AXButton", "AXDockItem"]),
    (Part::Link, &["AXLink"]),
    (
        Part::Menu,
        &[
            "AXMenu",
            "AXMenuBar",
            "AXMenuBarItem",
            "AXMenuButton",
            "AXMenuItem",
        ],
    ),
    (Part::Fold, &["AXDisclosureTriangle"]),
    (Part::List, &["AXList", "AXGrid", "AXBrowser"]),
    (Part::Table, &["AXTable", "AXColumn"]),
    (Part::Tree, &["AXOutline"]),
    (Part::Row, &["AXRow"]),
    (Part::Cell, &["AXCell"]),
    (Part::HeadingCell, &["AXSortButton"]),
    (Part::Words, &["AXStaticText", "AXHelpTag", "AXListMarker"]),
    (Part::Heading, &["AXHeading"]),
    (Part::Picture, &["AXImage"]),
    (Part::Progress, &["AXProgressIndicator", "AXBusyIndicator"]),
    (
        Part::Level,
        &[
            "AXLevelIndicator",
            "AXRelevanceIndicator",
            "AXValueIndicator",
        ],
    ),
    (Part::Dialog, &["AXSheet", "AXPopover"]),
    (Part::Page, &["AXWebArea", "AXPage"]),
    (Part::Toolbar, &["AXToolbar"]),
    // They hold others and are nothing by themselves.
    (
        Part::Group,
        &[
            "AXGroup",
            "AXScrollArea",
            "AXSplitGroup",
            // Of a browser it holds the page itself.
            "AXTabGroup",
            "AXSplitter",
            "AXScrollBar",
            "AXDrawer",
            "AXGrowArea",
            "AXLayoutArea",
            "AXLayoutItem",
            "AXMatte",
            "AXRuler",
            "AXRulerMarker",
        ],
    ),
    (Part::Window, &["AXWindow", "AXApplication", "AXSystemWide"]),
];

/// The part of a control of this role and subrole. A web page's list a person picks several from tells of itself as
/// a list that can be set, and is one: what is done with it is the same.
#[must_use]
pub fn part(role: &str, subrole: Option<&str>) -> Part {
    let named = |table: &[(Part, &[&str])], name: &str| {
        let found = table.iter().find(|(_, names)| names.contains(&name));
        found.map(|(part, _)| *part)
    };
    subrole
        .and_then(|subrole| named(SUBROLES, subrole))
        .or_else(|| named(ROLES, role))
        .unwrap_or(Part::Unknown)
}

#[cfg(test)]
mod tests {
    use super::{Part, part};

    /// Every role in the headers of the system (macOS 26 SDK), but `AXUnknown`.
    const ALL: &str = "AXApplication AXBrowser AXBusyIndicator AXButton AXCell AXCheckBox AXColorWell AXColumn AXComboBox \
        AXDateTimeArea AXDisclosureTriangle AXDrawer AXGrid AXGroup AXGrowArea AXHandle AXHeading AXHelpTag AXImage \
        AXIncrementor AXLayoutArea AXLayoutItem AXLevelIndicator AXLink AXListMarker AXList AXMatte AXMenuBarItem AXMenuBar \
        AXMenuButton AXMenuItem AXMenu AXOutline AXPage AXPopUpButton AXPopover AXProgressIndicator AXRadioButton \
        AXRadioGroup AXRelevanceIndicator AXRow AXRulerMarker AXRuler AXScrollArea AXScrollBar AXSheet AXSlider AXSortButton \
        AXSplitGroup AXSplitter AXStaticText AXSystemWide AXTabGroup AXTable AXTextArea AXTextField AXToolbar \
        AXValueIndicator AXWebArea AXWindow";

    #[test]
    fn every_role_of_the_system_has_its_part() {
        let unknown: Vec<_> = (ALL.split_whitespace())
            .filter(|role| part(role, None) == Part::Unknown)
            .collect();
        assert_eq!(unknown, Vec::<&str>::new());
        assert_eq!(part("AXUnknown", None), Part::Unknown);
        assert_eq!(part("iOSContentGroup", Some("OfItsOwn")), Part::Unknown);
    }

    #[test]
    fn a_subrole_says_more_and_one_that_says_nothing_leaves_the_role() {
        let cases = [
            ("AXTextField", "AXSecureTextField", Part::Secret),
            ("AXTextField", "AXSearchField", Part::Search),
            ("AXCheckBox", "AXSwitch", Part::Switch),
            ("AXRadioButton", "AXTabButton", Part::Tab),
            ("AXGroup", "AXLandmarkForm", Part::Form),
            ("AXGroup", "AXVideo", Part::Video),
            ("AXWindow", "AXDialog", Part::Dialog),
            ("AXButton", "AXCloseButton", Part::Button),
            ("AXGroup", "AXHostingView", Part::Group),
        ];
        for (role, subrole, is) in cases {
            assert_eq!(part(role, Some(subrole)), is, "{role} {subrole}");
        }
    }
}
