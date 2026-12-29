//! What holds whatever comes, in whatever order (V1): every call is answered once, a voice that
//! was begun ends once at the most and is heard no more after, and once nobody speaks and the
//! moments passed the models are let go and nothing is armed.

use std::collections::BTreeSet;

use localixd_contracts::access::DeviceGrant;
use localixd_contracts::ext::voice::VoiceEnd;
use localixd_contracts::frame::ReqId;
use localixd_contracts::hearing::{Order, Said};
use localixd_core::ConnId;
use localixd_core::voice::{KEPT_MS, VOICES};
use proptest::prelude::*;
use serde_json::json;

use super::rig::Rig;

#[derive(Debug, Clone, Copy)]
enum Op {
    Start(u64),
    Audio(u64),
    Finish(u64),
    Cancel(u64),
    Leave(u64),
    Heard(u32),
    Finished(u32),
    Ended(u32),
    Pass(u64),
}

fn op() -> impl Strategy<Value = Op> {
    let conn = || 2..8_u64;
    let voice = || 0..12_u32;
    prop_oneof![
        4 => conn().prop_map(Op::Start),
        2 => conn().prop_map(Op::Audio),
        2 => conn().prop_map(Op::Finish),
        1 => conn().prop_map(Op::Cancel),
        1 => conn().prop_map(Op::Leave),
        2 => voice().prop_map(Op::Heard),
        3 => voice().prop_map(Op::Finished),
        1 => voice().prop_map(Op::Ended),
        1 => (0..70_000_u64).prop_map(Op::Pass),
    ]
}

/// What was begun and asked, and whether the models are in memory.
struct World {
    rig: Rig,
    holds: bool,
    begun: Vec<(ConnId, String)>,
    asked: Vec<(ConnId, ReqId)>,
}

impl World {
    fn last(&self, conn: ConnId) -> Option<String> {
        let mut begun = self.begun.iter().rev();
        begun.find(|(of, _)| *of == conn).map(|(_, id)| id.clone())
    }

    fn apply(&mut self, op: Op) {
        let rig = &mut self.rig;
        match op {
            Op::Start(at) => {
                let conn = ConnId::new(at);
                if let Ok(begun) = rig.done(conn, "start", json!({ "source": "client" })) {
                    let id = begun["voice"].as_str().unwrap().to_owned();
                    self.begun.push((conn, id));
                }
            }
            Op::Audio(at) => {
                if let Some(id) = self.last(ConnId::new(at)) {
                    self.rig.audio(ConnId::new(at), &id, "AAAA");
                }
            }
            Op::Finish(at) => {
                if let Some(id) = self.last(ConnId::new(at)) {
                    let asked = self
                        .rig
                        .ask(ConnId::new(at), "finish", json!({ "voice": id }));
                    self.asked.push((ConnId::new(at), asked));
                }
            }
            Op::Cancel(at) => {
                if let Some(id) = self.last(ConnId::new(at)) {
                    let done = self
                        .rig
                        .done(ConnId::new(at), "cancel", json!({ "voice": id }));
                    done.unwrap();
                }
            }
            Op::Leave(at) => {
                rig.close(ConnId::new(at));
                rig.client(at, DeviceGrant::owner());
                // What a connection asked that left is answered to nobody.
                self.begun.retain(|(conn, _)| *conn != ConnId::new(at));
                self.asked.retain(|(conn, _)| *conn != ConnId::new(at));
            }
            Op::Heard(voice) => rig.heard(voice, "a"),
            Op::Finished(voice) => rig.finished(voice, "a"),
            Op::Ended(voice) => {
                let why = VoiceEnd::Silent;
                rig.says(Said::Ended { voice, why });
            }
            Op::Pass(ms) => rig.pass(ms),
        }
        self.follow();
    }

    /// Whether what was asked since leaves the models in memory.
    fn follow(&mut self) {
        for order in self.rig.ordered() {
            match order {
                Order::Start(_) => self.holds = true,
                Order::LetGo => self.holds = false,
                Order::Sound { .. } | Order::Finish(_) | Order::Cancel(_) => {}
            }
        }
    }
}

proptest! {
    #[test]
    fn whatever_comes_every_voice_ends_once_and_nothing_is_left(
        ops in proptest::collection::vec(op(), 1..60)
    ) {
        let (mut rig, _) = Rig::ready();
        for conn in 2..8 {
            rig.client(conn, DeviceGrant::owner());
        }
        let mut world = World { rig, holds: false, begun: Vec::new(), asked: Vec::new() };
        for op in ops {
            world.apply(op);
        }
        // Nobody finishes what is left: ten minutes and the models' last one end it all.
        world.rig.pass(600_000);
        world.rig.pass(KEPT_MS);
        prop_assert_eq!(world.rig.core.next_due(), None);
        world.follow();
        prop_assert!(!world.holds);
        for (_, asked) in &world.asked {
            prop_assert!(world.rig.answers.contains_key(asked));
        }
        let mut over = BTreeSet::new();
        for (_, word, said) in &world.rig.told {
            let id = said["voice"].as_str().unwrap().to_owned();
            prop_assert!(!over.contains(&id), "{word} after its end");
            if word == "ended" {
                over.insert(id);
            }
        }
        // And there is room for as many as there may be.
        for conn in 2..2 + u64::try_from(VOICES).unwrap() {
            world.rig.begin(ConnId::new(conn));
        }
    }
}
