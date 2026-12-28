//! An app that signs in itself over real sockets (docs/RELAY.md, "A bound token"): its token is
//! bound to a key of its own and every request carries that key's proof; a ticket asked so opens a
//! socket to a machine as any page's does; and without the proof, or with one used before, the
//! token is worth nothing.

use super::harness::{APP, Device, Lab, PAGE, PATH, next_binary};
use super::page::{Answer, connect_to};
use super::pages::dialled;
use futures_util::SinkExt as _;
use relay_application::Clock as _;
use relay_crypto::SystemClock;
use relay_testkit::ProofKey;
use serde_json::json;
use tokio_tungstenite::tungstenite::Message;

/// An app: its key and its token.
struct App {
    key: ProofKey,
    token: String,
}

impl App {
    fn new(lab: &Lab, sub: &str) -> Self {
        let key = ProofKey::new(7).unwrap();
        let now = SystemClock.now().secs();
        let claims = json!({
            "iss": super::harness::ISSUER, "aud": lab.origin, "scope": "openid", "sub": sub,
            "client_id": "code-app", "gid": "g", "iat": now, "exp": now + 600, "jti": "t",
            "cnf": {"jkt": key.jkt()},
        });
        let token = lab.issuer.sign("at+jwt", &claims);
        Self { key, token }
    }

    /// The proof of `method path` named `jti`, made `ago` seconds ago.
    fn proof(&self, lab: &Lab, method: &str, path: &str, (jti, ago): (&str, u64)) -> String {
        let address = format!("{}{path}", lab.origin);
        let iat = SystemClock.now().secs() - ago;
        self.key.proof((method, &address), &self.token, iat, jti)
    }
}

/// `method path` with `credential` and the proof headers `proofs`, from the app's own origin.
async fn call(
    lab: &Lab,
    (method, path): (&str, &str),
    credential: &str,
    proofs: &[&str],
    body: &str,
) -> Answer {
    let proofs: Vec<_> = proofs.iter().map(|p| format!("DPoP: {p}\r\n")).collect();
    let proofs = proofs.concat();
    let length = body.len();
    let request = format!(
        "{method} {PATH}{path} HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: {APP}\r\nAuthorization: {credential}\r\n{proofs}Content-Type: application/json\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}"
    );
    lab.raw(&request).await
}

#[tokio::test]
async fn an_app_reaches_a_machine_by_its_bound_token_and_its_keys_proofs() {
    let lab = Lab::start().await;
    let (machine, window) = (Device::new(1), Device::new(2));
    let mut link = lab.link("a", &machine, "desk").await;
    lab.trust("a", &window).await;
    let app = App::new(&lab, "a");
    let bound = format!("DPoP {}", app.token);
    let proof = app.proof(&lab, "GET", "/v1/computers", ("1", 0));
    let listed = call(&lab, ("GET", "/v1/computers?wait=0"), &bound, &[&proof], "").await;
    assert_eq!(listed.status, 200, "{}", listed.head);
    assert_eq!(listed.header("access-control-allow-origin"), Some(APP));
    assert_eq!(
        listed.header("access-control-expose-headers"),
        Some("revision, date")
    );
    let proof = app.proof(&lab, "POST", "/v1/ticket", ("2", 0));
    let asked = connect_to(&machine);
    let ticket = call(&lab, ("POST", "/v1/ticket"), &bound, &[&proof], &asked).await;
    assert_eq!(ticket.status, 200, "{}", ticket.head);
    let ticket = ticket.body["ticket"].as_str().unwrap();
    let path = format!("/v1/connect/{}", machine.id());
    let mut client = lab
        .ticketed((&path, ticket), &app.token, &window, APP)
        .await;
    let mut stream = dialled(&lab, &mut link, &machine).await;
    client.send(Message::binary(vec![7])).await.unwrap();
    assert_eq!(next_binary(&mut stream).await, vec![7]);
}

#[tokio::test]
async fn an_apps_token_without_its_keys_fresh_proof_is_401() {
    let lab = Lab::start().await;
    let app = App::new(&lab, "a");
    let ask = ("GET", "/v1/machines");
    let bound = format!("DPoP {}", app.token);
    let bearer = format!("Bearer {}", app.token);
    let good = app.proof(&lab, "GET", "/v1/machines", ("1", 0));
    let taken = call(&lab, ask, &bound, &[&good], "").await;
    assert_eq!(taken.status, 200, "{}", taken.head);
    let of = |method: &str, path: &str, when| app.proof(&lab, method, path, when);
    let (two, three) = (of("GET", ask.1, ("2", 0)), of("GET", ask.1, ("3", 0)));
    let old = of("GET", ask.1, ("4", 90));
    let other_method = of("POST", ask.1, ("5", 0));
    let other_path = of("GET", "/v1/log", ("6", 0));
    let refused: [(&str, &[&str]); 8] = [
        (&bound, &[&good]),
        (&bound, &[]),
        (&bound, &[&two, &three]),
        (&bound, &[&old]),
        (&bound, &[&other_method]),
        (&bound, &[&other_path]),
        (&bearer, &[]),
        (&bearer, &[&two]),
    ];
    for (credential, proofs) in refused {
        let answer = call(&lab, ask, credential, proofs, "").await;
        assert_eq!(answer.status, 401, "{proofs:?}");
        let why = answer.header("www-authenticate").unwrap();
        assert!(
            why.starts_with("dpop error=\"invalid_dpop_proof\""),
            "{why}"
        );
    }
    // The page's token of another client is bound to nothing, and takes no proof.
    let page = format!("DPoP {}", lab.page_token("a"));
    assert_eq!(call(&lab, ask, &page, &[&two], "").await.status, 401);
    // The app's token is no other page's: its origin is its own.
    let from = |origin: &str, jti| {
        let proof = app.proof(&lab, "GET", ask.1, (jti, 0));
        format!(
            "GET {PATH}/v1/machines HTTP/1.1\r\nHost: 127.0.0.1\r\nOrigin: {origin}\r\nAuthorization: {bound}\r\nDPoP: {proof}\r\nConnection: close\r\n\r\n"
        )
    };
    assert_eq!(lab.raw(&from(PAGE, "8")).await.status, 403);
    assert_eq!(lab.raw(&from(APP, "9")).await.status, 200);
}
