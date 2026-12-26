//! The person's localixd: the connections to it, and what a person is told where there is none.

use std::path::PathBuf;

use localixd_sdk::protocol::types::{ClientCapabilities, Implementation};
use localixd_sdk::{ConnectError, Failed, Localixd, NoAnswer, Picture};
use tokio::process::Command;

use crate::contract::{Kind, Problem};

const OLD: &str = "localixd is out of date";
/// What localixd says of a session where no agent is there for it: its words, as it has no code for this.
const NO_AGENT: &str = "no harness can run on this machine";

impl From<NoAnswer> for Problem {
    fn from(why: NoAnswer) -> Self {
        match why {
            NoAnswer::OlderDaemon => Self::new(Kind::Update, OLD),
            NoAnswer::Failed(Failed::Closed) => Self::new(Kind::Other, "localixd went away"),
            why if no_agent(&why) => Self::new(Kind::Agent, "No agent was found on this computer"),
            // What was asked of localixd is no word for a person; what it says of it is, where it says more than the kind.
            NoAnswer::Failed(Failed::Refused { error, .. }) => {
                let told = error.data.as_ref().and_then(serde_json::Value::as_str);
                Self::new(Kind::Other, told.unwrap_or(&error.message))
            }
            other => Self::of(&other),
        }
    }
}

/// The way to localixd. By default the person's own: where it is and the PATH its agents are found by are looked for at
/// every connection, as it may have been installed or replaced since.
#[derive(Clone, Debug, Default)]
pub struct Daemon {
    program: Option<PathBuf>,
}

impl Daemon {
    /// The one at `program`, in place of the person's: a test's.
    #[must_use]
    pub fn at(program: PathBuf) -> Self {
        Self {
            program: Some(program),
        }
    }

    pub(crate) async fn open(&self) -> Result<Localixd, Problem> {
        let us = Implementation::new(
            env!("CARGO_PKG_NAME").to_owned(),
            env!("CARGO_PKG_VERSION").to_owned(),
        );
        let opened = Localixd::start(self.command().await?, us, ClientCapabilities::new()).await;
        opened.map_err(|why| match why {
            ConnectError::Unfit(_) => Problem::new(Kind::Update, OLD),
            other => Problem::of(&other),
        })
    }

    async fn command(&self) -> Result<Command, Problem> {
        if let Some(program) = &self.program {
            let mut command = Command::new(program);
            command.arg("acp");
            return Ok(command);
        }
        let missing = |_| Problem::new(Kind::Install, "localixd is not installed");
        localixd_sdk::command().await.map_err(missing)
    }
}

fn no_agent(why: &NoAnswer) -> bool {
    let NoAnswer::Failed(Failed::Refused { error, .. }) = why else {
        return false;
    };
    let told = error.data.as_ref().and_then(serde_json::Value::as_str);
    told == Some(NO_AGENT)
}

/// A JPEG as the question carries it.
pub(crate) fn picture(jpeg: &[u8]) -> Picture {
    use base64::Engine as _;
    Picture {
        kind: "image/jpeg".to_owned(),
        data: base64::engine::general_purpose::STANDARD.encode(jpeg),
    }
}

#[cfg(test)]
mod tests {
    use super::{Kind, NoAnswer, Problem};

    #[test]
    fn a_localixd_too_old_is_to_be_replaced_and_nothing_else_is() {
        assert_eq!(Problem::from(NoAnswer::OlderDaemon).kind, Kind::Update);
        assert_eq!(Problem::from(NoAnswer::Reached).kind, Kind::Other);
    }
}
