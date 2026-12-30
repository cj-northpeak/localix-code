//! The program of this machine a session is at work in (`_ai.localix/session/app`), as a client says
//! it, and the pictures of such programs (`_ai.localix/apps/icon`). The store keeps both; the list
//! carries the program's id and name (`ai.localix/app`), and a picture is read when a device asks for
//! it. The record is read first, so a session the daemon does not know is `-32002`, as a rename's is.

use localixd_contracts::acp::Error;
use localixd_contracts::ext::Bare;
use localixd_contracts::ext::apps::{
    AppIcon, AppMeta, AppsIconParams, AppsIconResult, SessionAppParams,
};
use localixd_contracts::ext::sessions::SessionOp;
use localixd_contracts::ids::SessionId;
use localixd_contracts::store::Mark;

use super::{Index, Waiting};
use crate::World;
use crate::access::internal_details;
use crate::effect::StoreCall;
use crate::input::StoreAnswer;
use crate::machine::{self, Caller};

/// The methods, as the list's family claims them.
pub(super) const APP: &str = "_ai.localix/session/app";
pub(super) const ICON: &str = "_ai.localix/apps/icon";

/// A session's program being kept.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Saying {
    from: Caller,
    id: SessionId,
    app: Option<AppMeta>,
    icon: Option<AppIcon>,
}

fn store(world: &mut World, call: StoreCall, waiting: Waiting) {
    world.store(call, machine::Waiting::Index(waiting));
}

impl Index {
    /// The record of the session is read before anything is kept.
    pub(super) fn app(world: &mut World, from: Caller, asked: SessionAppParams) {
        let (app, icon) = match asked.app {
            Some(app) => (
                Some(AppMeta {
                    id: app.id,
                    name: app.name,
                }),
                app.icon,
            ),
            None => (None, None),
        };
        let id = asked.session_id;
        let get = StoreCall::Get(id.clone());
        let saying = Box::new(Saying {
            from,
            id,
            app,
            icon,
        });
        store(world, get, Waiting::AppFound(saying));
    }

    /// The store's record: the program is kept with a session it knows, then its picture. Both are
    /// asked for at once, so of two sayings the later one stands.
    pub(super) fn app_found(world: &mut World, mut saying: Box<Saying>, answer: &StoreAnswer) {
        match answer {
            StoreAnswer::Record(Some(_)) => {}
            StoreAnswer::Record(None) => {
                let error = Error::session_not_found(saying.id.as_str().to_owned());
                return world.answer(saying.from.conn, saying.from.req, Err(error));
            }
            StoreAnswer::Id(_)
            | StoreAnswer::Choices(_)
            | StoreAnswer::Done
            | StoreAnswer::Icon(_)
            | StoreAnswer::Failed(_) => return failed(world, saying.from, answer),
        }
        let mark = StoreCall::Mark {
            id: saying.id.clone(),
            mark: Mark::At(saying.app.clone()),
        };
        let icon = saying.icon.take();
        let (Some(app), Some(icon)) = (&saying.app, icon) else {
            return store(world, mark, Waiting::AppKept(saying));
        };
        let save = StoreCall::SaveAppIcon {
            app: app.id.clone(),
            icon,
        };
        store(world, mark, Waiting::Marked);
        store(world, save, Waiting::AppKept(saying));
    }

    /// The program is kept, and its picture can be had: the list hears of it where it is another.
    pub(super) fn app_kept(&mut self, world: &mut World, saying: Saying, answer: &StoreAnswer) {
        let Saying { from, id, app, .. } = saying;
        if *answer != StoreAnswer::Done {
            return failed(world, from, answer);
        }
        if let Some(row) = self.unturned.get_mut(&id) {
            row.app = app;
        } else if self.rows.get(&id).is_some_and(|row| row.app != app) {
            self.rows.update(&id, |row| row.app = app);
            self.tell_row(world, &id, SessionOp::Updated);
        }
        world.answer_with(from.conn, from.req, &Bare::default());
    }

    /// The picture kept of a program.
    pub(super) fn icon(world: &mut World, from: Caller, asked: AppsIconParams) {
        store(world, StoreCall::AppIcon(asked.id), Waiting::Icon { from });
    }

    /// The store's picture, or none.
    pub(super) fn icon_read(world: &mut World, from: Caller, answer: StoreAnswer) {
        match answer {
            StoreAnswer::Icon(icon) => {
                let result = AppsIconResult { icon, meta: None };
                world.answer_with(from.conn, from.req, &result);
            }
            other @ (StoreAnswer::Id(_)
            | StoreAnswer::Record(_)
            | StoreAnswer::Choices(_)
            | StoreAnswer::Done
            | StoreAnswer::Failed(_)) => failed(world, from, &other),
        }
    }
}

/// The store refused or answered something else: `-32603`, what it said kept for the log.
fn failed(world: &mut World, from: Caller, answer: &StoreAnswer) {
    let log = crate::Log::new(crate::Level::Warn, "index.app_failed");
    world.log(log.with("error", answer.why()));
    let error = internal_details("the store did not keep or read the program");
    world.answer(from.conn, from.req, Err(error));
}
