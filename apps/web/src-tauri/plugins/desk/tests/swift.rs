//! The Swift part's own tests (`tests/swift`), run with the crate's: no screen, no permission, and no app or clipboard but
//! the tests' own. They need Xcode, wherever it is: its command line tools alone have no whole `Testing`.
#![cfg(target_os = "macos")]

use std::path::{Path, PathBuf};
use std::process::Command;

/// Where the tools of an Xcode are: the one that is chosen, else one that is there.
fn xcode() -> Option<PathBuf> {
    let chosen = Command::new("xcode-select").arg("-p").output().ok()?;
    let chosen = PathBuf::from(String::from_utf8_lossy(&chosen.stdout).trim());
    let apps = std::fs::read_dir("/Applications")
        .ok()?
        .flatten()
        .filter(|app| app.file_name().to_string_lossy().starts_with("Xcode"))
        .map(|app| app.path().join("Contents/Developer"));
    std::env::var_os("DEVELOPER_DIR")
        .map(PathBuf::from)
        .into_iter()
        .chain([chosen])
        .chain(apps)
        .find(|tools| whole(tools))
}

fn whole(tools: &Path) -> bool {
    let testing = "Platforms/MacOSX.platform/Developer/Library/Frameworks/Testing.framework";
    tools.join(testing).exists()
}

#[test]
fn the_swift_part_passes_its_own_tests() {
    let Some(tools) = xcode() else {
        unreachable!("the Swift part is not tested: there is no Xcode here")
    };
    let ran = Command::new("xcrun")
        .args(["swift", "test", "--package-path"])
        .arg(env!("CARGO_MANIFEST_DIR"))
        .arg("--scratch-path")
        .arg(concat!(env!("CARGO_TARGET_TMPDIR"), "/swift"))
        .env("DEVELOPER_DIR", tools)
        .env_remove("SDKROOT")
        .output();
    let Ok(ran) = ran else {
        unreachable!("swift cannot be run: {ran:?}")
    };
    let said = [ran.stdout, ran.stderr].map(|all| String::from_utf8_lossy(&all).into_owned());
    assert!(ran.status.success(), "{}", said.concat());
}
