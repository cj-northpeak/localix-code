//! A program started on purpose to outlive its starter: the daemon's own `serve`, which
//! `localixd acp` starts when none runs. It is the one exception to "nothing started outlives its
//! owner", and it is narrow: no input, its error output in the file it is given, its output a
//! pipe its starter reads one line of, its handle never killing it. It is started out of any tree
//! the daemon stops (`os::ProcessTree::detach`: on Unix a process group of its own, std's
//! `process_group`, P5), so a signal to the editor's group, or to a terminal's foreground group,
//! does not reach it. A child that ends while its starter still runs is reaped
//! by the runtime once its handle is dropped.

use std::ffi::OsString;
use std::fs::File;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use tokio::io::{AsyncBufReadExt as _, AsyncRead, AsyncReadExt as _, BufReader};
use tokio::process::{Child, ChildStdout};

use crate::os::{Native, ProcessTree as _, Tree, Unmarked};
use crate::{ProcessError, Program};

/// The most of its first line a detached program is read: a line is a few words.
const LINE_BYTES: u64 = 4096;

/// A program started detached, its output not read yet.
#[derive(Debug)]
pub struct Detached {
    program: String,
    output: Output,
}

/// Where a detached program's output is read from.
#[derive(Debug)]
enum Output {
    /// This process's own child; kept so the runtime reaps it should it end while this one runs.
    Child(Box<(Child, ChildStdout)>),
    /// One the system started.
    System(<Native as Unmarked>::Output),
}

/// What a detached program said first.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FirstLine {
    /// One line, its end cut.
    Said(String),
    /// Its output closed with nothing said: it ended, or closed it.
    Closed,
    /// Nothing within the deadline.
    Late,
}

/// Starts `program` detached: no input, its output piped, its error output into `errors`.
///
/// # Errors
/// [`ProcessError::Start`] when it cannot start; [`ProcessError::Read`] when its output is not a
/// pipe.
pub async fn detach(program: &Program, errors: File) -> Result<Detached, ProcessError> {
    let name = program.name();
    let mut command = program.command();
    Tree::detach(&mut command);
    command
        .kill_on_drop(false)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::from(errors));
    let mut child = crate::spawn::spawn(&mut command, &name).await?.child;
    let stdout = child.stdout.take().ok_or_else(|| ProcessError::Read {
        program: name.clone(),
        source: std::io::Error::other("no output pipe"),
    })?;
    Ok(Detached {
        program: name,
        output: Output::Child(Box::new((child, stdout))),
    })
}

/// Whether the files this process makes, and those of all it starts, are marked as downloaded
/// (macOS, under a browser), tried with one in `folder`.
#[must_use]
pub fn marks_files(folder: &Path) -> bool {
    Native::marks(folder)
}

/// Starts `program`, which is this daemon's own (it answers [`crate::START_COMMAND`]), as [`detach`]
/// does but by the system, so none of its files are marked for who asked. `folder`, the owner's
/// alone, holds what the start needs meanwhile.
///
/// # Errors
/// [`ProcessError::Start`] when the system did not start it: nothing runs then.
pub async fn detach_unmarked(
    program: &Program,
    folder: &Path,
    errors: &File,
) -> Result<Detached, ProcessError> {
    let name = program.name();
    match Native::start(program, folder, errors).await {
        Ok(output) => Ok(Detached {
            program: name,
            output: Output::System(output),
        }),
        Err(source) => Err(ProcessError::Start {
            program: name,
            source,
        }),
    }
}

/// The body of [`crate::START_COMMAND`], given its arguments: it returns only when it fails, with the
/// error to print.
#[must_use]
pub fn begin(args: &[OsString]) -> std::io::Error {
    Native::begin(args)
}

impl Detached {
    /// Waits for its first line, at most `within` (one deadline, E5).
    ///
    /// # Errors
    /// [`ProcessError::Read`] when its output cannot be read.
    pub async fn first_line(self, within: Duration) -> Result<FirstLine, ProcessError> {
        let mut line = String::with_capacity(128);
        let read = match self.output {
            Output::Child(child) => {
                let (_child, stdout) = *child;
                tokio::time::timeout(within, read_line(stdout, &mut line)).await
            }
            Output::System(stream) => {
                tokio::time::timeout(within, read_line(stream, &mut line)).await
            }
        };
        match read {
            Err(_late) => Ok(FirstLine::Late),
            Ok(Ok(0)) => Ok(FirstLine::Closed),
            Ok(Ok(_)) => Ok(FirstLine::Said(line.trim_end().to_owned())),
            Ok(Err(source)) => Err(ProcessError::Read {
                program: self.program,
                source,
            }),
        }
    }
}

/// Reads the first line of `output` into `line`, at most [`LINE_BYTES`].
async fn read_line(output: impl AsyncRead + Unpin, line: &mut String) -> std::io::Result<usize> {
    BufReader::new(output.take(LINE_BYTES))
        .read_line(line)
        .await
}
