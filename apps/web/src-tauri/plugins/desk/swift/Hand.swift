// What is done with a control: first as the app itself lets it be done, then with the pointer or the clipboard, as a person
// would. What was done is read back where it can be, so that it is never said to be done and is not. A secret is never written.
import AppKit
import ApplicationServices

/// The question `act`.
struct ActAsk: Decodable, Sendable {
    let op: String
    var ref, epoch, value: String?
    /// A place of the last picture where no control stands.
    var at: At?
    var place: Where?
    /// The person was asked about this very act, and said yes.
    var asked: Bool?

    /// What may bring another page. A text that is written brings none.
    static let presses: Set = ["click", "double"]
}

@available(macOS 13, *)
struct Hand: Sendable {
    let app: pid_t
    let clipboard: Paste
    /// The person is in another window: nothing is opened over it, and the app does not come in front of it.
    let behind: @MainActor @Sendable () async -> Bool
    /// Has the app come in front with the keys its own: only then can it be clicked, pasted or typed into.
    let front: @MainActor @Sendable () async throws(Words) -> Void
    /// Has it come in front, whoever has the keys: the wheel turns what is under the pointer.
    let inSight: @MainActor @Sendable () async throws(Words) -> Void

    private static let soon = Duration.milliseconds(500)
    /// A form may keep a button off until its server has said yes.
    private static let turningOn = Duration.seconds(3)
    /// A press of these opens a menu.
    private static let menus: Set = [kAXPopUpButtonRole, kAXMenuButtonRole]

    /// `to`: where a drag lets go. What it says is what the agent is to know beside that it was done.
    func act(_ op: String, on node: Node, to: Node?, _ value: String, asked: Bool = false) async throws(Words) -> String? {
        guard let facts = await off({ Facts(node) }) else { throw Words("stale: the control is gone") }
        if op != "hover" { try await enabled(facts) }
        switch op {
        case "hover": await Pointer.move(to: try await point(of: node))
        case "type": return try await type(value, into: facts)
        case "select": return try await select(value, in: facts, asked: asked)
        case "click": try await click(facts)
        case "double":
            if await opens(node) { return nil }
            await Pointer.click(at: try await point(of: node), times: 2)
        case "context":
            if await behind() { try await front() }
            if await does(kAXShowMenuAction, node) { return nil }
            await Pointer.click(at: try await point(of: node), .right)
        case "drag":
            guard let to else { throw Words("a drag needs the ref of the control it lets go over, as its value") }
            try await drag(node, to: to, asked: asked)
        default: throw Words("there is no way to \(op.first(20)) a control here")
        }
        return nil
    }

    // Pressing

    func does(_ action: String, _ node: Node) async -> Bool {
        await off { node.actions.contains(action) && node.perform(action) }
    }

    /// The Finder opens a file as it is told to, and says that it has no such attribute: pressed twice after that, it would
    /// open once more.
    private func opens(_ node: Node) async -> Bool {
        await off {
            // A row is opened by the name in it.
            let isRow = node.string(kAXRoleAttribute) == kAXRowRole
            let cells = isRow ? node.nodes(kAXChildrenAttribute, most: 3).flatMap { [$0] + $0.nodes(kAXChildrenAttribute, most: 5) } : []
            guard let node = ([node] + cells).first(where: { $0.actions.contains("AXOpen") }) else { return false }
            let said = node.there { AXUIElementPerformAction(node.raw, "AXOpen" as CFString) }
            return [.success, .cannotComplete, .attributeUnsupported].contains(said)
        }
    }

    private func click(_ facts: Facts) async throws(Words) {
        let node = facts.node
        // A field is not pressed: the caret comes to it.
        if facts.isText {
            if await focus(node) { return }
        } else {
            if Self.menus.contains(facts.role), await behind() { try await front() }
            // A command of a menu that has shut says that it was pressed, and does nothing.
            if facts.role == kAXMenuItemRole, await off({ Self.isShut(node) }) { throw Words("stale: the menu it stood in is shut") }
            if await does(kAXPressAction, node) { return }
            if await does(kAXPickAction, node) { return }
            if await chosen(node) { return }
        }
        await Pointer.click(at: try await point(of: node))
    }

    private static func isShut(_ command: Node) -> Bool {
        if Window.hasMenu(of: command.owner) { return false }
        return isShut(in: command.upwards().compactMap { $0.string(kAXRoleAttribute) }, height: command.frame?.height ?? 0)
    }

