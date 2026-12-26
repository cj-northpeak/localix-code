//! What a connection writes, when whoever asked did not wait for it, or the other end writes too.
#![allow(
    clippy::unwrap_used,
    clippy::indexing_slicing,
    reason = "messages made for a test: a broken one fails it"
)]

use std::pin::pin;
use std::task::{Context, Poll, Waker};

use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt as _, AsyncWriteExt as _, BufReader};

use super::Connection;
use crate::protocol::agent;
use crate::protocol::types::{
    ClientCapabilities, ContentBlock, Implementation, PromptRequest, TextContent,
};

fn prompt(text: &str) -> PromptRequest {
    let says = ContentBlock::Text(TextContent::new(text.to_owned()));
    PromptRequest::new("a".to_owned(), vec![says])
}

#[tokio::test]
async fn a_request_let_go_half_written_is_written_whole_before_the_next() {
    let (ours, theirs) = tokio::io::duplex(1024);
    let (reader, writer) = tokio::io::split(ours);
    let (theirs, mut answers) = tokio::io::split(theirs);
    let mut lines = BufReader::new(theirs).lines();
    let mut next = async || {
        let line = lines.next_line().await.unwrap().unwrap();
        serde_json::from_str::<Value>(&line).unwrap()
    };
    let us = Implementation::new("t".to_owned(), "0".to_owned());
    let greeting = Connection::over(reader, writer, us, ClientCapabilities::new());
    let greeted = async {
        let hello = next().await;
        let result = json!({"protocolVersion": 2, "info": {"name": "d", "version": "0"},
            "capabilities": {}});
        let answer = json!({"jsonrpc": "2.0", "id": hello["id"], "result": result});
        let answer = format!("{answer}\n");
        answers.write_all(answer.as_bytes()).await.unwrap();
    };
    let (connection, ()) = tokio::join!(greeting, greeted);
    let mut connection = connection.unwrap();

    let long = "x".repeat(4000);
    {
        let long = prompt(&long);
        let asked = pin!(connection.request::<agent::SessionPrompt>(&long));
        let mut cx = Context::from_waker(Waker::noop());
        assert!(matches!(asked.poll(&mut cx), Poll::Pending));
    }
    let short = prompt("short");
    let asked = connection.request::<agent::SessionPrompt>(&short);
    let read = async { (next().await, next().await) };
    let (first, second) = tokio::select! {
        read = read => read,
        _ = asked => unreachable!("nobody answers it"),
    };
    assert_eq!(first["params"]["prompt"][0]["text"], long.as_str());
    assert_eq!(second["params"]["prompt"][0]["text"], "short");
}

#[tokio::test]
async fn two_ends_that_write_at_once_do_not_wait_for_each_other() {
    let (ours, theirs) = tokio::io::duplex(1024);
    let (reader, writer) = tokio::io::split(ours);
    // As the bridge does: it reads nothing while a line of its own is on its way.
    let other = tokio::spawn(async move {
        let mut theirs = BufReader::new(theirs);
        let mut line = String::new();
        theirs.read_line(&mut line).await.unwrap();
        let hello = serde_json::from_str::<Value>(&line).unwrap();
        let result = json!({"protocolVersion": 2, "info": {"name": "d", "version": "0"},
            "capabilities": {}});
        let answer = json!({"jsonrpc": "2.0", "id": hello["id"], "result": result});
        let told = json!({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "a",
            "update": {"sessionUpdate": "agent_message_chunk", "messageId": "m",
                "content": {"type": "text", "text": "y".repeat(8000)}}}});
        let both = format!("{answer}\n{told}\n");
        theirs.write_all(both.as_bytes()).await.unwrap();
        line.clear();
        theirs.read_line(&mut line).await.unwrap();
        let asked = serde_json::from_str::<Value>(&line).unwrap();
        let answer = json!({"jsonrpc": "2.0", "id": asked["id"], "result": {"messageId": "m"}});
        let answer = format!("{answer}\n");
        theirs.write_all(answer.as_bytes()).await.unwrap();
    });
    let us = Implementation::new("t".to_owned(), "0".to_owned());
    let greeting = Connection::over(reader, writer, us, ClientCapabilities::new());
    let mut connection = greeting.await.unwrap();
    let long = prompt(&"x".repeat(8000));
    let asked = connection.request::<agent::SessionPrompt>(&long);
    let asked = tokio::time::timeout(std::time::Duration::from_secs(5), asked);
    assert!(asked.await.expect("neither end reads").is_ok());
    // What was told meanwhile is kept, and is there at once.
    assert!(connection.heard_already().is_some());
    other.await.unwrap();
}
