//! The devices' program downloaded (`screens/install`), what a system's devices need, brought through the whole core (`screens/setup`), and a problem of
//! theirs mended (`screens/mend`).

use localixd_contracts::access::Decision;
use localixd_contracts::ext::screens::ScreenOs;
use localixd_core::{Input, ScreensAnswer, ScreensAsk};
use serde_json::{Value, json};

use super::{Rig, another, devices, listed};

/// The keeper's word on Android, with one step in `state`, the program here.
fn android(ready: bool, state: &str) -> Value {
    json!({ "os": "android", "ready": ready, "running": false, "licenses": [],
            "steps": [{ "id": "system", "name": "Android", "state": state }] })
}

fn with_setup(setup: &Value) -> ScreensAnswer {
    let listed = json!({ "devices": [], "twin": "here", "setups": [setup], "problems": [] });
    ScreensAnswer::Listed(Box::new(serde_json::from_value(listed).unwrap()))
}

/// "brought once however many ask, its steps told as they go, answered once it is all here"
#[test]
fn a_system_is_set_up_once_and_its_steps_are_told() {
    let mut rig = Rig::new();
    let (one, two) = (rig.here(), rig.client(2, another(), Decision::Allow));
    let list = |rig: &mut Rig| rig.call(one, "_ai.localix/screens/list", json!({}));
    list(&mut rig);
    rig.keeper(with_setup(&android(false, "waiting")));
    let ask = json!({ "os": "android", "acceptLicenses": true });
    let asked = [one, two].map(|conn| rig.call(conn, "_ai.localix/screens/setup", ask.clone()));
    assert_eq!(rig.asked.len(), 1, "one however many ask");
    assert_eq!(rig.told[0].1["setups"][0]["running"], true, "told at once");

    rig.told.clear();
    let mut coming = android(false, "running");
    coming["steps"][0]["received"] = json!(300);
    let word = |setup: &Value| {
        Input::ScreensSetup(Box::new(serde_json::from_value(setup.clone()).unwrap()))
    };
    rig.feed(word(&coming));
    coming["running"] = json!(true);
    assert_eq!(rig.told.len(), 2);
    assert_eq!(rig.told[1].1["setups"], json!([coming]));

    // A list meanwhile looks at the machine, and the work is laid over it.
    let meanwhile = list(&mut rig);
    let setup = rig.asked.remove(0);
    rig.keeper(with_setup(&android(false, "waiting")));
    assert_eq!(
        rig.answers[&meanwhile].as_ref().unwrap()["setups"],
        json!([coming])
    );

    rig.feed(Input::Screens(setup.0, with_setup(&android(true, "done"))));
    let accepted = ScreensAsk::Setup {
        os: ScreenOs::Android,
        accepted: true,
    };
    assert_eq!(setup.1, accepted);
    for req in asked {
        assert_eq!(rig.answers[&req], Ok(json!({})));
    }
    let done = json!([android(true, "done")]);
    assert_eq!(rig.told.last().unwrap().1["setups"], done);
    rig.told.clear();
    rig.feed(word(&coming));
    assert_eq!(rig.told, [], "a late word is nobody's news");
}

/// "one that failed says which step, until it is asked for again or is not needed"
#[test]
fn a_setup_that_failed_keeps_its_steps_until_it_is_mended() {
    let mut rig = Rig::new();
    let conn = rig.here();
    let list = |rig: &mut Rig, setup: &Value| {
        let req = rig.call(conn, "_ai.localix/screens/list", json!({}));
        rig.keeper(with_setup(setup));
        rig.answers[&req].clone().unwrap()["setups"][0].clone()
    };
    list(&mut rig, &android(false, "waiting"));
    let ask = json!({ "os": "android" });
    let req = rig.call(conn, "_ai.localix/screens/setup", ask.clone());
    let failed = android(false, "failed");
    let word = serde_json::from_value(failed.clone()).unwrap();
    rig.feed(Input::ScreensSetup(Box::new(word)));
    rig.keeper(ScreensAnswer::Refused("no room on the disk".to_owned()));
    let why = (-32600, json!({ "reason": "no room on the disk" }));
    assert_eq!(rig.answers[&req], Err(why));
    assert_eq!(rig.told.last().unwrap().1["setups"][0], failed);
    assert_eq!(list(&mut rig, &android(false, "waiting")), failed);

    // Mended by hand meanwhile, then gone again: the old failure does not come back.
    let ready = android(true, "done");
    assert_eq!(list(&mut rig, &ready), ready);
    let anew = android(false, "waiting");
    assert_eq!(list(&mut rig, &anew), anew);
    rig.call(conn, "_ai.localix/screens/setup", ask);
    assert_eq!(rig.asked.len(), 1, "asked anew");
}

