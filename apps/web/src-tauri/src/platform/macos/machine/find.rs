//! This Mac's localixd, as the app starts and mends it: `serve` made to run when none answers, by the
//! copy the keeper chooses (`keeper.rs`), installed first when there is none: `localixd acp` with
//! nothing to say starts one in the background and ends. A copy that cannot start for being behind
//! (a store a newer one wrote) is brought up to date once and tried again. A `serve` older than that
//! copy is replaced by the copy itself, which does so at a client's greeting (`acp`, localixd's
//! `bridge/opening.rs`) unless it still runs somebody's work; then a person says so (`force`). No
//! account has a part in any of it. Why none runs is what localixd said last, kept by the keeper for
//! the page. Where `serve` listens and the login shell's PATH (an app started from the Finder has only
//! the system's) are the SDK's to say.

use std::ffi::OsStr;
use std::io::Write as _;
use std::os::unix::net::UnixStream;
use std::path::Path;
use std::process::{Command, Output, Stdio};
use std::sync::Mutex;
use std::time::Duration;

use localixd_sdk::find::{login_path, socket};

use super::super::keeper::{Keeper, Step, Updated, held};

/// Serializes `start()` calls so `begin()` and concurrent `machine_open()` never race.
static STARTING: Mutex<()> = Mutex::new(());

/// How long `acp` may take to have its `serve` listening: it waits 20 s itself.
const START_MOST: Duration = Duration::from_secs(25);
/// Why this Mac's localixd is not reached.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Unreached {
    /// No copy anywhere the app looks, and none could be installed: why.
    NotInstalled(String),
    /// The home is not known (no `HOME`).
    NoHome,
    /// The copy found did not start its `serve`: why.
    NotStarted(String),
    /// The socket did not take the connection: why.
    Socket(String),
}

/// What the page says while nothing answers: the page's connection is made again as the network
/// comes back, and with it the install.
const OFFLINE: &str =
    "Localix’s server could not be reached. Setup goes on by itself once the network is back.";

/// What it says where the server answered and did not give the download.
const REFUSED: &str = "Localix’s server did not give the download. Try again in a while.";

/// How curl begins its word where nothing answered at all, by its exit code: no name found, no
/// connection made, none in time, or one cut off.
const UNANSWERED: [&str; 7] = ["(5)", "(6)", "(7)", "(28)", "(35)", "(52)", "(56)"];

/// What curl says where the server did answer, and refused: over HTTP/2 the system's curl ends such
/// an answer as a connection cut off.
const ANSWERED: &str = "The requested URL returned error";

impl Unreached {
    /// What the page tells a person: a download that did not come in plain words, else
    /// [`Self::said`].
    fn told(&self) -> String {
        let Self::NotInstalled(why) = self else {
            return self.said();
        };
        let Some((_, curl)) = why.split_once(" was not fetched: ") else {
            return self.said();
        };
        let unanswered = UNANSWERED.iter().any(|code| curl.starts_with(code));
        if unanswered && !curl.contains(ANSWERED) {
            OFFLINE.to_owned()
        } else {
            REFUSED.to_owned()
        }
    }

    /// Why, whole: for the log and a connection's detail.
    pub(crate) fn said(&self) -> String {
        match self {
            Self::NotInstalled(why) => format!("localixd could not be installed: {why}"),
            Self::NoHome => "this Mac’s home folder is not known".into(),
            Self::NotStarted(why) => format!("localixd did not start: {why}"),
            Self::Socket(why) => format!("localixd did not answer: {why}"),
        }
    }
}

/// The greeting a copy judges the running `serve` by; what it answers is read for one thing alone.
const HELLO: &str = concat!(
    r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":2,"#,
    r#""info":{"name":"localix-code","version":"1"},"capabilities":{}}}"#,
    "\n"
);

/// What the answer to [`HELLO`] carries when an older `serve` was left to run its work.
const KEPT: &str = "\"ai.localix/outdated\"";

/// Whether a `serve` listens now.
fn answers() -> bool {
    socket().is_some_and(|socket| UnixStream::connect(socket).is_ok())
}

/// Makes `serve` run where none does: by the copy the keeper chooses, installed now when there is
/// none. Why it does not is told to the page as well.
pub(crate) fn start(keeper: &Keeper) -> Result<(), Unreached> {
    let _guard = held(&STARTING);
    if answers() {
        keeper.stands(None);
        return Ok(());
    }
    let started = started(keeper);
    keeper.stands(started.as_ref().err().map(Unreached::told));
    started
}

/// Makes the `serve` that runs one of the copy a connection would start now; whether an older one
/// was left as it still runs work. `force`: the person had that work ended.
pub(crate) fn mend(keeper: &Keeper, force: bool) -> Result<bool, Unreached> {
    if !answers() {
        return start(keeper).map(|()| false);
    }
    let _guard = held(&STARTING);
    let path = login_path();
    let ran = keeper
        .ready(path.as_deref())
        .map_err(Unreached::NotInstalled)
        .and_then(|found| {
            if force {
                run(&found.program, &["stop"], path.as_deref(), "")?;
                return started(keeper).map(|()| false);
            }
            keeper.at(Step::Start);
            let greeted = run(&found.program, &["acp"], path.as_deref(), HELLO)?;
            Ok(String::from_utf8_lossy(&greeted.stdout).contains(KEPT))
        });
    keeper.stands(ran.as_ref().err().map(Unreached::told));
    ran
}

