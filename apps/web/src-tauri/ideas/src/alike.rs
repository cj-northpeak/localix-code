//! Whether two ideas are one, said twice. Words are compared by how they begin, since most languages bend their ends.

use std::collections::BTreeSet;

use crate::entry::{Entry, Seen};

/// Letters a word is known by, and the fewest it has to have to say anything.
const STEM: usize = 5;
const SHORT: usize = 4;
/// The share of the shorter one's words the other has, in a hundred: from the same page less will do.
const SAME: usize = 70;
const SAME_PAGE: usize = 40;

pub(crate) fn same(one: &Entry, other: &Entry) -> bool {
    let page = |idea: &Entry| -> BTreeSet<String> {
        let pages = idea.seen.iter().map(|seen| address(&seen.page).to_owned());
        pages.filter(|page| !page.is_empty()).collect()
    };
    let enough = if page(one).is_disjoint(&page(other)) {
        SAME
    } else {
        SAME_PAGE
    };
    let (one, other) = (stems(one), stems(other));
    let least = one.len().min(other.len());
    least > 0 && one.intersection(&other).count() * 100 >= least * enough
}

/// It was met there already: one page is one place, whatever was said of it.
pub(crate) fn same_place(one: &Seen, other: &Seen) -> bool {
    if one.page.is_empty() || other.page.is_empty() {
        return one == other;
    }
    address(&one.page) == address(&other.page)
}

/// The page without what follows it: the same one is opened from many places.
fn address(page: &str) -> &str {
    let end = page.find(['?', '#']).unwrap_or(page.len());
    page.split_at(end).0.trim_end_matches('/')
}

fn stems(idea: &Entry) -> BTreeSet<String> {
    let text = format!("{} {}", idea.title, idea.thought).to_lowercase();
    let words = text.split(|one: char| !one.is_alphanumeric());
    let long = words.filter(|word| word.chars().count() >= SHORT);
    long.map(|word| word.chars().take(STEM).collect()).collect()
}
