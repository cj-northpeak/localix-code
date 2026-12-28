//! A proof of possession read (docs/RELAY.md, "A bound token"; RFC 9449 4.2, 4.3): a compact JWS
//! at most 2048 bytes long, `typ` `dpop+jwt`, `alg` `ES256`, whose `jwk` is a P-256 key with
//! nothing private and signed it. The key is named by its JWK SHA-256 thumbprint (RFC 7638),
//! computed from its decoded coordinates, so one key has one name however it was written.

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::ecdsa::signature::Verifier as _;
use p256::ecdsa::{Signature, VerifyingKey};
use relay_application::ProofReader;
use relay_domain::TokenProof;
use serde_json::{Map, Value};
use sha2::{Digest as _, Sha256};
use shared_jws::{Parsed, parse};

/// The longest proof read.
const PROOF_MOST: usize = 2048;

/// Reads proofs by P-256 keys; it holds nothing.
#[derive(Clone, Copy, Debug, Default)]
pub struct Es256Proofs;

impl ProofReader for Es256Proofs {
    fn read(&self, proof: &str) -> Option<TokenProof> {
        if proof.len() > PROOF_MOST {
            return None;
        }
        let parsed = parse(proof)?;
        let jkt = signer(&parsed)?;
        let c = parsed.claims();
        let text = |name: &str| c.get(name).and_then(Value::as_str).map(String::from);
        Some(TokenProof {
            jkt,
            jti: text("jti")?,
            htm: text("htm")?,
            htu: text("htu")?,
            iat: c.get("iat").and_then(Value::as_u64)?,
            ath: text("ath")?,
        })
    }

    fn named(&self, digest: &[u8; 32]) -> String {
        URL_SAFE_NO_PAD.encode(digest)
    }
}

/// The thumbprint of the key `parsed` names, when it is one this reads and signed `parsed`.
fn signer(parsed: &Parsed) -> Option<String> {
    let (x, y) = point(parsed.proof_key()?)?;
    let sec1 = [&[4_u8][..], &x, &y].concat();
    let key = VerifyingKey::from_sec1_bytes(&sec1).ok()?;
    let signature = Signature::from_slice(parsed.signature()).ok()?;
    key.verify(parsed.signed(), &signature).ok()?;
    let (x, y) = (URL_SAFE_NO_PAD.encode(x), URL_SAFE_NO_PAD.encode(y));
    let canonical = format!(r#"{{"crv":"P-256","kty":"EC","x":"{x}","y":"{y}"}}"#);
    Some(URL_SAFE_NO_PAD.encode(Sha256::digest(canonical.as_bytes())))
}

/// The coordinates of a public P-256 JWK; `None` for another kind, or one that holds a private
/// half.
fn point(jwk: &Map<String, Value>) -> Option<([u8; 32], [u8; 32])> {
    let member = |name: &str| jwk.get(name).and_then(Value::as_str);
    let coordinate = |name: &str| -> Option<[u8; 32]> {
        URL_SAFE_NO_PAD.decode(member(name)?).ok()?.try_into().ok()
    };
    let public =
        member("kty") == Some("EC") && member("crv") == Some("P-256") && !jwk.contains_key("d");
    public
        .then(|| Some((coordinate("x")?, coordinate("y")?)))
        .flatten()
}

#[cfg(test)]
#[path = "proof_tests.rs"]
mod tests;
