// Which app is meant by a name: what it is called for a person, its file's name or its bundle's id, in any case. One that runs is
// meant before one that is only installed, and a whole name before a part of one.
import AppKit

@available(macOS 13, *)
struct Named: Equatable, Sendable {
    /// Its bundle's.
    let id: String
    /// What a person knows it by, then its file's name.
    let names: [String]
    let place: URL?
    /// None, it does not run.
    var process: pid_t?

    private var name: String { names.first ?? id }

    /// The lab's own apps, by how their ids begin.
    static let ours = "ai.localix."

    /// Why it is not opened for an agent; none, it is.
    var refusal: Words? {
        if id.lowercased().hasPrefix(Self.ours) { return Words("\(name) is this very app: nothing is done in it from here") }
        if Field.secret(id) { return Words("closed: \(name) keeps the person's secrets, and is theirs alone") }
        if Field.terminal(id) { return Words("\(name) is a terminal: run the command in your own shell") }
        return nil
    }

    /// The one app that is meant by `words`. `installed` is read only where none that runs has the very name.
    static func meant(by words: String, running: [Named], installed: () -> [Named]) throws(Words) -> Named {
        let said = plain(words)
        guard !said.isEmpty else { throw Words("an app is opened by its name") }
        let fits: [(Named) -> Bool] = [
            { plain($0.id) == said || $0.names.contains { plain($0) == said } },
            { $0.names.contains { plain($0).hasPrefix(said) } },
            { $0.names.contains { plain($0).contains(said) } },
        ]
        var there: [Named]?
        for fit in fits {
            if let one = try only(running.filter(fit)) { return one }
            let all = there ?? installed()
            there = all
            if let one = try only(all.filter(fit)) { return one }
        }
        throw Words("there is no app called \"\(words.tidy.first(60))\" on this Mac")
    }

    private static func plain(_ name: String) -> String {
        let name = name.tidy.lowercased()
        return (name.hasSuffix(".app") ? String(name.dropLast(4)) : name).tidy
    }

    /// So many are named to choose from.
    private static let most = 20

    /// None of none; more than one are for the agent to choose from. Copies of one app are one.
    private static func only(_ all: [Named]) throws(Words) -> Named? {
        var known = Set<String>()
        let all = all.filter { known.insert($0.id.isEmpty ? $0.place?.path ?? "" : $0.id.lowercased()).inserted }
        guard all.count > 1 else { return all.first }
        let names = Set(all.map(\.name)).count == all.count ? all.map(\.name) : all.map { "\($0.name) (\($0.id))" }
        let more = all.count > most ? " and \(all.count - most) more" : ""
        throw Words("several apps are called so: \(names.prefix(most).joined(separator: ", "))\(more); name one of them whole")
    }
}

@available(macOS 13, *)
extension Named {
    init(_ app: NSRunningApplication) {
        let file = app.bundleURL?.deletingPathExtension().lastPathComponent
        self.init(id: app.bundleIdentifier ?? "", names: [app.localizedName, file].compactMap(\.self), place: app.bundleURL, process: app.processIdentifier)
    }

    private init(at place: URL) {
        let info = CFBundleCopyInfoDictionaryInDirectory(place as CFURL) as? [String: Any]
        let shown = FileManager.default.displayName(atPath: place.path)
        let names = [shown.hasSuffix(".app") ? String(shown.dropLast(4)) : shown, place.deletingPathExtension().lastPathComponent]
        self.init(id: info?[kCFBundleIdentifierKey as String] as? String ?? "", names: names, place: place)
    }

    /// The apps in the folders for them.
    static func installed() -> [Named] {
        let files = FileManager.default
        let own = files.homeDirectoryForCurrentUser.appendingPathComponent("Applications").path
        let folders = ["/Applications", own, "/System/Applications"].flatMap { [$0, "\($0)/Utilities"] }
        return folders.flatMap { folder in
            // One of them may not be there.
            let all = (try? files.contentsOfDirectory(atPath: folder)) ?? []
            return all.filter { $0.hasSuffix(".app") }.sorted().map { Named(at: URL(fileURLWithPath: folder).appendingPathComponent($0)) }
        }
    }
}
