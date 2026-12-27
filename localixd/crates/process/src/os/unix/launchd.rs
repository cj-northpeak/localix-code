//! [`Unmarked`] on macOS: a program started by the system (launchd) in place of this process.
//!
//! A browser is an app whose files macOS marks as downloaded (`com.apple.quarantine`), and the
//! mark is the process's: everything a browser's native messaging host starts, however deep, marks
//! every file it makes. A daemon started that way would mark what an agent builds, and Gatekeeper
//! then stops the person's own programs. No documented call lets a process out of it, and taking
//! the mark off files would take it off what really was downloaded, so the start is asked of
//! launchd, whose children carry nothing of who asked.
//!
//! The job is one-shot and lives for the start alone: its file is in the daemon's folder, never in
//! `LaunchAgents`, so nothing starts at the next login. It runs the daemon's hidden command
//! ([`crate::START_COMMAND`]), which connects to a socket in that folder (0700, S4), is told the
//! program with its environment there (it may hold keys, so it is written in no file), starts it
//! in a group of its own with the socket as its output, and takes the job away. The starter reads
//! the program's first line from the socket as it does from a pipe.

use std::ffi::{OsStr, OsString};
use std::fs::{File, OpenOptions};
use std::io::{self, Read as _, Write as _};
use std::os::fd::OwnedFd;
use std::os::unix::ffi::{OsStrExt as _, OsStringExt as _};
use std::os::unix::fs::OpenOptionsExt as _;
use std::os::unix::process::CommandExt as _;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use tokio::io::AsyncWriteExt as _;
use tokio::net::{UnixListener, UnixStream};

use super::Unix;
use crate::os::{Processes as _, START_COMMAND, Unmarked};
use crate::{Ended, Exit, Program, Run};

/// What macOS marks a downloaded file with.
const MARK: &str = "com.apple.quarantine";

const LAUNCHCTL: &str = "/bin/launchctl";

/// How long launchd may take to answer, and then the job to connect.
const WITHIN: Duration = Duration::from_secs(5);

/// The most of `launchctl`'s words read.
const WORDS_BYTES: usize = 4096;

/// The most the job reads of what it is to start: the system's own limit on arguments and
/// environment together (`ARG_MAX`, 1 MiB).
const REQUEST_BYTES: u32 = 1024 * 1024;

/// Variables that say which app a process belongs to: the starter's, untrue of the started.
const STARTERS: [&str; 3] = ["__CFBundleIdentifier", "XPC_SERVICE_NAME", "XPC_FLAGS"];

/// The files of one start, removed when it is over.
struct Files {
    plist: PathBuf,
    socket: PathBuf,
}

impl Drop for Files {
    fn drop(&mut self) {
        for file in [&self.plist, &self.socket] {
            // Not there when the start failed before it was made.
            drop(std::fs::remove_file(file));
        }
    }
}

impl Unmarked for Unix {
    type Output = UnixStream;

    fn marks(folder: &Path) -> bool {
        let path = folder.join(format!("mark.{}", std::process::id()));
        let Ok(file) = private(&path) else {
            return false;
        };
        let mut none = [0_u8; 0];
        let marked = rustix::fs::fgetxattr(&file, MARK, &mut none[..]).is_ok();
        drop(std::fs::remove_file(&path));
        marked
    }

    async fn start(program: &Program, folder: &Path, errors: &File) -> io::Result<UnixStream> {
        let id = std::process::id();
        let label = format!("ai.localix.localixd.start.{id}");
        let domain = format!("gui/{}", rustix::process::getuid().as_raw());
        let target = format!("{domain}/{label}");
        let files = Files {
            plist: folder.join(format!("start.{id}.plist")),
            // No longer than the daemon's own socket, whose path is known to fit.
            socket: folder.join(format!("s{id}.sock")),
        };
        let log = rustix::fs::getpath(errors)?;
        let log = OsStr::from_bytes(log.as_bytes());
        let request = encode(program, log)?;
        let args = [
            program.file(),
            OsStr::new(START_COMMAND),
            files.socket.as_os_str(),
            OsStr::new(&target),
        ];
        let open_files = rustix::process::getrlimit(rustix::process::Resource::Nofile).current;
        // What a start that was killed left under this process's id.
        drop(std::fs::remove_file(&files.plist));
        drop(std::fs::remove_file(&files.socket));
        private(&files.plist)?.write_all(plist(&label, &args, log, open_files)?.as_bytes())?;
        let listener = UnixListener::bind(&files.socket)?;
        launchctl(&[
            OsStr::new("bootstrap"),
            OsStr::new(&domain),
            files.plist.as_os_str(),
        ])
        .await?;
        let told = tokio::time::timeout(WITHIN, async {
            let (mut stream, _) = listener.accept().await?;
            stream.write_all(&request).await?;
            Ok(stream)
        });
        let told = told
            .await
            .unwrap_or_else(|_late| Err(io::Error::other("the job launchd started said nothing")));
        if told.is_err() {
            // The job takes itself away; one that never came is taken away here.
            drop(launchctl(&[OsStr::new("bootout"), OsStr::new(&target)]).await);
        }
        told
    }

