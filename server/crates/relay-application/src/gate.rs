//! Admission (docs/RELAY.md, "Admission"): the bearer token read against the issuer's keys kept
//! in memory (`keys.rs`), its claims judged by the domain's policy, then the device's proof: a
//! challenge of fresh random bytes and its answer checked over the exact message the device signed.
//! A page has no such proof on a request, so its token, when it is bound to a key, is taken only
//! with that key's proof of the request (docs/RELAY.md, "A bound token").

use crate::Clock;
use crate::keys::{HeldKeys, KEYS_KEPT};
use crate::ports::{Entropy, IssuerKeys, ProofReader, Ticks, TokenRead, TokenReader};
use crate::possession::Taken;
use relay_domain::{
    Challenge, Challenged, Close, Crypto, Policy, ProofFor, Proven, Refusal, Span, Sub, TokenClaims,
};
use std::sync::Arc;

/// The gate's settings.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct GateConfig {
    /// Whose tokens, for which audience, from which clients.
    pub policy: Policy,
    /// How long a device has to answer the challenge.
    pub proof: Span,
    /// The least time between two fetches of the issuer's keys.
    pub keys_refetch: Span,
}

/// A token admitted: its account, the SHA-256 of the token, which the proof is bound to, when it
/// expires and the client it was issued to, which a token that renews the link must share.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Admitted {
    /// The account the token speaks for.
    pub account: Sub,
    /// SHA-256 of the token.
    pub token_digest: [u8; 32],
    /// Its `exp`, in Unix seconds.
    pub exp: u64,
    /// Its `client_id`.
    pub client: String,
    /// Its `gid`: the grant (the sign-in) it was issued under, when the issuer names one.
    pub grant: Option<String>,
}

/// The access token a request shows, and the proof of its key when it came as `DPoP`.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Shown {
    /// The token.
    pub token: String,
    /// The proof, when the request presents the token as a bound one.
    pub proof: Option<Proof>,
}

impl Shown {
    /// `token` shown alone, as `Bearer`.
    pub fn bearer(token: impl Into<String>) -> Self {
        Self {
            token: token.into(),
            proof: None,
        }
    }
}

/// A request's proof of its token's key.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Proof {
    /// The `DPoP` header's value; empty when there was none, or several.
    pub text: String,
    /// The request's method.
    pub method: String,
    /// The endpoint, as a path under the relay's address, with no query.
    pub path: String,
}

/// Admits connections.
pub struct Gate {
    config: GateConfig,
    clock: Arc<dyn Clock>,
    ticks: Arc<dyn Ticks>,
    entropy: Arc<dyn Entropy>,
    crypto: Arc<dyn Crypto>,
    reader: Arc<dyn TokenReader>,
    proofs: Arc<dyn ProofReader>,
    taken: Taken,
    keys: HeldKeys,
}

/// The gate's ports.
pub struct GatePorts {
    /// The wall clock, for a token's `exp`.
    pub clock: Arc<dyn Clock>,
    /// The relay's clock, for the proof's deadline.
    pub ticks: Arc<dyn Ticks>,
    /// Challenges.
    pub entropy: Arc<dyn Entropy>,
    /// The proof's digest and signature.
    pub crypto: Arc<dyn Crypto>,
    /// Access tokens.
    pub reader: Arc<dyn TokenReader>,
    /// Proofs of a bound token's key.
    pub proofs: Arc<dyn ProofReader>,
    /// The issuer's keys.
    pub issuer: Arc<dyn IssuerKeys>,
}

impl Gate {
    /// The path of the relay's address, `/relay` or empty: the prefix of its endpoints.
    #[must_use]
    pub fn path(&self) -> &str {
        self.config.policy.address.path()
    }

    /// A gate with `config` over `ports`; no key is fetched yet.
    #[must_use]
    pub fn new(config: GateConfig, ports: GatePorts) -> Self {
        let keys = HeldKeys::new(ports.issuer, Arc::clone(&ports.ticks), config.keys_refetch);
        Self {
            config,
            clock: ports.clock,
            ticks: ports.ticks,
            entropy: ports.entropy,
            crypto: ports.crypto,
            reader: ports.reader,
            proofs: ports.proofs,
            taken: Taken::default(),
            keys,
        }
    }

    /// Fetches the issuer's keys when they may be fetched now; whether keys are known after.
    pub async fn warm(&self) -> bool {
        self.keys.refetch().await.is_some()
    }

    /// The account `token` speaks for.
    ///
    /// # Errors
    /// Why it is refused; `KeysUnavailable` while no key could be fetched yet.
    pub async fn admit(&self, token: &str) -> Result<Admitted, Refusal> {
        let claims = self.claims(token).await?;
        let account = self.config.policy.admit(&claims, self.clock.now())?;
        Ok(self.admitted(token, account, claims))
    }

