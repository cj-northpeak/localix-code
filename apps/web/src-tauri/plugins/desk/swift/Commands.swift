// The app's own menu: every command it has, with its keys, and one of them given. The menu of the system, which every app
// shows first, is not the app's: what turns the computer off is no command of it.
import ApplicationServices
import Carbon.HIToolbox
import Foundation

/// The answer to `commands`.
struct Command: Encodable, Equatable, Sendable {
    let path: [String]
    let keys: String
    let on: Bool
}

struct CommandAsk: Decodable, Sendable { let path: [String] }

@available(macOS 13, *)
struct Commands: Encodable, Sendable {
    let items: [Command]

    private static let most = 1200
    private static let time = Duration.seconds(3)

    private static let asked = [
        kAXTitleAttribute, kAXEnabledAttribute, kAXMenuItemCmdCharAttribute, kAXMenuItemCmdModifiersAttribute,
        kAXMenuItemCmdVirtualKeyAttribute, kAXChildrenAttribute,
    ]

    init(of app: Node) throws(Words) {
        guard let bar = app.node(kAXMenuBarAttribute) else { throw Words("the app has no menu") }
        var (items, limit) = ([Command](), Limit(Self.time, 5000))
        func gather(_ node: Node, _ path: [String]) {
            guard items.count < Self.most, path.count < 8, limit.spend() else { return }
            let told = node.many(Self.asked)
            let title = (told[kAXTitleAttribute] as? String ?? "").tidy
            // A line between commands has no words.
            guard !title.isEmpty else { return }
            let under = Self.items(in: (told[kAXChildrenAttribute] as? [AnyObject] ?? []).compactMap { Node($0) })
            guard under.isEmpty else { return under.forEach { gather($0, path + [title]) } }
            let keys = Self.keys(
                told[kAXMenuItemCmdCharAttribute] as? String, code: told[kAXMenuItemCmdVirtualKeyAttribute] as? Int,
                held: told[kAXMenuItemCmdModifiersAttribute] as? Int ?? 0)
            items.append(Command(path: path + [title], keys: keys, on: told[kAXEnabledAttribute] as? Bool ?? true))
        }
        for menu in bar.nodes(kAXChildrenAttribute).dropFirst() { gather(menu, []) }
        self.items = items
    }

    /// What stands in the menus of a title, which are elements of their own.
    private static func items(in kids: [Node]) -> [Node] {
        kids.flatMap { $0.string(kAXRoleAttribute) == kAXMenuRole ? $0.nodes(kAXChildrenAttribute) : [$0] }
    }

    /// The command at `path` is given as if it was picked.
    static func press(_ path: [String], in app: Node) throws(Words) {
        guard !path.isEmpty, let bar = app.node(kAXMenuBarAttribute) else { throw Words("the app has no such menu") }
        var kids = Array(bar.nodes(kAXChildrenAttribute).dropFirst())
        for (at, title) in path.enumerated() {
            guard let next = kids.first(where: { same($0.string(kAXTitleAttribute) ?? "", title) }) else {
                throw Words("the menu has no \"\(path[...at].joined(separator: " > ").first(120))\"")
            }
            if at < path.count - 1 {
                kids = items(in: next.nodes(kAXChildrenAttribute))
                continue
            }
            guard next.flag(kAXEnabledAttribute) != false else { throw Words("\"\(title.first(60))\" is off now") }
            guard items(in: next.nodes(kAXChildrenAttribute, most: 2)).isEmpty else {
                throw Words("\"\(title.first(60))\" is a menu: name a command in it")
            }
            guard next.perform(kAXPressAction) else { throw Words("the app did not take \"\(title.first(60))\"") }
        }
    }

    static func same(_ one: String, _ other: String) -> Bool {
        let plain = { (text: String) in text.tidy.replacingOccurrences(of: "...", with: "…").lowercased() }
        return plain(one) == plain(other)
    }

    /// The keys of a command, as a menu writes them. The system says what is held by bits, and by one that Command is not.
    static func keys(_ letter: String?, code: Int?, held: Int) -> String {
        // An app may give a key with no letter as one nobody can see.
        let seen = letter?.unicodeScalars.contains { $0.value > 32 && $0.value != 127 && !(0xF700 ... 0xF8FF).contains($0.value) }
        let letter = seen == true ? letter?.uppercased() : nil
        guard let key = code.flatMap({ signs[$0] }) ?? letter else { return "" }
        let others = [(4, "⌃"), (2, "⌥"), (1, "⇧")].filter { held & $0.0 != 0 }.map(\.1).joined()
        return others + (held & 8 == 0 ? "⌘" : "") + key
    }

    private static let signs = [
        kVK_Return: "↩", kVK_ANSI_KeypadEnter: "⌅", kVK_Tab: "⇥", kVK_Space: "Space", kVK_Delete: "⌫", kVK_ForwardDelete: "⌦",
        kVK_Escape: "⎋", kVK_LeftArrow: "←", kVK_RightArrow: "→", kVK_UpArrow: "↑", kVK_DownArrow: "↓", kVK_Home: "↖",
        kVK_End: "↘", kVK_PageUp: "⇞", kVK_PageDown: "⇟", kVK_F1: "F1", kVK_F2: "F2", kVK_F3: "F3", kVK_F4: "F4", kVK_F5: "F5",
        kVK_F6: "F6", kVK_F7: "F7", kVK_F8: "F8", kVK_F9: "F9", kVK_F10: "F10", kVK_F11: "F11", kVK_F12: "F12",
    ]
}
