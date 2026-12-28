//! Unit tests of a bound token at the gate: an app's is taken with its key's proof of the request,
//! once, and never without; a device's needs none.

use crate::gate::tests::{ORIGIN, gate, now_of};
use crate::gate::{Gate, Proof, Shown};
use relay_domain::Refusal;

fn token(client: &str) -> String {
    format!("k1|https://account|{ORIGIN}|{client}|2000")
}

/// `client`'s token shown for `GET /v1/log` with the proof `text`.
fn shown(client: &str, text: String) -> Shown {
    let proof = Proof {
        text,
        method: "GET".into(),
        path: "/v1/log".into(),
    };
    Shown {
        token: token(client),
        proof: Some(proof),
    }
}

/// A good proof of the app's request named `jti`, made at `iat`.
fn good(jti: &str, iat: u64) -> String {
    let ath = token("code-app").len();
    format!("k|{jti}|GET|{ORIGIN}/v1/log|{iat}|{ath}")
}

fn asked(gate: &Gate, shown: &Shown) -> Result<bool, Refusal> {
    now_of(gate.admit_either(shown)).map(|(_, page)| page)
}

#[test]
fn an_apps_bound_token_is_taken_with_its_keys_proof_once() {
    let (gate, _) = gate(Some(vec!["k1"]));
    let first = shown("code-app", good("a", 1000));
    assert_eq!(asked(&gate, &first), Ok(true));
    assert_eq!(asked(&gate, &first), Err(Refusal::BadProof));
    // The fakes tell two texts apart by their length.
    let next = shown("code-app", good("bb", 1000));
    assert_eq!(asked(&gate, &next), Ok(true));
}

#[test]
fn an_apps_bound_token_is_refused_without_a_proof_or_with_another() {
    let (gate, _) = gate(Some(vec!["k1"]));
    let bare = Shown::bearer(token("code-app"));
    assert_eq!(asked(&gate, &bare), Err(Refusal::BadProof));
    for text in [
        String::new(),
        good("a", 900),
        good("a", 1000).replacen("k|", "other|", 1),
        good("a", 1000).replace("GET", "POST"),
        good("a", 1000).replace("/v1/log", "/v1/ticket"),
        good("a", 1000).replace(ORIGIN, "https://elsewhere"),
        format!("{}0", good("a", 1000)),
    ] {
        let refused = asked(&gate, &shown("code-app", text.clone()));
        assert_eq!(refused, Err(Refusal::BadProof), "{text}");
    }
    // None of them used the name up.
    assert_eq!(asked(&gate, &shown("code-app", good("a", 1000))), Ok(true));
}

#[test]
fn a_devices_bound_token_needs_no_proof_and_an_unbound_one_takes_none() {
    let (gate, _) = gate(Some(vec!["k1"]));
    let device = Shown::bearer(token("localixd-bound"));
    assert_eq!(asked(&gate, &device), Ok(false));
    let unbound = shown("localix-web", good("a", 1000));
    assert_eq!(asked(&gate, &unbound), Err(Refusal::BadProof));
}
