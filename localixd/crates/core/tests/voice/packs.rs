//! What is brought: the files every pack needs with the first, a download that fails or is let go, the
//! languages a pack turns on, and who may.

use localixd_contracts::access::{ACCESS_REFUSED, Capability, Decision, DeviceGrant};
use localixd_contracts::ext::voice::VoiceFault;
use localixd_contracts::hearing::Order;
use localixd_core::{VoiceCall, VoiceEvent, VoiceFound, VoiceItem, VoicePiece};
use serde_json::json;

use super::rig::{Rig, found, named};

fn jobs(rig: &mut Rig) -> Vec<(u32, bool)> {
    let asked = std::mem::take(&mut rig.asked).into_iter();
    asked
        .filter_map(|call| {
            let VoiceCall::Bring { job, item } = call else {
                return None;
            };
            Some((job, item == VoiceItem::Shared))
        })
        .collect()
}

#[test]
fn a_pack_brings_the_shared_files_too_and_turns_its_languages_on() {
    let (mut rig, here) = Rig::with(found(Some(VoicePiece::Away { size: 30 }), &["en"]));
    let state = rig.done(here, "add", json!({ "pack": "ru", "languages": ["ru"] }));
    let state = state.unwrap();
    assert_eq!(
        state["engine"],
        json!({ "at": "coming", "got": 0, "size": 30 })
    );
    assert_eq!(
        state["packs"][1]["state"],
        json!({ "at": "coming", "got": 0, "size": 90 })
    );
    assert_eq!(state["languages"], json!([]), "none is heard without them");
    let jobs = jobs(&mut rig);
    let [(shared, true), (pack, false)] = jobs[..] else {
        panic!("{jobs:?}")
    };
    rig.told.clear();
    rig.shell(VoiceEvent::Coming {
        job: pack,
        got: 45,
        size: 90,
    });
    rig.shell(VoiceEvent::Coming {
        job: pack,
        got: 45,
        size: 90,
    });
    assert_eq!(rig.told.len(), 1, "the same news is told once");
    assert_eq!(rig.told[0].2["packs"][1]["state"]["got"], 45);
    rig.shell(VoiceEvent::Brought { job: pack });
    rig.shell(VoiceEvent::Brought { job: shared });
    let kept = matches!(&rig.asked[..], [VoiceCall::Keep(codes)] if codes.len() == 2);
    assert!(kept, "{:?}", rig.asked);
    let state = rig.state(here);
    assert_eq!(state["engine"], json!({ "at": "ready" }));
    assert_eq!(state["languages"], json!(["en", "ru"]));
}

#[test]
fn a_damaged_download_says_so_and_is_brought_again_when_asked() {
    let (mut rig, here) = Rig::ready();
    let add = json!({ "pack": "ru", "languages": ["ru"] });
    rig.done(here, "add", add.clone()).unwrap();
    let job = jobs(&mut rig)[0].0;
    rig.shell(VoiceEvent::NotBrought {
        job,
        why: VoiceFault::Damaged,
    });
    let state = rig.state(here);
    assert_eq!(
        state["packs"][1]["state"],
        json!({ "at": "failed", "why": "damaged" })
    );
    assert_eq!(state["languages"], json!(["en"]));
    rig.done(here, "add", add).unwrap();
    assert_eq!(jobs(&mut rig).len(), 1);
    // A failed one is taken off the list by a removal, and everyone is told.
    let job = job + 1;
    rig.shell(VoiceEvent::NotBrought {
        job,
        why: VoiceFault::Offline,
    });
    rig.told.clear();
    let state = rig.done(here, "remove", json!({ "pack": "ru" })).unwrap();
    assert_eq!(state["packs"][1]["state"], json!({ "at": "absent" }));
    assert_eq!(rig.told.len(), 1);
}

/// A language is no use without the files every pack needs: until they are here nobody is told it may be
/// spoken, and it may once they are, chosen as it was.
#[test]
fn a_language_is_told_once_the_shared_files_are_here_too() {
    let (mut rig, here) = Rig::with(found(Some(VoicePiece::Away { size: 30 }), &["en"]));
    assert_eq!(rig.state(here)["languages"], json!([]));
    let add = json!({ "pack": "ru", "languages": ["ru"] });
    rig.done(here, "add", add.clone()).unwrap();
    let failed = |rig: &mut Rig| {
        for (job, shared) in jobs(rig) {
            let why = VoiceFault::Offline;
            rig.shell(if shared {
                VoiceEvent::NotBrought { job, why }
            } else {
                VoiceEvent::Brought { job }
            });
        }
    };
    failed(&mut rig);
    let state = rig.state(here);
    assert_eq!(state["engine"], json!({ "at": "failed", "why": "offline" }));
    assert_eq!(state["packs"][1]["state"], json!({ "at": "ready" }));
    assert_eq!(state["languages"], json!([]), "nothing can be heard yet");
    let refused = rig.done(here, "start", json!({ "source": "client" }));
    assert_eq!(refused.unwrap_err().0, -32600);
    // Asked for again, only what failed is brought.
    rig.asked.clear();
    rig.done(here, "add", add).unwrap();
    let [(job, true)] = jobs(&mut rig)[..] else {
        panic!("the shared files alone")
    };
    rig.shell(VoiceEvent::Brought { job });
    assert_eq!(rig.state(here)["languages"], json!(["en", "ru"]));
    rig.begin(here);
}