/// The keeper's copy asked to start its `serve`; once more by a newer copy where there is one.
fn started(keeper: &Keeper) -> Result<(), Unreached> {
    let first = asked(keeper);
    if matches!(first, Err(Unreached::NotStarted(_)))
        && matches!(keeper.update(), Updated::Installed(_))
    {
        return asked(keeper);
    }
    first
}

fn asked(keeper: &Keeper) -> Result<(), Unreached> {
    let path = login_path();
    let found = keeper
        .ready(path.as_deref())
        .map_err(Unreached::NotInstalled)?;
    keeper.at(Step::Start);
    let ended = run(&found.program, &["acp"], path.as_deref(), "")?;
    // It ends well also where it could start none and served in its own process.
    if ended.status.success() && answers() {
        return Ok(());
    }
    let said = last_words(&String::from_utf8_lossy(&ended.stderr));
    Err(Unreached::NotStarted(said.unwrap_or_else(|| {
        format!("localixd acp ended {}", ended.status)
    })))
}

/// What a copy said last for a person: its log's lines are JSON, its errors begin with its name.
fn last_words(stderr: &str) -> Option<String> {
    let line = stderr
        .lines()
        .map(str::trim)
        .rfind(|line| !line.is_empty() && !line.starts_with('{'))?;
    Some(line.strip_prefix("localixd: ").unwrap_or(line).to_owned())
}

/// `program` run with `args` and `input` to its end, within [`START_MOST`].
fn run(
    program: &Path,
    args: &[&str],
    path: Option<&OsStr>,
    input: &'static str,
) -> Result<Output, Unreached> {
    let mut command = Command::new(program);
    if let Some(path) = path {
        command.env("PATH", path);
    }
    command.args(args);
    run_within(command, input, START_MOST).map_err(Unreached::NotStarted)
}

/// How `command` ended and what it wrote, given `input`, when it ends within `most`.
fn run_within(mut command: Command, input: &str, most: Duration) -> Result<Output, String> {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|why| why.to_string())?;
    let pid = child.id();
    // A few hundred bytes, which a pipe holds: one that does not read them says why as it ends.
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(input.as_bytes());
    }
    let (done, waited) = std::sync::mpsc::sync_channel(1);
    std::thread::spawn(move || drop(done.send(child.wait_with_output())));
    match waited.recv_timeout(most) {
        Ok(ended) => ended.map_err(|why| why.to_string()),
        Err(_) => Err(stopped(pid, most)),
    }
}

/// A child that ran too long is stopped, and that is said.
fn stopped(pid: u32, most: Duration) -> String {
    let _ = Command::new("/bin/kill")
        .args(["-9", &pid.to_string()])
        .status();
    format!("it did not end in {} s", most.as_secs())
}

#[cfg(test)]
mod tests {
    use super::{OFFLINE, REFUSED, Unreached, last_words, run_within};
    use std::process::Command;
    use std::time::Duration;

    #[test]
    fn a_child_is_heard_to_its_end_and_a_late_one_is_stopped() {
        let sh = |line: &str| {
            let mut command = Command::new("/bin/sh");
            command.args(["-c", line]);
            command
        };
        let most = Duration::from_secs(10);
        let ended = run_within(sh("read -r said; echo $said; exit 3"), "said\n", most);
        let ended = ended.map(|out| (out.status.code(), out.stdout));
        assert_eq!(ended, Ok((Some(3), b"said\n".to_vec())));
        let late = run_within(sh("exec sleep 5"), "", Duration::from_millis(200));
        assert_eq!(late.map(drop), Err("it did not end in 0 s".to_owned()));
    }

    #[test]
    fn why_it_did_not_start_is_its_last_words_and_never_its_log() {
        let said = concat!(
            "{\"level\":\"warn\",\"event\":\"serve.not_started\"}\n",
            "localixd: the store: written by a newer localixd\n",
            "{\"level\":\"info\"}\n\n",
        );
        let words = last_words(said);
        assert_eq!(
            words.as_deref(),
            Some("the store: written by a newer localixd")
        );
        assert_eq!(last_words("{\"level\":\"warn\"}\n"), None);
    }

    #[test]
    fn a_page_reads_that_the_network_is_away_and_never_an_address_or_a_tool() {
        let away = "https://dl.localix.ai/localixd/latest was not fetched: (7) Failed to connect";
        for code in ["(5)", "(6)", "(7)", "(28)", "(35)", "(52)", "(56)"] {
            let why = Unreached::NotInstalled(away.replace("(7)", code));
            assert_eq!(why.told(), OFFLINE, "{code}");
            assert!(why.said().contains(code), "the log keeps all of it");
        }
        for code in ["(22)", "(56)"] {
            let why = format!("x was not fetched: {code} The requested URL returned error: 404");
            let refused = Unreached::NotInstalled(why);
            assert_eq!(refused.told(), REFUSED);
        }
        let full = Unreached::NotStarted("the disk is full".into());
        assert_eq!(full.told(), full.said());
    }
}