    fn begin(args: &[OsString]) -> io::Error {
        let [socket, target] = args else {
            return io::Error::other("a socket and a job are needed");
        };
        if let Err(error) = begin(Path::new(socket)) {
            return error;
        }
        Self::replace_self(OsStr::new(LAUNCHCTL), &["bootout".into(), target.clone()])
    }
}

/// A new file of the owner's alone (S4).
fn private(path: &Path) -> io::Result<File> {
    OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)
}

/// Runs `launchctl` with `args`: an error with its own words when it refused.
async fn launchctl(args: &[&OsStr]) -> io::Result<()> {
    let run = Run::new(Program::new(LAUNCHCTL).args(args))
        .limit(WORDS_BYTES)
        .deadline(WITHIN);
    let output = crate::run(&run).await.map_err(io::Error::other)?;
    if output.ended == Ended::Exit(Exit::Code(0)) {
        return Ok(());
    }
    let words = String::from_utf8_lossy(&output.stderr);
    Err(io::Error::other(format!(
        "launchctl: {:?}: {}",
        output.ended,
        words.trim()
    )))
}

/// The job's half: is told the program on `socket` and starts it, its output that socket.
fn begin(socket: &Path) -> io::Result<()> {
    let mut stream = std::os::unix::net::UnixStream::connect(socket)?;
    stream.set_read_timeout(Some(WITHIN))?;
    let mut size = [0_u8; 4];
    stream.read_exact(&mut size)?;
    let size = u32::from_be_bytes(size);
    if size > REQUEST_BYTES {
        return Err(io::Error::other("the program to start is too long"));
    }
    let mut body = Vec::new();
    io::Read::by_ref(&mut stream)
        .take(size.into())
        .read_to_end(&mut body)?;
    let asked = decode(&body).ok_or_else(|| io::Error::other("the program to start is cut"))?;
    let errors = OpenOptions::new().append(true).open(asked.errors)?;
    let mut command = std::process::Command::new(asked.file);
    command
        .args(asked.args)
        .env_clear()
        .envs(asked.env)
        .process_group(0)
        .stdin(Stdio::null())
        .stdout(Stdio::from(OwnedFd::from(stream)))
        .stderr(errors);
    if !asked.cwd.is_empty() {
        command.current_dir(asked.cwd);
    }
    // Not waited for: it is meant to outlive this process, which becomes `launchctl` now.
    command.spawn().map(drop)
}

/// What the job is told: strings that hold no NUL, as no argument or variable can.
#[derive(Debug, PartialEq, Eq)]
struct Asked {
    errors: OsString,
    cwd: OsString,
    file: OsString,
    args: Vec<OsString>,
    env: Vec<(OsString, OsString)>,
}

/// `program`, its error output appended to `errors`, as the job reads it: the length of the rest
/// (four bytes, big-endian), then the strings, each ended by a NUL: the log, the folder, the
/// file, how many arguments, those, and each variable as `NAME=value`.
fn encode(program: &Program, errors: &OsStr) -> io::Result<Vec<u8>> {
    let mut body = Vec::with_capacity(8 * 1024);
    let mut put = |parts: &[&OsStr]| {
        for part in parts {
            body.extend_from_slice(part.as_bytes());
        }
        body.push(0);
    };
    put(&[errors]);
    put(&[program.folder().map_or(OsStr::new(""), Path::as_os_str)]);
    put(&[program.file()]);
    put(&[OsStr::new(&program.arguments().len().to_string())]);
    for arg in program.arguments() {
        put(&[arg]);
    }
    for (name, value) in program.variables() {
        if !STARTERS.iter().any(|starters| name == starters) {
            put(&[name, OsStr::new("="), value]);
        }
    }
    let size = u32::try_from(body.len())
        .ok()
        .filter(|size| *size <= REQUEST_BYTES)
        .ok_or_else(|| io::Error::other("the arguments and environment are too long"))?;
    let mut request = size.to_be_bytes().to_vec();
    request.append(&mut body);
    Ok(request)
}