/// The models of a pack that was removed do not wait in memory for the last voice's minute.
#[test]
fn a_pack_removed_leaves_the_memory_too() {
    let let_go = VoiceCall::Hear(Order::LetGo);
    let (mut rig, here) = Rig::ready();
    rig.begin(here);
    rig.asked.clear();
    rig.done(here, "remove", json!({ "pack": "en-es" }))
        .unwrap();
    assert_eq!(rig.asked.iter().filter(|it| **it == let_go).count(), 1);
    // One that was never here is in no memory.
    rig.asked.clear();
    rig.done(here, "add", json!({ "pack": "ru", "languages": ["ru"] }))
        .unwrap();
    rig.done(here, "remove", json!({ "pack": "ru" })).unwrap();
    assert!(!rig.asked.contains(&let_go), "{:?}", rig.asked);
}

#[test]
fn a_pack_removed_while_it_comes_is_let_go_and_its_last_word_is_nobodys() {
    let (mut rig, here) = Rig::with(VoiceFound {
        packs: found(None, &[]).packs.split_off(1),
        ..found(Some(VoicePiece::Away { size: 30 }), &[])
    });
    let add = json!({ "pack": "ru", "languages": ["ru"] });
    rig.done(here, "add", add).unwrap();
    let brought = jobs(&mut rig);
    let state = rig.done(here, "remove", json!({ "pack": "ru" })).unwrap();
    assert_eq!(state["packs"][0]["state"], json!({ "at": "absent" }));
    assert_eq!(
        state["engine"],
        json!({ "at": "absent" }),
        "nothing needs them"
    );
    assert_eq!(rig.asked.len(), 2, "both are dropped: {:?}", rig.asked);
    for (job, _) in brought {
        rig.shell(VoiceEvent::Brought { job });
    }
    let state = rig.state(here);
    assert_eq!(state["packs"][0]["state"], json!({ "at": "absent" }));
    assert_eq!(state["languages"], json!([]));
}

#[test]
fn removing_a_pack_takes_its_languages_and_the_languages_are_of_packs_here() {
    let (mut rig, here) = Rig::ready();
    let state = rig.done(here, "languages", json!({ "languages": ["es", "en"] }));
    assert_eq!(state.unwrap()["languages"], json!(["es", "en"]));
    for wrong in [json!(["ru"]), json!(["xx"]), json!([])] {
        let refused = rig.done(here, "languages", json!({ "languages": wrong }));
        assert_eq!(refused.unwrap_err().0, -32602);
    }
    let unknown = rig.done(here, "remove", json!({ "pack": "zz" }));
    assert_eq!(unknown.unwrap_err().0, -32602);
    let state = rig
        .done(here, "remove", json!({ "pack": "en-es" }))
        .unwrap();
    assert_eq!(state["languages"], json!([]));
    let refused = rig.done(here, "start", json!({ "source": "client" }));
    assert_eq!(refused.unwrap_err().0, -32600);
}

#[test]
fn a_daemon_built_without_hearing_says_so_and_brings_nothing() {
    let (mut rig, here) = Rig::with(found(None, &["en"]));
    let add = json!({ "pack": "ru", "languages": ["ru"] });
    let state = rig.done(here, "add", add).unwrap();
    assert_eq!(
        state["engine"],
        json!({ "at": "failed", "why": "unsupported" })
    );
    assert_eq!(state["packs"][1]["state"], json!({ "at": "absent" }));
    assert_eq!(state["microphone"], json!(false));
    rig.nothing_asked();
}

#[test]
fn a_change_is_told_to_who_read_it_and_only_an_installer_may_bring() {
    let (mut rig, here) = Rig::ready();
    let phone = named("phone");
    let grant = Rig::grant(phone, |all| {
        all.with(Capability::DaemonUpdate, Decision::Deny)
    });
    let away = rig.client(2, grant);
    let silent = rig.client(3, DeviceGrant::owner());
    rig.state(away);
    for (what, params) in [
        ("add", json!({ "pack": "ru", "languages": ["ru"] })),
        ("remove", json!({ "pack": "en-es" })),
    ] {
        let refused = rig.done(away, what, params).unwrap_err();
        assert_eq!(refused.0, ACCESS_REFUSED);
    }
    let add = json!({ "pack": "ru", "languages": ["ru"] });
    rig.done(here, "add", add).unwrap();
    assert!(
        rig.told
            .iter()
            .any(|(to, word, _)| *to == away && word == "changed")
    );
    assert!(rig.told.iter().all(|(to, ..)| *to != silent));
}
