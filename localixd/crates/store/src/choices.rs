//! What the person chose in each session (the column `choices` of `sessions`), as JSON by harness, and
//! what they chose last in a harness. An empty map is a session in which nothing was chosen, as every
//! one is made; null is one of which nothing was ever recorded, made before the daemon kept choices.

use localixd_contracts::ids::HarnessId;
use localixd_contracts::store::{CHOSEN_READ, Choices, SessionChoices};
use rusqlite::{Row, params};

use crate::sql::{exec, rows};
use crate::{Error, SqliteStore};

const CHOSE: &str = "update sessions set choices = ?1 where id = ?2";
// The harness's sessions are found by the index of its pairs; an application's own are not the
// person's (LXD-062).
const LAST: &str = "select choices from sessions where harness = ?1 and choices is not null \
     and choices <> '{}' and prompted_at is not null and system = 0 and aside = 0 \
     order by prompted_at desc limit ?2";

impl SqliteStore {
    /// Keeps what was chosen in a session, the whole of it. An id not known is left alone.
    pub(crate) fn choose(&self, id: &str, choices: &SessionChoices) -> Result<(), Error> {
        // Names and plain values are always JSON; were they not, nothing would be recorded.
        let text = serde_json::to_string(choices).ok();
        exec(&self.conn, CHOSE, params![text, id], "keep what was chosen")
    }

    /// What the person chose last in the sessions of `harness`: each option as recorded in the one
    /// they wrote in last among those that hold it, of the last [`CHOSEN_READ`] with a choice.
    ///
    /// # Errors
    /// [`Error::Sqlite`] when SQLite refuses the read.
    pub fn last_chosen(&self, harness: &HarnessId) -> Result<Choices, Error> {
        let most = i64::try_from(CHOSEN_READ).unwrap_or(i64::MAX);
        let row = params![harness.as_str(), most];
        let op = "read what was chosen last";
        let sessions = rows(&self.conn, LAST, row, op, |row| chosen_at(row, 0))?;
        let mut last = Choices::new();
        for mut chosen in sessions {
            for (option, choice) in chosen.remove(harness).unwrap_or_default() {
                last.entry(option).or_insert(choice);
            }
        }
        Ok(last)
    }
}

/// What was chosen, from the column `at`: none where nothing was recorded, or a text damaged by hand
/// (S4).
pub(crate) fn chosen_at(row: &Row<'_>, at: usize) -> rusqlite::Result<Option<SessionChoices>> {
    let text = row.get::<_, Option<String>>(at)?;
    Ok(text.and_then(|text| serde_json::from_str(&text).ok()))
}