    /// The account the token `shown` speaks for, a device's or a page's (`true`), its signature
    /// verified once. A page's bound token needs its key's proof; a device's does not, since a
    /// device proves its own key on the socket.
    ///
    /// # Errors
    /// Why it is refused; `KeysUnavailable` while no key could be fetched yet.
    pub async fn admit_either(&self, shown: &Shown) -> Result<(Admitted, bool), Refusal> {
        let claims = self.claims(&shown.token).await?;
        let now = self.clock.now();
        let (account, page) = match self.config.policy.admit(&claims, now) {
            Ok(account) => (account, false),
            Err(Refusal::OtherClient) => (self.config.policy.admit_page(&claims, now)?, true),
            Err(refusal) => return Err(refusal),
        };
        let jkt = claims.jkt.clone();
        let admitted = self.admitted(&shown.token, account, claims);
        let proven = match (jkt, &shown.proof) {
            (Some(jkt), Some(proof)) => self.possessed(&jkt, proof, &admitted.token_digest),
            (Some(_), None) => !page,
            (None, proof) => proof.is_none(),
        };
        if proven {
            Ok((admitted, page))
        } else {
            Err(Refusal::BadProof)
        }
    }

    /// Whether `proof` is by the key `jkt`, of its own request with the token of `digest`, and
    /// taken for the first time.
    fn possessed(&self, jkt: &str, proof: &Proof, digest: &[u8; 32]) -> bool {
        let now = self.clock.now();
        let address = format!("{}{}", self.config.policy.address.as_str(), proof.path);
        let request = ProofFor {
            jkt,
            method: &proof.method,
            address: &address,
            token: &self.proofs.named(digest),
        };
        self.proofs
            .read(&proof.text)
            .filter(|read| read.is_of(&request, now))
            .is_some_and(|read| self.taken.first(&read, self.crypto.as_ref(), now))
    }

    fn admitted(&self, token: &str, account: Sub, claims: TokenClaims) -> Admitted {
        let token_digest = self.crypto.sha256(token.as_bytes());
        Admitted {
            account,
            token_digest,
            exp: claims.exp,
            client: claims.client_id,
            grant: claims.gid,
        }
    }

    /// SHA-256 of `bytes`, through the relay's crypto port.
    #[must_use]
    pub fn sha256(&self, bytes: &[u8]) -> [u8; 32] {
        self.crypto.sha256(bytes)
    }

    /// Whether `client` is one of the pages' clients.
    #[must_use]
    pub fn is_page_client(&self, client: &str) -> bool {
        self.config
            .policy
            .pages
            .iter()
            .any(|c| c.as_str() == client)
    }

    /// The wall clock's now, in Unix seconds: a ticket lives to its bearer's `exp` at most.
    #[must_use]
    pub fn unix_now(&self) -> u64 {
        self.clock.now().secs()
    }

    /// A newer token for a link admitted as `admitted`: its `exp`, when it is admitted on its own
    /// and speaks for the same account through the same client.
    ///
    /// # Errors
    /// Why it is refused; `BadToken` for another account, `OtherClient` for another client.
    pub async fn renew(&self, token: &str, admitted: &Admitted) -> Result<u64, Refusal> {
        let fresh = self.admit(token).await?;
        if fresh.account != admitted.account {
            Err(Refusal::BadToken)
        } else if fresh.client != admitted.client {
            Err(Refusal::OtherClient)
        } else {
            Ok(fresh.exp)
        }
    }

    /// The claims of `token`, signed by a key of the issuer.
    async fn claims(&self, token: &str) -> Result<TokenClaims, Refusal> {
        let keys = self.keys.current().await.ok_or(Refusal::KeysUnavailable)?;
        let read = match self.reader.read(token, &keys) {
            TokenRead::UnknownKey => match self.keys.refetch().await {
                Some(fresh) => self.reader.read(token, &fresh),
                None => TokenRead::UnknownKey,
            },
            other @ (TokenRead::Claims(_) | TokenRead::Bad) => other,
        };
        match read {
            TokenRead::Claims(claims) => Ok(claims),
            TokenRead::UnknownKey => Err(Refusal::UnknownKey),
            TokenRead::Bad => Err(Refusal::BadToken),
        }
    }

    /// The claims of `token` when a key already held signed it, whether or not they are admitted:
    /// what a refusal's log line may name (its client and grant), never the token. Fetches no
    /// key, so a token cannot make the relay ask the issuer for the sake of a log line.
    #[must_use]
    pub fn signed_claims(&self, token: &str) -> Option<TokenClaims> {
        let keys = self.keys.held(KEYS_KEPT)?;
        match self.reader.read(token, &keys) {
            TokenRead::Claims(claims) => Some(claims),
            TokenRead::UnknownKey | TokenRead::Bad => None,
        }
    }

    /// The challenge for an admitted connection, due by the proof's deadline.
    #[must_use]
    pub fn challenge(&self, admitted: Admitted) -> Challenged {
        let challenge = Challenge::new(self.entropy.bytes());
        let now = self.ticks.now();
        Challenged::new(
            admitted.account,
            admitted.token_digest,
            challenge,
            now,
            self.config.proof,
        )
    }

    /// The device's answer to `challenged`: its Ed25519 public key and signature.
    ///
    /// # Errors
    /// `Close::Proof` when the signature does not verify or came after the deadline.
    pub fn prove(
        &self,
        challenged: Challenged,
        key: &[u8; 32],
        signature: &[u8; 64],
    ) -> Result<Proven, Close> {
        let message = challenged.message(&self.config.policy.address);
        let signed = self.crypto.verify(key, &message, signature);
        let key_digest = self.crypto.sha256(key);
        challenged.answered((key, &key_digest), signed, self.ticks.now())
    }
}

#[cfg(test)]
#[path = "gate_tests.rs"]
pub(crate) mod tests;
