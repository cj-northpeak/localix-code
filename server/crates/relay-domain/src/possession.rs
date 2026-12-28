//! Proof of possession (docs/RELAY.md, "A bound token"; RFC 9449): what a request signed by the
//! key a token is bound to must say, judged once its signature has been checked. A proof is for
//! one method, one address and one token, near the relay's own time, and is taken once.

use crate::Timestamp;
use alloc::string::String;

/// How far a proof's `iat` may be from the relay's clock, either way, in seconds.
pub const PROOF_SECS: u64 = 60;

/// A `jti` is at most this many bytes.
const JTI_MOST: usize = 128;

/// A proof as it reads, its signature already checked against the key it names.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct TokenProof {
    /// The SHA-256 thumbprint of the key that signed it (RFC 7638), base64url.
    pub jkt: String,
    /// `jti`: its own name, never used again.
    pub jti: String,
    /// `htm`: the request's method.
    pub htm: String,
    /// `htu`: the request's address, with no query.
    pub htu: String,
    /// `iat`: when it was made, in Unix seconds.
    pub iat: u64,
    /// `ath`: the SHA-256 of the access token, base64url.
    pub ath: String,
}

/// The request a proof came with.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProofFor<'a> {
    /// The thumbprint the token is bound to (`cnf.jkt`).
    pub jkt: &'a str,
    /// Its method.
    pub method: &'a str,
    /// Its address, `https://…`, with no query.
    pub address: &'a str,
    /// The SHA-256 of its access token, base64url.
    pub token: &'a str,
}

impl TokenProof {
    /// Whether this proof is of `request` at `now`. That it was not taken before is the ledger's
    /// to say.
    #[must_use]
    pub fn is_of(&self, request: &ProofFor<'_>, now: Timestamp) -> bool {
        self.jkt == request.jkt
            && self.htm == request.method
            && self.htu == request.address
            && self.ath == request.token
            && (1..=JTI_MOST).contains(&self.jti.len())
            && now.secs().abs_diff(self.iat) <= PROOF_SECS
    }
}

#[cfg(test)]
#[path = "possession_tests.rs"]
mod tests;
