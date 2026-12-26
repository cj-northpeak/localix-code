// swift-tools-version: 6.0
// The Swift part by itself, for its own tests (`tests/swift`), which `tests/swift.rs` runs with the crate's. What the app is
// linked with is built by `build.rs`.
import PackageDescription

let package = Package(
    name: "LocalixDesk",
    platforms: [.macOS(.v13)],
    targets: [
        .target(name: "LocalixDesk", path: "swift"),
        .testTarget(name: "LocalixDeskTests", dependencies: ["LocalixDesk"], path: "tests/swift"),
    ]
)
