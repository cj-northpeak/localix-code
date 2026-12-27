//! Windows: the process adapter's ports as Windows has them, made of `localixd-os`'s safe Windows
//! pieces (R6, P5: no raw call here). A tree is a job object (`job.rs`): a child starts suspended
//! at the head of a process group of its own, is put in its job, then runs; it is asked to end by
//! a Ctrl-Break and ended with its job. This process hears a stop on a pipe only its user may
//! reach, and the table is read through sysinfo (`table.rs`). A terminal is a pseudo console
//! (`pty.rs`).

pub(crate) mod job;
mod pty;
mod table;

pub(crate) use job::Job;
pub(crate) use pty::Terminal;

/// The Windows machine of processes ([`crate::os::Processes`]).
#[derive(Debug, Clone, Copy)]
pub(crate) struct Windows;

/// Nothing here marks a file by who started the process that makes it.
impl crate::os::Unmarked for Windows {
    type Output = tokio::io::Empty;

    fn marks(_folder: &std::path::Path) -> bool {
        false
    }

    fn start(
        _program: &crate::Program,
        _folder: &std::path::Path,
        _errors: &std::fs::File,
    ) -> impl Future<Output = std::io::Result<Self::Output>> + Send {
        std::future::ready(Err(std::io::ErrorKind::Unsupported.into()))
    }

    fn begin(_args: &[std::ffi::OsString]) -> std::io::Error {
        std::io::ErrorKind::Unsupported.into()
    }
}
