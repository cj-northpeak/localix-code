//! Every way a voice ends but its own finish: cancelled, its connection gone, ended by itself, too
//! long, no final words, its device no longer let; and who is told.

use localixd_contracts::access::{ACCESS_REFUSED, Capability, Decision, DeviceGrant};
use localixd_contracts::ext::voice::{VOICE_MOST_MS, VoiceEnd};
use localixd_contracts::hearing::{Order, Said};
use localixd_core::voice::LAST_MS;
use localixd_core::{Came, Input};
use serde_json::json;

use super::rig::{Rig, named, number};

#[test]
fn a_cancelled_voice_is_forgotten_and_nobody_is_told_why() {
    let (mut rig, here) = Rig::ready();
    let voice = rig.begin(here);
    let number = number(&rig.ordered());
    let finish = rig.ask(here, "finish", json!({ "voice": voice }));
    rig.asked.clear();
    assert_eq!(
        rig.done(here, "cancel", json!({ "voice": voice })),
        Ok(json!({}))
    );
    assert_eq!(rig.ordered(), [Order::Cancel(number)]);
    assert_eq!(rig.answers[&finish].as_ref().unwrap_err().0, -32600);
    assert_eq!(
        rig.done(here, "cancel", json!({ "voice": voice })),
        Ok(json!({}))
    );
    rig.nothing_told();
}

#[test]
fn a_voice_ends_with_its_connection_and_no_other_does() {
    let (mut rig, here) = Rig::ready();
    let other = rig.client(2, DeviceGrant::owner());
    let voice = rig.begin(here);
    let gone = number(&rig.ordered());
    rig.begin(other);
    rig.asked.clear();
    let taken = rig.done(other, "finish", json!({ "voice": voice }));
    assert_eq!(taken.unwrap_err().0, -32600, "a voice is its connection's");
    rig.close(here);
    assert_eq!(rig.ordered(), [Order::Cancel(gone)]);
    rig.nothing_told();
}

#[test]
fn a_voice_that_ends_by_itself_is_told_why_and_the_others_go_on() {
    let (mut rig, here) = Rig::ready();
    let other = rig.client(2, DeviceGrant::owner());
    let voice = rig.begin(here);
    let gone = number(&rig.ordered());
    rig.begin(other);
    let stays = number(&rig.ordered());
    let finish = rig.ask(here, "finish", json!({ "voice": voice }));
    rig.ordered();
    let ended = Said::Ended {
        voice: gone,
        why: VoiceEnd::NoMicrophone,
    };
    rig.says(ended.clone());
    assert_eq!(rig.ended(here), ["no-microphone"]);
    assert_eq!(rig.answers[&finish].as_ref().unwrap_err().0, -32600);
    assert_eq!(rig.ended(other), Vec::<String>::new());
    assert!(rig.ordered().is_empty(), "what ended itself is not ended");
    rig.told.clear();
    rig.heard(stays, "still here");
    assert_eq!(rig.told.len(), 1);
    // A second end of the same voice is nobody's.
    rig.says(ended);
    assert_eq!(rig.ended(here), Vec::<String>::new());
    rig.begin(here);
}

#[test]
fn a_voice_whose_final_words_do_not_come_ends_at_its_deadline() {
    let (mut rig, here) = Rig::ready();
    let voice = rig.begin(here);
    let number = number(&rig.ordered());
    let finish = rig.ask(here, "finish", json!({ "voice": voice }));
    rig.pass(LAST_MS - 1);
    assert_eq!(rig.answers.get(&finish), None);
    rig.pass(1);
    assert_eq!(rig.ended(here), ["broken"]);
    assert_eq!(rig.answers[&finish].as_ref().unwrap_err().0, -32600);
    assert_eq!(
        rig.ordered(),
        [Order::Finish(number), Order::Cancel(number)]
    );
}

#[test]
fn final_words_nobody_asked_for_end_the_voice() {
    let (mut rig, here) = Rig::ready();
    rig.begin(here);
    let number = number(&rig.ordered());
    rig.finished(number, "open the door");
    assert_eq!(rig.ended(here), ["broken"]);
}

#[test]
fn a_voice_is_ten_minutes_at_most_by_the_clock_and_by_its_sound() {
    let (mut rig, here) = Rig::ready();
    rig.begin(here);
    rig.pass(VOICE_MOST_MS);
    assert_eq!(rig.ended(here), ["too-long"]);
    let voice = rig.begin(here);
    // 24000 bytes a message, as base64's zeros: ten minutes hold eight hundred of them.
    let sound = "A".repeat(32_000);
    for _ in 0..800 {
        rig.audio(here, &voice, &sound);
    }
    assert_eq!(rig.ended(here).len(), 1);
    rig.audio(here, &voice, &sound);
    assert_eq!(rig.ended(here), ["too-long", "too-long"]);
}

#[test]
fn only_who_may_write_to_an_agent_speaks_and_only_here_by_this_microphone() {
    let (mut rig, _) = Rig::ready();
    let mute = Rig::grant(named("mute"), |all| {
        all.with(Capability::SessionsPrompt, Decision::Deny)
    });
    let mute = rig.client(2, mute);
    let refused = rig.done(mute, "start", json!({ "source": "client" }));
    assert_eq!(refused.unwrap_err().0, ACCESS_REFUSED);
    let phone = rig.client(3, Rig::grant(named("phone"), |all| all));
    let refused = rig.done(phone, "start", json!({ "source": "machine" }));
    let (code, data) = refused.unwrap_err();
    assert_eq!(
        (code, data["reason"].as_str()),
        (ACCESS_REFUSED, Some("not-here"))
    );
    rig.begin(phone);
}

/// The owner's token makes a client of another machine `local`: it speaks by its own microphone, and
/// the one in this room stays shut.
#[test]
fn the_owner_come_over_a_network_opens_no_microphone_here() {
    let (mut rig, here) = Rig::ready();
    let away = rig.comes(2, DeviceGrant::owner(), Came::Away);
    let refused = rig.done(away, "start", json!({ "source": "machine" }));
    let (code, data) = refused.unwrap_err();
    assert_eq!(
        (code, data["reason"].as_str()),
        (ACCESS_REFUSED, Some("not-here"))
    );
    rig.nothing_asked();
    // Nor once its grant is read anew.
    rig.feed(Input::Grants(vec![DeviceGrant::owner()]));
    let refused = rig.done(away, "start", json!({ "source": "machine" }));
    assert_eq!(refused.unwrap_err().0, ACCESS_REFUSED);
    rig.begin(away);
    rig.done(here, "start", json!({ "source": "machine" }))
        .unwrap();
}

#[test]
fn a_device_no_longer_let_is_heard_no_further() {
    let (mut rig, _) = Rig::ready();
    let device = named("phone");
    let phone = rig.client(3, Rig::grant(device.clone(), |all| all));
    rig.begin(phone);
    let less = Rig::grant(device, |all| {
        all.with(Capability::SessionsPrompt, Decision::Deny)
    });
    rig.feed(Input::Grants(vec![DeviceGrant::owner(), less]));
    assert_eq!(rig.ended(phone), ["broken"]);
}
