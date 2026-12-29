//! Each product's part of the list against a model (V1): whatever is made, turned, titled or deleted,
//! and by whom, a client's `session/list`, what it was told of the list and what it catches up on
//! after a time away are the same sessions, its product's (`ai.localix/product`, LXD-065).

use std::collections::{BTreeMap, BTreeSet};

use localixd_contracts::access::DeviceGrant;
use localixd_contracts::ext::notifications::{Notify, SessionsChangedNote};
use localixd_contracts::frame::ToClient;
use localixd_contracts::ids::SessionId;
use localixd_contracts::meta::{ProductKey, ProductMeta};
use localixd_contracts::wire::True;
use proptest::prelude::*;
use proptest::test_runner::RngSeed;

use super::super::Index;
use super::super::changes::Since;
use super::first_turn::{Step, apply, event, step, world};
use crate::sessions::{Event, Making};
use crate::{Came, ConnId, Effect, Speaks, World};

/// Whose a session is: two products', or nobody's.
const OWNERS: [Option<&str>; 3] = [Some("shop-watch"), Some("notes"), None];

/// Who looks at the list: a client of no product, one of each, and one that is shown nobody's too.
const LOOKERS: [(u64, Option<(&str, bool)>); 4] = [
    (1, None),
    (2, Some(("shop-watch", false))),
    (3, Some(("notes", false))),
    (4, Some(("notes", true))),
];

fn key(key: &str) -> ProductKey {
    ProductKey::try_from(key.to_owned()).unwrap()
}

/// Whether a looker is shown a session of `owner`: the rule, said the short way.
fn shown(looker: Option<(&str, bool)>, owner: Option<&str>) -> bool {
    match (looker, owner) {
        (None, _) => true,
        (Some((own, _)), Some(owner)) => own == owner,
        (Some((_, unclaimed)), None) => unclaimed,
    }
}

fn looked_at() -> World {
    let mut world = world();
    for (conn, product) in LOOKERS {
        let conn = ConnId::new(conn);
        world.peers.open(conn, DeviceGrant::owner(), Came::Here);
        world.peers.initialized(conn, Speaks::Extension);
        let product = product.map(|(own, unclaimed)| ProductMeta {
            key: key(own),
            unclaimed: unclaimed.then_some(True),
        });
        world.peers.of_product(conn, product);
    }
    world
}

/// Folds what each client was told into the list it holds.
fn hear(world: &World, held: &mut BTreeMap<ConnId, BTreeSet<String>>) {
    for effect in &world.out {
        let Effect::Client(conn, ToClient::Notify { method, params }) = effect else {
            continue;
        };
        if *method != SessionsChangedNote::NAME {
            continue;
        }
        let params = params.value();
        let id = params["sessionId"].as_str().unwrap().to_owned();
        let held = held.entry(*conn).or_default();
        if params["op"] == "deleted" {
            held.remove(&id);
        } else {
            held.insert(id);
        }
    }
}

/// The list one that was away from the start holds, once caught up.
fn caught_up(since: &Since) -> BTreeSet<String> {
    let live = since.changes.iter().filter(|it| it.session.is_some());
    live.map(|it| it.session_id.as_str().to_owned()).collect()
}

proptest! {
    #![proptest_config(ProptestConfig {
        rng_seed: RngSeed::Fixed(20_261_228),
        failure_persistence: None,
        ..ProptestConfig::default()
    })]

    #[test]
    fn a_client_lists_hears_and_catches_up_on_its_products_sessions_alone(
        steps in proptest::collection::vec((0..6_usize, step()), 1..60)
    ) {
        let (mut index, mut world) = (Index::default(), looked_at());
        let start = index.changes(&mut world).cursor();
        let mut live = BTreeSet::new();
        let mut held = BTreeMap::new();
        for (number, step) in steps {
            let id = SessionId::new(format!("s-{number}"));
            let owner = OWNERS[number % OWNERS.len()];
            let mut raised = event(&step, &id, &world, "alpha");
            if let Event::Created { making, product, .. } = &mut raised {
                // One raised again says no product, and stays whose it was.
                if live.insert(number) {
                    *product = owner.map(key);
                } else {
                    *making = Making::Again;
                }
            } else if !live.contains(&number) {
                continue;
            }
            if matches!(step, Step::Deleted) {
                live.remove(&number);
            }
            apply(&mut index, &mut world, &raised);
            hear(&world, &mut held);
            for (conn, looker) in LOOKERS {
                let conn = ConnId::new(conn);
                let peer = world.peers().get(conn).cloned().unwrap();
                let rows = index.rows.after(None).map(|(_, row)| row);
                let listed: BTreeSet<String> = (rows.filter(|row| row.place().listed_to(&peer)))
                    .map(|row| row.id.as_str().to_owned())
                    .collect();
                let model: BTreeSet<String> = (live.iter())
                    .filter(|number| shown(looker, OWNERS[*number % OWNERS.len()]))
                    .map(|number| format!("s-{number}"))
                    .filter(|id| index.rows.get(&SessionId::new(id.clone())).is_some())
                    .collect();
                prop_assert_eq!(&listed, &model, "listed to {:?}", looker);
                let told = held.get(&conn).cloned().unwrap_or_default();
                prop_assert_eq!(&told, &model, "told to {:?}", looker);
                let since = index.changes(&mut world).since(&start, |at| at.listed_to(&peer));
                prop_assert!(!since.reset);
                prop_assert_eq!(&caught_up(&since), &model, "caught up by {:?}", looker);
            }
        }
    }
}
