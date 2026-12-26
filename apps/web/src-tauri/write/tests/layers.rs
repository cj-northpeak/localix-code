//! The table `layers` holds: who may know whom, and what a layer may not touch.
#![allow(missing_docs, reason = "a test")]

use std::path::Path;

/// What the first layer has nothing of.
const TASKS: [&str; 2] = ["tokio", "localixd_sdk"];
const WORLD: [&str; 7] = [
    "std::fs",
    "std::process",
    "std::env",
    "std::thread",
    "std::net",
    "SystemTime",
    "Instant",
];

fn read(file: &str) -> String {
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join(file);
    std::fs::read_to_string(&file).unwrap_or_default()
}

/// Each layer with its modules, in the table's order.
fn layers() -> Vec<(String, Vec<String>)> {
    let table = read("layers");
    let lines = table.lines().filter(|line| !line.starts_with('#'));
    let layers = lines.filter_map(|line| line.split_once(':'));
    let of = |(layer, all): (&str, &str)| {
        let all = all.split_whitespace().map(str::to_owned).collect();
        (layer.to_owned(), all)
    };
    layers.map(of).collect()
}

/// A module's code, that of the files in its folder with it, without comments and its tests.
fn code(module: &str) -> String {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("src")
        .join(module);
    let inner = std::fs::read_dir(folder).into_iter().flatten().flatten();
    let inner = inner.filter_map(|one| {
        let name = one.file_name().to_str()?.to_owned();
        (name != "tests.rs").then(|| format!("src/{module}/{name}"))
    });
    let files = std::iter::once(format!("src/{module}.rs")).chain(inner);
    let whole = files.map(|file| {
        let all = read(&file);
        assert_ne!(all, "", "{file} is in the table and not there");
        let code = all.split("\n#[cfg(test)]\n").next().unwrap_or_default();
        let lines = code.lines().map(|line| line.split("//").next());
        lines.flatten().collect::<Vec<_>>().join("\n")
    });
    whole.collect::<Vec<_>>().join("\n")
}

/// The modules of the crate it names, by themselves or in one pair of braces.
fn knows(code: &str) -> Vec<String> {
    let ends = |letter: char| !letter.is_alphanumeric() && letter != '_';
    let named = code.split("crate::").skip(1).flat_map(|rest| {
        let many = rest
            .strip_prefix('{')
            .and_then(|rest| rest.split('}').next());
        many.map_or_else(|| vec![rest], |many| many.split(',').collect())
    });
    let named = named.filter_map(|name| name.trim().split(ends).next());
    named.map(str::to_owned).collect()
}

#[test]
fn a_module_knows_only_those_before_it() {
    let mut before = Vec::new();
    for module in layers().into_iter().flat_map(|(_, all)| all) {
        for other in knows(&code(&module)) {
            assert!(
                other == module || before.contains(&other),
                "{module} may not know `{other}` (layers)"
            );
        }
        before.push(module);
    }
}

#[test]
fn every_module_has_its_place() {
    let mut table: Vec<_> = layers().into_iter().flat_map(|(_, all)| all).collect();
    let library = read("src/lib.rs");
    let mods = library.lines().filter_map(|line| {
        let line = line.strip_prefix("pub ").unwrap_or(line);
        line.strip_prefix("mod ")?.strip_suffix(';')
    });
    // Stands in for localixd, in the tests alone.
    let mut mods: Vec<_> = mods.filter(|one| *one != "stand").collect();
    table.sort();
    mods.sort_unstable();
    assert_eq!(table, mods);
}

#[test]
fn a_layer_touches_only_what_is_its_own() {
    for (layer, modules) in layers() {
        let banned: Vec<_> = match layer.as_str() {
            "pure" => TASKS.iter().chain(&WORLD).collect(),
            _ => Vec::new(),
        };
        for module in modules {
            let code = code(&module);
            for word in &banned {
                assert!(!code.contains(*word), "{module} is {layer}: no `{word}`");
            }
        }
    }
}
