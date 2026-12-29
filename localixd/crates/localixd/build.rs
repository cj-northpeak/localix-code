//! Puts `macos/Info.plist` inside the executable on macOS: a program with no bundle has nowhere
//! else to say why it asks for the microphone, and macOS ends one that asks without saying. Read
//! back by `codesign -dvv` ("Info.plist entries") and by the release's own check.

fn main() {
    println!("cargo:rerun-if-changed=macos/Info.plist");
    let macos = std::env::var("CARGO_CFG_TARGET_OS").is_ok_and(|system| system == "macos");
    let folder = std::env::var("CARGO_MANIFEST_DIR").unwrap_or_default();
    // Only what hears asks for it (`Cargo.toml`, `[features]`).
    if macos && std::env::var_os("CARGO_FEATURE_VOICE").is_some() {
        let section = "-Wl,-sectcreate,__TEXT,__info_plist";
        println!("cargo:rustc-link-arg-bins={section},{folder}/macos/Info.plist");
    }
}
