//! The access token of a request (docs/RELAY.md, "Admission", "Pages"): a device's, or a device's
//! or a page's, admitted by the gate or refused `401` (`503` while the issuer's keys are not known
//! yet; `403` for a page's token from an origin served for another client). A refusal is counted
//! and logged with the endpoint and its reason, and, when a key the relay holds signed the token
//! (an expired one, another client's), the client it was issued to and the device whose link is
//! up under its grant (docs/RELAY.md, "What the relay sees and logs"): never the token.

use crate::relay::Relay;
use crate::trail;
use crate::upgrade::Turned;
use axum::body::Body;
use axum::http::{HeaderMap, Request, header};
use relay_application::{Admitted, Proof, Shown};
use relay_domain::{Refusal, Sub};
use relay_wire::{Credential, bearer, credential};

/// The request's bearer token, when it has one.
fn token_of(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(bearer)
}

/// What a request for a device's or a page's endpoint shows: its token, with the proof of its key
/// when it is presented as bound, and the origin it comes from. Taken from the request at once, so
/// nothing of its body is held while the token is judged.
pub(crate) struct Showing {
    shown: Option<Shown>,
    origin: Option<String>,
}

impl Showing {
    /// What `req` shows.
    pub(crate) fn of(req: &Request<Body>) -> Self {
        let headers = req.headers();
        let text = |name| headers.get(name).and_then(|v| v.to_str().ok());
        let shown = text(header::AUTHORIZATION)
            .and_then(credential)
            .map(|credential| match credential {
                Credential::Bearer(token) => Shown::bearer(token),
                Credential::Dpop(token) => Shown {
                    token: token.to_owned(),
                    proof: Some(Proof {
                        text: one(headers, DPOP),
                        method: req.method().to_string(),
                        path: req.uri().path().to_owned(),
                    }),
                },
            });
        Self {
            shown,
            origin: text(header::ORIGIN).map(str::to_owned),
        }
    }
}

/// The header a proof of possession comes in (RFC 9449 4.1).
const DPOP: &str = "dpop";

/// The one value of the header `name`; empty when there is none, several or one that is no text.
fn one(headers: &HeaderMap, name: &str) -> String {
    let mut all = headers.get_all(name).iter();
    match (all.next().and_then(|v| v.to_str().ok()), all.next()) {
        (Some(value), None) => value.to_owned(),
        (Some(_) | None, _) => String::new(),
    }
}

/// The account of the request's bearer token on `endpoint`, a device's, or the answer that
/// refuses it.
pub(crate) async fn admit(
    relay: &Relay,
    endpoint: &'static str,
    headers: &HeaderMap,
) -> Result<Admitted, Turned> {
    let token = token_of(headers);
    let refusal = match token {
        Some(token) => match relay.gate.admit(token).await {
            Ok(admitted) => return Ok(admitted),
            Err(refusal) => refusal,
        },
        None => Refusal::NoToken,
    };
    Err(turned(relay, endpoint, token, refusal))
}

/// The account of the token `showing` holds on `endpoint`, a device's or a page's (`true`), or the
/// answer that refuses it. Verifies the token's signature once.
pub(crate) async fn admit_either(
    relay: &Relay,
    endpoint: &'static str,
    showing: Showing,
) -> Result<(Admitted, bool), Turned> {
    let Some(shown) = showing.shown else {
        return Err(turned(relay, endpoint, None, Refusal::NoToken));
    };
    let (admitted, page) = relay
        .gate
        .admit_either(&shown)
        .await
        .map_err(|refusal| turned(relay, endpoint, Some(&shown.token), refusal))?;
    let elsewhere = |o: &str| !relay.pages.serves_for(&admitted.client, o);
    if page && showing.origin.as_deref().is_some_and(elsewhere) {
        relay.metrics.refused("origin");
        trail::turned_away(endpoint, "origin");
        return Err(Turned::Forbidden);
    }
    Ok((admitted, page))
}

/// The answer to a refused `token`, counted and logged by its reason.
fn turned(relay: &Relay, endpoint: &'static str, token: Option<&str>, refusal: Refusal) -> Turned {
    relay.metrics.refused(refusal.label());
    let claims = token.and_then(|t| relay.gate.signed_claims(t));
    // Named from the links held in memory: a refused request never costs a read of the store.
    let device = claims.as_ref().and_then(|c| {
        let grant = c.gid.as_deref()?;
        let account = Sub::new(c.sub.as_str());
        relay.presence.device_of_grant(&account, grant)
    });
    let client = claims.as_ref().map(|c| c.client_id.as_str());
    trail::refused(endpoint, refusal.label(), client, device.as_ref());
    match refusal {
        Refusal::KeysUnavailable => Turned::Unavailable,
        Refusal::BadProof => {
            Turned::Unauthorized("DPoP error=\"invalid_dpop_proof\", algs=\"ES256\"")
        }
        Refusal::NoToken => Turned::Unauthorized("Bearer"),
        Refusal::BadToken
        | Refusal::UnknownKey
        | Refusal::Expired
        | Refusal::OtherIssuer
        | Refusal::OtherAudience
        | Refusal::OtherClient => Turned::Unauthorized("Bearer error=\"invalid_token\""),
    }
}
