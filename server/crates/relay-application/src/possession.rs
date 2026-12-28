//! Proofs of possession taken once (docs/RELAY.md, "A bound token"): each is remembered until the
//! minute it is good for has passed, in memory, as the relay is one process per database. The key
//! and `jti` name it, never the signature: a signature can be rewritten by who did not make it.

use relay_domain::{Crypto, PROOF_SECS, Timestamp, TokenProof};
use std::collections::BTreeSet;
use std::sync::{Mutex, PoisonError};

/// The most proofs held at once: far past what the apps of a relay ask in two minutes. Only a
/// token the issuer signed gets this far, and past the bound its proof is refused.
const MOST: usize = 65_536;

/// The proofs taken, by when each was made.
#[derive(Debug, Default)]
pub(crate) struct Taken(Mutex<BTreeSet<(u64, [u8; 32])>>);

impl Taken {
    /// Whether `proof` is taken now for the first time, and may be.
    pub(crate) fn first(&self, proof: &TokenProof, crypto: &dyn Crypto, now: Timestamp) -> bool {
        let name = crypto.sha256(format!("{}\n{}", proof.jkt, proof.jti).as_bytes());
        let mut taken = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        // What is older than this would be refused by its age.
        let kept = taken.split_off(&(now.secs().saturating_sub(PROOF_SECS), [0; 32]));
        *taken = kept;
        taken.len() < MOST && taken.insert((proof.iat, name))
    }
}

#[cfg(test)]
#[path = "possession_tests.rs"]
mod tests;