/// "only a problem the program named is handed to it" (S3), and the devices are told after.
#[test]
fn a_problem_is_mended_by_its_name() {
    let mut rig = Rig::new();
    let conn = rig.here();
    let mut sick = listed("running");
    sick["problems"] = json!([{ "id": "older:phone", "device": "phone", "os": "ios",
                                "said": "phone runs by an older twin", "fix": "restart" }]);
    rig.call(conn, "_ai.localix/screens/list", json!({}));
    rig.keeper(ScreensAnswer::Listed(Box::new(
        serde_json::from_value(sick).unwrap(),
    )));
    let mend = |rig: &mut Rig, id: &str| {
        rig.call(conn, "_ai.localix/screens/mend", json!({ "problem": id }))
    };
    let unknown = mend(&mut rig, "--all");
    assert_eq!(rig.answers[&unknown].as_ref().unwrap_err().0, -32600);
    let req = mend(&mut rig, "older:phone");
    // It restarts: every client sees it start, with nothing wrong with it meanwhile, and a start
    // asked for then is the same one.
    let mut starts = listed("starting");
    starts["problems"] = json!([]);
    assert_eq!(rig.told, [(conn, starts)]);
    rig.told.clear();
    let start = rig.call(conn, "_ai.localix/screens/start", json!({ "id": "phone" }));
    assert_eq!(rig.asked.len(), 1);
    let asks = ScreensAsk::Mend("older:phone".to_owned());
    assert_eq!(rig.keeper(devices("running")), asks);
    assert_eq!(rig.answers[&req], Ok(json!({})));
    assert_eq!(rig.answers[&start], Ok(json!({})));
    assert_eq!(rig.told, [(conn, listed("running"))]);
}

/// "localixd fetches twin by itself when a person first asks": one download however many ask, its
/// bytes told to all who may use the devices, and the devices once it is there.
#[test]
fn the_program_is_downloaded_once_and_its_bytes_are_told() {
    let mut rig = Rig::new();
    let (one, two) = (rig.here(), rig.client(2, another(), Decision::Allow));
    rig.call(one, "_ai.localix/screens/list", json!({}));
    let missing = json!({ "devices": [], "twin": "missing", "size": 900 });
    rig.keeper(ScreensAnswer::Listed(Box::new(
        serde_json::from_value(missing).unwrap(),
    )));
    let asked = [one, two].map(|conn| rig.call(conn, "_ai.localix/screens/install", json!({})));
    assert_eq!(rig.asked.len(), 1);
    rig.told.clear();
    rig.feed(Input::ScreensComing(300, Some(900)));
    let coming = json!({ "devices": [], "twin": "coming", "received": 300, "size": 900 });
    assert_eq!(rig.told, [(one, coming.clone()), (two, coming)]);
    assert_eq!(rig.keeper(devices("stopped")), ScreensAsk::Install);
    for req in asked {
        assert_eq!(rig.answers[&req], Ok(json!({})));
    }
    assert_eq!(rig.told.last().unwrap().1, listed("stopped"));

    // Bytes told late, after the download ended, are nobody's news.
    rig.told.clear();
    rig.feed(Input::ScreensComing(900, Some(900)));
    assert_eq!(rig.told, []);
}
