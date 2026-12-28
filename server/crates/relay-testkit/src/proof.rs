//! A key of an app as a test holds it: P-256, its thumbprint, and proofs of possession signed by it
//! (RFC 9449), whose header a test may change to be refused.

use crate::part;
use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use p256::ecdsa::signature::Signer as _;
use p256::ecdsa::{Signature, SigningKey};
use serde_json::{Map, Value, json};
use sha2::{Digest as _, Sha256};

/// An app's key.
pub struct ProofKey(SigningKey);

impl ProofKey {
    /// The key of `seed`, one per seed from 1 to 254; `None` for 0 and 255, which are no scalar.
    #[must_use]
    pub fn new(seed: u8) -> Option<Self> {
        SigningKey::from_slice(&[seed; 32]).ok().map(Self)
    }

    /// Its public half as a JWK.
    #[must_use]
    pub fn jwk(&self) -> Value {
        let point = self.0.verifying_key().to_sec1_point(false);
        let named = |c: Option<&[u8]>| URL_SAFE_NO_PAD.encode(c.unwrap_or_default());
        let at = |from: usize| named(point.as_bytes().get(from..from + 32));
        json!({"kty": "EC", "crv": "P-256", "x": at(1), "y": at(33)})
    }

    /// Its JWK SHA-256 thumbprint (RFC 7638).
    #[must_use]
    pub fn jkt(&self) -> String {
        let jwk = self.jwk();
        let of = |name: &str| jwk.get(name).and_then(Value::as_str).unwrap_or_default();
        let canonical = format!(
            r#"{{"crv":"P-256","kty":"EC","x":"{}","y":"{}"}}"#,
            of("x"),
            of("y")
        );
        URL_SAFE_NO_PAD.encode(Sha256::digest(canonical.as_bytes()))
    }

    /// A proof of `claims` by this key; `header` replaces members of its header, `null` takes one
    /// out.
    #[must_use]
    pub fn sign(&self, header: &Value, claims: &Value) -> String {
        let mut head = Map::new();
        head.insert("typ".into(), json!("dpop+jwt"));
        head.insert("alg".into(), json!("ES256"));
        head.insert("jwk".into(), self.jwk());
        for (name, value) in header.as_object().into_iter().flatten() {
            head.insert(name.clone(), value.clone());
        }
        let input = format!("{}.{}", part(&Value::Object(head)), part(claims));
        let signature: Signature = self.0.sign(input.as_bytes());
        format!("{input}.{}", URL_SAFE_NO_PAD.encode(signature.to_bytes()))
    }

    /// The proof of a `method` request to `address` with `token`, made at `iat` and named `jti`.
    #[must_use]
    pub fn proof(
        &self,
        (method, address): (&str, &str),
        token: &str,
        iat: u64,
        jti: &str,
    ) -> String {
        let ath = URL_SAFE_NO_PAD.encode(Sha256::digest(token.as_bytes()));
        let claims = json!({"jti": jti, "htm": method, "htu": address, "iat": iat, "ath": ath});
        self.sign(&json!({}), &claims)
    }
}