    /// With no menu of the system's open: `round`, the roles it stands in, outwards.
    static func isShut(in round: [String], height: CGFloat) -> Bool {
        // A page draws its menus itself, and one that it has shut takes no place.
        if round.contains("AXWebArea") { return height <= 1 }
        // So may a window, with no menu round the command.
        return round.contains(kAXMenuRole) || !round.contains(kAXWindowRole)
    }

    /// A row that is chosen by being told to.
    func chosen(_ node: Node) async -> Bool {
        await off {
            node.settable(kAXSelectedAttribute) && node.set(kAXSelectedAttribute, kCFBooleanTrue)
                && node.flag(kAXSelectedAttribute) == true
        }
    }

    private func enabled(_ facts: Facts) async throws(Words) {
        let node = facts.node
        if facts.enabled { return }
        guard await Paste.until(within: Self.turningOn, { await off { node.flag(kAXEnabledAttribute) != false } }) else {
            throw Words("disabled: the app has turned \(Self.said(facts)) off")
        }
    }

    private static func said(_ facts: Facts) -> String {
        let role = Item.role(facts.role, facts.subrole) ?? "control"
        return facts.name.isEmpty ? "the \(role)" : "the \(role) \"\(facts.name.first(60))\""
    }

    // Writing

    private func type(_ text: String, into facts: Facts) async throws(Words) -> String? {
        let node = facts.node
        if facts.isSecret { throw Words("it holds a secret: the person types that themself") }
        if facts.isToggle {
            try await toggle(facts, text)
            return nil
        }
        if facts.role == kAXPopUpButtonRole { return try await select(text, in: facts, asked: false) }
        let was = await off { Was(node) }
        if was.isNumber { return try await number(text, in: node) }
        if was.isDate {
            try await date(text, in: node)
            return nil
        }
        guard facts.isText || was.settable else { throw Words("nothing can be typed into \(Self.said(facts))") }
        if let file = await file(namedIn: facts) { return try await rename(file, in: node, to: text) }
        // A page may write what a field is told to hold into the one with the caret, so there the caret has to be in it first.
        let isBehind = await behind()
        let hasCaret = isBehind && !was.inPage ? false : await focus(node)
        if was.settable, hasCaret || !was.inPage, await off({ node.set(kAXValueAttribute, text as CFString) }), await holds(text, node) {
            if was.inRow { _ = await does(kAXConfirmAction, node) }
            guard await holds(text, node) else { throw Words("the app put back what was there") }
            return hasCaret || was.inPage ? nil : "The field shows it, but whether the app has taken it is not known: look at what it changes."
        }
        try await paste(text, over: node)
        return nil
    }

    /// What is in a control before it is written into.
    private struct Was: Sendable {
        let isNumber, isDate, settable, inPage: Bool
        /// It is one of the names or values of a list: the app takes a new one as it is confirmed, and shows it before that.
        let inRow: Bool

        init(_ node: Node) {
            let (value, round) = (node.value(kAXValueAttribute), node.upwards().compactMap { $0.string(kAXRoleAttribute) })
            (isNumber, isDate) = (value is NSNumber, value is Date)
            settable = node.settable(kAXValueAttribute)
            inPage = round.contains("AXWebArea")
            inRow = !inPage && round.contains { $0 == kAXRowRole || $0 == kAXCellRole }
        }
    }

    /// The field has the text, and has it still a moment later: a page may put its own back.
    private func holds(_ text: String, _ node: Node) async -> Bool {
        let has: @Sendable () async -> Bool = { await off { Self.same(node.string(kAXValueAttribute) ?? "", text) } }
        guard await Paste.until(within: Self.soon, has) else { return false }
        try? await Task.sleep(for: .milliseconds(80))
        return await has()
    }

    /// The ends of lines are a field's own.
    static func same(_ one: String, _ other: String) -> Bool {
        let lines = { (text: String) in
            text.plain.split(whereSeparator: \.isNewline).map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        }
        return lines(one) == lines(other)
    }

