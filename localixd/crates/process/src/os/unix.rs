//! Unix (macOS and Linux): the process adapter's ports as these systems have them. A tree is a
//! process group (`group.rs`), stopped by SIGTERM then SIGKILL; the signals a stop relies on are
//! given back their default action before every child (`signals.rs`); the table is `/proc` or
//! `ps` (`table.rs`, `proc.rs`); a terminal is a PTY whose program leads its session (`pty.rs`).
//! On macOS a program that must not pass a browser's mark on is started by launchd (`launchd.rs`).

mod group;
#[cfg(target_os = "macos")]
mod launchd;
mod proc;
mod pty;
mod signals;
mod table;

pub(crate) use group::Group;
pub(crate) use pty::Terminal;

/// The Unix machine of processes ([`crate::os::Processes`]).
#[derive(Debug, Clone, Copy)]
pub(crate) struct Unix;

/// Nothing here marks a file by who started the process that makes it.
#[cfg(not(target_os = "macos"))]
impl crate::os::Unmarked for Unix {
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
