//! Builds the Swift part (`swift/`) for macOS and links it; nothing for another system.

use std::error::Error;
use std::path::Path;
use std::process::Command;

/// The oldest macOS the app starts on. What the Swift part needs a newer one for it asks for as it runs.
const OLDEST: &str = "11.0";

fn main() -> Result<(), Box<dyn Error>> {
    println!("cargo:rerun-if-changed=swift");
    if std::env::var("CARGO_CFG_TARGET_OS")? != "macos" {
        return Ok(());
    }
    let arch = match std::env::var("CARGO_CFG_TARGET_ARCH")?.as_str() {
        "aarch64" => "arm64".to_owned(),
        other => other.to_owned(),
    };
    let mut sources = Vec::new();
    for entry in std::fs::read_dir("swift")? {
        sources.push(entry?.path());
    }
    sources.sort();
    let out = std::env::var("OUT_DIR")?;
    let built = Command::new("swiftc")
        .args(["-emit-library", "-static", "-parse-as-library", "-O"])
        .args(["-module-name", "LocalixDesk", "-swift-version", "6"])
        .args(["-warnings-as-errors", "-target"])
        .arg(format!("{arch}-apple-macosx{OLDEST}"))
        .args(&sources)
        .arg("-o")
        .arg(Path::new(&out).join("liblocalix_desk_swift.a"))
        .status()?;
    if !built.success() {
        return Err("plugins/desk/swift did not compile".into());
    }
    let sdk = said("xcrun", &["--show-sdk-path"])?;
    println!("cargo:rustc-link-search=native={out}");
    // What the compiler adds for the systems before 13 is beside it.
    let swiftc = said("xcrun", &["-f", "swiftc"])?;
    if let Some(usr) = Path::new(&swiftc).ancestors().nth(2) {
        let beside = usr.join("lib/swift/macosx");
        println!("cargo:rustc-link-search=native={}", beside.display());
    }
    println!("cargo:rustc-link-lib=static=localix_desk_swift");
    // Swift's own libraries are the system's.
    println!("cargo:rustc-link-search=native={sdk}/usr/lib/swift");
    // Of this crate's tests alone: cargo hands no such argument on, so the shell's own build script says the same two.
    // A program for macOS 11 looks for Swift's tasks beside itself, unless it is told where the system has them; macOS 11
    // has none, and the program starts there all the same.
    println!("cargo:rustc-link-arg=-Wl,-rpath,/usr/lib/swift");
    println!("cargo:rustc-link-arg=-Wl,-weak-lswift_Concurrency");
    Ok(())
}

/// What a program says, on one line.
fn said(program: &str, args: &[&str]) -> Result<String, Box<dyn Error>> {
    let out = Command::new(program).args(args).output()?;
    Ok(String::from_utf8(out.stdout)?.trim().to_owned())
}
