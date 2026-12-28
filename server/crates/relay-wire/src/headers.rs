//! The two request headers the relay reads (docs/RELAY.md, "Admission"):
//! `Sec-WebSocket-Protocol`, which must offer `localix-relay.v2`, and `Authorization`, whose
//! token is the access token, as `Bearer` or, bound to a key, as `DPoP`.

/// The relay's one subprotocol.
pub const SUBPROTOCOL: &str = "localix-relay.v2";

/// Whether the values of `Sec-WebSocket-Protocol` (each a comma-separated list) offer ours.
pub fn offers_subprotocol<'a>(values: impl IntoIterator<Item = &'a str>) -> bool {
    values
        .into_iter()
        .flat_map(|v| v.split(','))
        .any(|p| p.trim() == SUBPROTOCOL)
}

/// An `Authorization` value: how its access token is presented.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Credential<'a> {
    /// `Bearer <token>`.
    Bearer(&'a str),
    /// `DPoP <token>`: bound to a key, whose proof is in the `DPoP` header (RFC 9449 7.1).
    Dpop(&'a str),
}

/// The token of an `Authorization` value and how it is presented; a scheme is read without case.
#[must_use]
pub fn credential(value: &str) -> Option<Credential<'_>> {
    let dpop = || word_after("dpop", value).map(Credential::Dpop);
    bearer(value).map(Credential::Bearer).or_else(dpop)
}

/// The token of an `Authorization: Bearer <token>` value; the scheme is read without case
/// (RFC 6750 2.1), the token is one non-empty word.
#[must_use]
pub fn bearer(value: &str) -> Option<&str> {
    word_after("bearer", value)
}

/// The one word after `scheme`, itself read without case.
fn word_after<'a>(scheme: &str, value: &'a str) -> Option<&'a str> {
    let (said, token) = value.split_once(' ')?;
    let token = token.trim_start_matches(' ');
    let word = !token.is_empty() && !token.contains(char::is_whitespace);
    (said.eq_ignore_ascii_case(scheme) && word).then_some(token)
}

#[cfg(test)]
#[path = "headers_tests.rs"]
mod tests;
