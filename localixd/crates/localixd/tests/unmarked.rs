//! A `serve` started from under a browser (LXD-064): macOS marks every file such an app and all
//! it starts make as downloaded, and Gatekeeper then stops the programs an agent builds. A small
//! app of the same kind, made here, starts the daemon; the files `serve` makes carry no mark,
//! while one the app made does, or the case would prove nothing.
//! It needs a person's session on the Mac, as opening an app does.

#![cfg(target_os = "macos")]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "test code"
)]

#[path = "autostart/fixture.rs"]
#[allow(dead_code, reason = "shared with the auto-start cases")]
mod fixture;

use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use fixture::{Client, Stopper, WITHIN, daemon_log, localixd, serve_pid};
use localixd_conformance::Home;

const LSREGISTER: &str = "/System/Library/Frameworks/CoreServices.framework/Frameworks/\
                          LaunchServices.framework/Support/lsregister";

const INFO: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>ai.localix.test.marked</string>
<key>CFBundleExecutable</key><string>marked</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSFileQuarantineEnabled</key><true/>
<key>LSUIElement</key><true/>
</dict></plist>
"#;

/// The app, forgotten by the system when dropped.
struct MarkedApp(PathBuf);

impl MarkedApp {
    fn build(folder: &Path) -> Self {
        let app = folder.join("Marked.app");
        let programs = app.join("Contents/MacOS");
        std::fs::create_dir_all(&programs).unwrap();
        std::fs::write(app.join("Contents/Info.plist"), INFO).unwrap();
        let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/unmarked/marked.m");
        done(
            Command::new("clang")
                .args(["-fobjc-arc", "-framework", "AppKit", "-o"])
                .arg(programs.join("marked"))
                .arg(source),
        );
        done(Command::new("codesign").args(["-s", "-"]).arg(&app));
        done(Command::new(LSREGISTER).arg("-f").arg(&app));
        Self(app)
    }

    /// Opens it behind the other windows to run the daemon of `home` with `args`, `env` added,
    /// until it ended when `waited`; the file it made itself.
    fn open(&self, home: &Home, args: &str, env: &[&str], waited: bool) -> PathBuf {
        // Nothing here is in the person's Documents, where a build may be: the system would ask
        // them whether this app may read it, and the case would wait for the answer.
        std::fs::write(home.path().join("harnesses.toml"), "").unwrap();
        let daemon = home.path().join("localixd");
        std::fs::copy(env!("CARGO_BIN_EXE_localixd"), &daemon).unwrap();
        let own = home.path().join("made-by-the-app");
        let mut open = Command::new("open");
        open.args(["-g", "-n"]);
        if waited {
            open.arg("-W");
        }
        let env = env.iter().map(|pair| (*pair).to_owned()).chain([
            format!("MARKED_PROGRAM={}", daemon.display()),
            format!("MARKED_ARGS={args}"),
            format!("MARKED_FILE={}", own.display()),
            format!("LOCALIXD_HOME={}", home.path().display()),
            "LOCALIXD_LOG=info".to_owned(),
            "LOCALIXD_REGISTRY_URL=file:///nonexistent/registry.json".to_owned(),
            "SHELL=/bin/sh".to_owned(),
        ]);
        for pair in env {
            open.arg("--env").arg(pair);
        }
        done(open.arg(&self.0).stdin(std::process::Stdio::null()));
        own
    }
}

impl Drop for MarkedApp {
    fn drop(&mut self) {
        let _forgotten = Command::new(LSREGISTER).arg("-u").arg(&self.0).output();
    }
}

fn done(command: &mut Command) {
    let output = command.output().unwrap();
    assert!(output.status.success(), "{command:?}: {output:?}");
}

fn marked(file: &Path) -> bool {
    assert!(file.exists(), "{} is there", file.display());
    let read = Command::new("xattr")
        .args(["-p", "com.apple.quarantine"])
        .arg(file)
        .output()
        .unwrap();
    read.status.success()
}

#[tokio::test]
async fn a_serve_started_from_under_a_browser_marks_none_of_its_files() {
    let home = Home::new();
    let _serve = Stopper(&home);
    let app = MarkedApp::build(home.path());
    let own = app.open(&home, "serve --detach", &[], true);
    assert!(marked(&own), "the app's own files are marked");
    let log = daemon_log(&home);
    let pid = serve_pid(&home).unwrap_or_else(|| panic!("serve runs: {log}"));
    assert!(!marked(&home.path().join("daemon.pid")), "{log}");
    assert!(!log.contains("serve.marked"), "{log}");

    // What the start needed is gone, the job among it.
    let left: Vec<_> = std::fs::read_dir(home.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .filter(|name| {
            let made = ["start.", "mark.", "s"]
                .iter()
                .find_map(|start| name.strip_prefix(start));
            made.is_some_and(|rest| rest.starts_with(|first: char| first.is_ascii_digit()))
        })
        .collect();
    assert!(left.is_empty(), "{left:?}");
    let jobs = Command::new("launchctl").arg("list").output().unwrap();
    let jobs = String::from_utf8_lossy(&jobs.stdout).into_owned();
    assert!(!jobs.contains("ai.localix.localixd.start."), "{jobs}");

    // It outlives the app and the job, and stops as any `serve` does.
    let stopped = localixd(&home, &["stop"]).output().await.unwrap();
    assert_eq!(
        String::from_utf8_lossy(&stopped.stdout),
        format!("localixd stopped (pid {pid})\n")
    );
}

/// Waits until the daemon of `home` listened `times`.
async fn listened(home: &Home, times: usize) {
    let seen = async {
        while daemon_log(home).matches("\"socket.listening\"").count() < times {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    };
    let seen = tokio::time::timeout(WITHIN, seen).await;
    assert!(seen.is_ok(), "{}", daemon_log(home));
}

#[tokio::test]
async fn a_marked_serve_told_to_restart_comes_back_unmarked() {
    let home = Home::new();
    let _serve = Stopper(&home);
    let app = MarkedApp::build(home.path());
    // As an older version left it: detached, and running under the app.
    let log = format!(
        "LOCALIXD_LOG_FILE={}",
        home.path().join("daemon.log").display()
    );
    app.open(&home, "serve", &["LOCALIXD_DETACHED=stay", &log], false);
    listened(&home, 1).await;
    let old = serve_pid(&home);
    let access = home.path().join("access.log");
    let mut client = Client::start(localixd(&home, &["acp"]), &home, "acp-1");
    client.initialize().await;
    assert!(marked(&access), "the old one marks its files");
    std::fs::remove_file(&access).unwrap();

    client
        .call("_ai.localix/daemon/restart", serde_json::json!({}))
        .await;
    listened(&home, 2).await;
    assert_ne!(serve_pid(&home), old, "a process the system started");
    let mut client = Client::start(localixd(&home, &["acp"]), &home, "acp-2");
    client.initialize().await;
    assert!(!marked(&access), "{}", daemon_log(&home));
}