/// What [`encode`] wrote after its length; none when it is cut or is something else.
fn decode(body: &[u8]) -> Option<Asked> {
    let mut parts = body.strip_suffix(&[0])?.split(|byte| *byte == 0);
    let mut next = || Some(OsString::from_vec(parts.next()?.to_vec()));
    let (errors, cwd, file) = (next()?, next()?, next()?);
    let count: usize = next()?.to_str()?.parse().ok()?;
    let args = (0..count).map(|_| next()).collect::<Option<Vec<_>>>()?;
    let env = parts
        .map(|pair| {
            let at = pair.iter().position(|byte| *byte == b'=')?;
            let (name, value) = pair.split_at_checked(at)?;
            Some((
                OsString::from_vec(name.to_vec()),
                OsString::from_vec(value.get(1..)?.to_vec()),
            ))
        })
        .collect::<Option<Vec<_>>>()?;
    Some(Asked {
        errors,
        cwd,
        file,
        args,
        env,
    })
}

/// The job `label` that runs `args` once, its errors in `log`. `AbandonProcessGroup`: what it
/// started stays when it goes. The open files are this process's limit, as a child of it would
/// have; launchd's own is 256.
fn plist(label: &str, args: &[&OsStr], log: &OsStr, open_files: Option<u64>) -> io::Result<String> {
    let args: String = args
        .iter()
        .map(|arg| Ok(format!("<string>{}</string>", text(arg)?)))
        .collect::<io::Result<_>>()?;
    let log = text(log)?;
    let limit = open_files.map_or_else(String::new, |most| {
        format!(
            "<key>SoftResourceLimits</key>\
             <dict><key>NumberOfFiles</key><integer>{most}</integer></dict>"
        )
    });
    Ok(format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<plist version=\"1.0\"><dict>\
         <key>Label</key><string>{label}</string>\
         <key>ProgramArguments</key><array>{args}</array>\
         <key>RunAtLoad</key><true/>\
         <key>AbandonProcessGroup</key><true/>\
         <key>ProcessType</key><string>Interactive</string>\
         <key>StandardErrorPath</key><string>{log}</string>\
         {limit}</dict></plist>\n"
    ))
}

/// `value` as a property list's text; an error for one that is no text.
fn text(value: &OsStr) -> io::Result<String> {
    let value = value
        .to_str()
        .ok_or_else(|| io::Error::other("a path is not UTF-8"))?;
    Ok(value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_job_is_told_the_program_whole_and_nothing_of_the_starters_app() {
        let program = Program::new("/x/a b")
            .args(["serve", "", "--x=1"])
            .env([("KEY", "a=b\nc"), ("EMPTY", ""), ("XPC_SERVICE_NAME", "0")])
            .env([("__CFBundleIdentifier", "com.example.browser")])
            .cwd("/home dir");
        let request = encode(&program, OsStr::new("/log")).unwrap();
        let (size, body) = request.split_at(4);
        assert_eq!(size, u32::try_from(body.len()).unwrap().to_be_bytes());
        let asked = Asked {
            errors: "/log".into(),
            cwd: "/home dir".into(),
            file: "/x/a b".into(),
            args: vec!["serve".into(), "".into(), "--x=1".into()],
            env: vec![("KEY".into(), "a=b\nc".into()), ("EMPTY".into(), "".into())],
        };
        assert_eq!(decode(body), Some(asked));
        assert_eq!(decode(b""), None);
        assert_eq!(decode(b"/log\0/home\0/x\x002\0serve\0"), None, "cut");
    }

    #[test]
    fn a_path_is_escaped_in_the_job() {
        let job = plist("l", &[OsStr::new("/a&b<c>")], OsStr::new("/log"), Some(9)).unwrap();
        assert!(job.contains("<string>/a&amp;b&lt;c&gt;</string>"), "{job}");
        assert!(job.contains("<integer>9</integer>"), "{job}");
    }
}
