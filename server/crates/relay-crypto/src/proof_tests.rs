//! Unit tests of the proof reader: the page's own proof read whole, and every header, key and
//! signature that is not one refused.

use super::Es256Proofs;
use relay_application::ProofReader as _;
use relay_testkit::ProofKey;
use serde_json::{Value, json};

fn claims() -> Value {
    json!({"jti": "one", "htm": "GET", "htu": "https://r.example/v1/log", "iat": 1000, "ath": "hash"})
}

#[test]
fn a_proof_is_read_with_its_keys_thumbprint() {
    let key = ProofKey::new(1).unwrap();
    let read = Es256Proofs.read(&key.sign(&json!({}), &claims())).unwrap();
    assert_eq!(read.jkt, key.jkt());
    assert_eq!((read.jti.as_str(), read.htm.as_str()), ("one", "GET"));
    assert_eq!((read.iat, read.ath.as_str()), (1000, "hash"));
    assert_eq!(read.htu, "https://r.example/v1/log");
}

#[test]
fn a_header_that_is_not_a_proofs_is_refused() {
    let key = ProofKey::new(1).unwrap();
    let mut private = key.jwk();
    private["d"] = json!("AAAA");
    let headers = [
        json!({"typ": "at+jwt"}),
        json!({"typ": null}),
        json!({"alg": "RS256"}),
        json!({"alg": "none"}),
        json!({"jwk": null}),
        json!({"jwk": private}),
        json!({"jwk": ProofKey::new(2).unwrap().jwk()}),
        json!({"crit": ["exp"]}),
        json!({"jku": "https://evil.example"}),
    ];
    for header in headers {
        assert_eq!(
            Es256Proofs.read(&key.sign(&header, &claims())),
            None,
            "{header}"
        );
    }
}

#[test]
fn a_proof_missing_a_claim_changed_or_too_long_is_refused() {
    let key = ProofKey::new(1).unwrap();
    for name in ["jti", "htm", "htu", "iat", "ath"] {
        let mut without = claims();
        without[name] = Value::Null;
        assert_eq!(
            Es256Proofs.read(&key.sign(&json!({}), &without)),
            None,
            "{name}"
        );
    }
    let good = key.sign(&json!({}), &claims());
    let other = key.sign(&json!({}), &json!({"jti": "two"}));
    let body = other.split('.').nth(1).unwrap();
    let mut parts: Vec<&str> = good.split('.').collect();
    parts[1] = body;
    assert_eq!(Es256Proofs.read(&parts.join(".")), None);
    let mut long = claims();
    long["pad"] = json!("x".repeat(2048));
    assert_eq!(Es256Proofs.read(&key.sign(&json!({}), &long)), None);
    assert_eq!(Es256Proofs.read(""), None);
}

#[test]
fn a_digest_is_named_as_a_proof_names_its_token() {
    assert_eq!(Es256Proofs.named(&[0; 32]), "A".repeat(43));
}