    /// All that is in the field is selected and typed over, as a person would.
    func paste(_ text: String, over node: Node) async throws(Words) {
        try await front()
        if await !focus(node) { await Pointer.click(at: try await point(of: node)) }
        // The keys go where the caret is: nothing is selected or put before it is known to be there.
        let app = app
        guard await Paste.until(within: Self.soon, { await off { Self.caret(in: node, of: app) } }) else {
            throw Words("the caret does not go into that field")
        }
        Chord("Meta+A")?.press(in: app)
        try? await Task.sleep(for: .milliseconds(80))
        if text.isEmpty {
            Chord("Backspace")?.press(in: app)
        } else if await clipboard.put(text, landed: { Self.same(node.string(kAXValueAttribute) ?? "", text) }) == .no {
            throw Words("the app did not take the text")
        }
        guard await holds(text, node) else { throw Words("the text was typed, but the field shows another") }
    }

    /// `text` where the caret is. `oneLine`: a terminal, where the end of a line would run it.
    func insert(_ text: String, oneLine: Bool) async throws(Words) {
        guard !text.isEmpty else { return }
        try await front()
        let app = app
        let caret = await off { (try? Field.focus(in: app)).flatMap { Facts($0) } }
        if caret?.isSecret == true { throw Words("it holds a secret: the person types that themself") }
        guard let text = oneLine ? text.command : text else { throw Words("a terminal takes one line at a time: more would be run at once") }
        let node = caret?.node
        let before = node?.string(kAXValueAttribute)
        let took = await clipboard.put(text) {
            let now = node?.string(kAXValueAttribute)
            return now != before && now?.plain.contains(text.plain) == true
        }
        if took == .no { throw Words("the app did not take the text") }
    }

    func focus(_ node: Node) async -> Bool {
        let app = app
        if await behind() { return await enter(node) }
        guard await off({ node.set(kAXFocusedAttribute, kCFBooleanTrue) }) else { return false }
        return await Paste.until(within: Self.soon) { await off { Self.caret(in: node, of: app) } }
    }

    /// The caret comes into a field as it is told what is selected there. Told to have the focus, a page brings its app in
    /// front.
    private func enter(_ node: Node) async -> Bool {
        let told = await off { () -> Bool in
            var start = CFRange(location: 0, length: 0)
            return AXValueCreate(.cfRange, &start).map { node.set(kAXSelectedTextRangeAttribute, $0) } == true
        }
        guard told else { return false }
        return await Paste.until(within: Self.soon) { await off { node.flag(kAXFocusedAttribute) == true } }
    }

    private static func caret(in node: Node, of app: pid_t) -> Bool {
        guard let now = try? Field.focus(in: app) else { return false }
        return node == now || node.holds(now)
    }

    // Setting

    private func toggle(_ facts: Facts, _ text: String) async throws(Words) {
        guard let on = Self.on(text) else { throw Words("\(Self.said(facts)) takes \"true\" or \"false\"") }
        let (node, want) = (facts.node, String(on))
        let stands: @Sendable () async -> Bool = { await off { Facts.state(of: node.value(kAXValueAttribute)) == want } }
        if await stands() { return }
        if !on, facts.role == kAXRadioButtonRole { throw Words("a radio button is turned off by another one of its group") }
        // It may be slow to show that it has heard: a second press would undo the first.
        if await does(kAXPressAction, node), await Paste.until(within: Self.soon * 2, stands) { return }
        await Pointer.click(at: try await point(of: node))
        guard await Paste.until(within: Self.soon, stands) else { throw Words("\(Self.said(facts)) did not change") }
    }

    static func on(_ text: String) -> Bool? {
        switch text.tidy.lowercased() {
        case "true", "on", "yes", "1": true
        case "false", "off", "no", "0": false
        default: nil
        }
    }

    private func date(_ text: String, in node: Node) async throws(Words) {
        guard let want = Self.date(text.tidy) else { throw Words("it takes a date as 2026-12-31 or 2026-12-31T18:30") }
        let took = await off { () -> Bool in
            guard node.set(kAXValueAttribute, want as CFDate), let now = node.value(kAXValueAttribute) as? Date else { return false }
            return abs(now.timeIntervalSince(want)) < 60
        }
        if !took { throw Words("it does not take that date") }
    }

    static func date(_ text: String) -> Date? {
        let reads = Facts.clock
        for shape in ["yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd HH:mm", "yyyy-MM-dd"] {
            reads.dateFormat = shape
            if let date = reads.date(from: text) { return date }
        }
        return ISO8601DateFormatter().date(from: text)
    }
}

extension String {
    /// As it is put in a terminal: without the end of the line, which would run it. None, where it has several.
    var command: String? {
        let text = trimmingCharacters(in: .newlines)
        return text.contains(where: \.isNewline) ? nil : text
    }
}
