//! Unit tests of a proof of possession: taken for its own key, method, address, token and minute,
//! and for nothing else.

use super::{ProofFor, TokenProof};
use crate::Timestamp;
use alloc::string::String;

const REQUEST: ProofFor<'_> = ProofFor {
    jkt: "key",
    method: "GET",
    address: "https://relay.example/v1/machines",
    token: "hash",
};

fn proof() -> TokenProof {
    TokenProof {
        jkt: String::from("key"),
        jti: String::from("once"),
        htm: String::from("GET"),
        htu: String::from("https://relay.example/v1/machines"),
        iat: 1000,
        ath: String::from("hash"),
    }
}

fn at(secs: u64) -> Timestamp {
    Timestamp::from_secs(secs)
}

#[test]
fn a_proof_is_taken_within_a_minute_of_the_clock_either_way() {
    for now in [940, 1000, 1060] {
        assert!(proof().is_of(&REQUEST, at(now)), "{now}");
    }
    for now in [939, 1061] {
        assert!(!proof().is_of(&REQUEST, at(now)), "{now}");
    }
}

#[test]
fn a_proof_of_another_key_method_address_or_token_is_refused() {
    let other: [fn(&mut TokenProof); 6] = [
        |p| p.jkt = String::from("other"),
        |p| p.htm = String::from("POST"),
        |p| p.htu = String::from("https://relay.example/v1/log"),
        |p| p.ath = String::from("other"),
        |p| p.jti = String::new(),
        |p| p.jti = "x".repeat(129),
    ];
    for change in other {
        let mut bad = proof();
        change(&mut bad);
        assert!(!bad.is_of(&REQUEST, at(1000)), "{bad:?}");
    }
}
