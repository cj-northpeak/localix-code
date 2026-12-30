//! The `app_icons` table: the pictures of the programs sessions are at work in
//! (`_ai.localix/apps/icon`), one for each program and at most [`APP_ICONS_MOST`] (S6). A row that
//! holds no picture (the file's owner damaged it) reads as none (S4).

use localixd_contracts::ext::apps::{APP_ICONS_MOST, AppIcon, AppId};
use localixd_contracts::wire::base64::Base64;
use rusqlite::{OptionalExtension, TransactionBehavior, params};

use crate::sql::exec;
use crate::{Error, SqliteStore};

const READ: &str = "select png from app_icons where id = ?1";
const SAVE: &str = "insert into app_icons (id, png, place) \
     values (?1, ?2, (select coalesce(max(place), 0) + 1 from app_icons)) \
     on conflict (id) do update set png = excluded.png, place = excluded.place";
// Those past the bound, a program no session is in before one some session is, the one given longest
// ago first.
const TRIM: &str = "delete from app_icons where id in ( \
       select id from app_icons \
       order by id in (select app_id from sessions where app_id is not null), place \
       limit max(0, (select count(*) from app_icons) - ?1))";

impl SqliteStore {
    /// The picture kept of a program.
    ///
    /// # Errors
    /// [`Error::Sqlite`] when SQLite refuses the read.
    pub fn app_icon(&self, app: &AppId) -> Result<Option<AppIcon>, Error> {
        let kept: Option<Vec<u8>> = self
            .conn
            .prepare_cached(READ)
            .and_then(|mut read| read.query_row([app.as_str()], |row| row.get(0)).optional())
            .map_err(Error::sqlite("read a program's picture"))?;
        Ok(kept.and_then(|png| AppIcon::try_from(Base64::new(png)).ok()))
    }

    /// Keeps a program's picture over the one it had, and no more than there may be.
    ///
    /// # Errors
    /// [`Error::Sqlite`] when SQLite refuses the write; then nothing of it is kept.
    pub fn save_app_icon(&mut self, app: &AppId, icon: &AppIcon) -> Result<(), Error> {
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)
            .map_err(Error::sqlite("begin keeping a program's picture"))?;
        let row = params![app.as_str(), icon.as_bytes()];
        exec(&tx, SAVE, row, "keep a program's picture")?;
        let most = i64::try_from(APP_ICONS_MOST).unwrap_or(i64::MAX);
        exec(&tx, TRIM, [most], "forget old pictures")?;
        tx.commit()
            .map_err(Error::sqlite("commit a program's picture"))
    }
}

#[cfg(test)]
mod tests {
    use localixd_contracts::ext::apps::{APP_ICONS_MOST, AppIcon, AppId, AppMeta, AppName};
    use localixd_contracts::ids::HarnessId;
    use localixd_contracts::store::Mark;
    use localixd_contracts::wire::base64::Base64;

    use crate::SqliteStore;

    fn app(id: &str) -> AppId {
        AppId::try_from(id.to_owned()).unwrap()
    }

    fn icon(last: u8) -> AppIcon {
        let bytes = [b"\x89PNG\r\n\x1a\n".as_slice(), &[last]].concat();
        AppIcon::try_from(Base64::new(bytes)).unwrap()
    }

    #[test]
    fn past_the_most_the_pictures_of_programs_no_session_is_in_go_first() {
        let mut store = SqliteStore::open_in_memory().unwrap();
        let harness = HarnessId::try_from("codex".to_owned()).unwrap();
        let id = store.id_for(&harness, "theirs", "/p").unwrap();
        let used = AppMeta {
            id: app("app.used"),
            name: AppName::try_from("Used".to_owned()).unwrap(),
        };
        store.mark(&id, &Mark::At(Some(used.clone()))).unwrap();
        store.save_app_icon(&used.id, &icon(1)).unwrap();
        store.save_app_icon(&app("app.old"), &icon(2)).unwrap();
        store.save_app_icon(&app("app.again"), &icon(3)).unwrap();
        // Given anew, it is the last again, and one program has one picture.
        store.save_app_icon(&app("app.old"), &icon(4)).unwrap();
        for number in 0..APP_ICONS_MOST - 2 {
            store
                .save_app_icon(&app(&format!("app.n{number}")), &icon(5))
                .unwrap();
        }
        assert_eq!(store.app_icon(&used.id).unwrap(), Some(icon(1)));
        assert_eq!(store.app_icon(&app("app.old")).unwrap(), Some(icon(4)));
        assert_eq!(store.app_icon(&app("app.again")).unwrap(), None);
    }

    #[test]
    fn a_session_is_in_the_program_last_said_or_in_none() {
        let mut store = SqliteStore::open_in_memory().unwrap();
        let harness = HarnessId::try_from("codex".to_owned()).unwrap();
        let id = store.id_for(&harness, "theirs", "/p").unwrap();
        let at = AppMeta {
            id: app("app.one"),
            name: AppName::try_from("One".to_owned()).unwrap(),
        };
        for said in [Some(at), None] {
            store.mark(&id, &Mark::At(said.clone())).unwrap();
            assert_eq!(store.get(&id).unwrap().unwrap().listed.app, said);
        }
    }
}
