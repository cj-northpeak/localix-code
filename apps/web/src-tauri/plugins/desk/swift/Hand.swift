// What is done with a control: first as the app itself lets it be done, then with the pointer or the clipboard, as a person
// would. What was done is read back where it can be, so that it is never said to be done and is not. A secret is never written.
import AppKit
import ApplicationServices

/// The question `act`.
struct ActAsk: Decodable, Sendable {
    let op: String
    var ref, epoch, value: String?
}

@available(macOS 13, *)
struct Hand: Sendable {
    let app: pid_t
    let clipboard: Paste
    /// The person is in another window: nothing is opened over it, and the app does not come in front of it.
    let behind: @MainActor @Sendable () async -> Bool
    /// Has the app come in front with the keys its own: only then can it be clicked, pasted or typed into.
    let front: @MainActor @Sendable () async throws(Words) -> Void

    private static let soon = Duration.milliseconds(500)
    /// A form may keep a button off until its server has said yes.
    private static let turningOn = Duration.seconds(3)
    /// A press of these opens a menu.
    private static let menus: Set = [kAXPopUpButtonRole, kAXMenuButtonRole]

    /// `to`: where a drag lets go.
    func act(_ op: String, on node: Node, to: Node?, _ value: String) async throws(Words) {
        guard let facts = await off({ Facts(node) }) else { throw Words("stale: the control is gone") }
        if op == "hover" { return await Pointer.move(to: try await point(of: node)) }
        try await enabled(facts)
        switch op {
        case "type": try await type(value, into: facts)
        case "select": try await select(value, in: facts)
        case "click": try await click(facts)
        case "double":
            if await does("AXOpen", node) { return }
            await Pointer.click(at: try await point(of: node), times: 2)
        case "context":
            if await behind() { try await front() }
            if await does(kAXShowMenuAction, node) { return }
            await Pointer.click(at: try await point(of: node), .right)
        case "drag":
            guard let to else { throw Words("a drag needs the ref of the control it lets go over, as its value") }
            _ = try await point(of: node)
            let end = try await point(of: to)
            // To bring the one into sight may have moved the other out of it.
            let start = try await point(of: node, shown: true)
            await Pointer.drag(from: start, to: end)
        default: throw Words("there is no way to \(op.first(20)) a control here")
        }
    }

    // Pressing

    func does(_ action: String, _ node: Node) async -> Bool {
        await off { node.actions.contains(action) && node.perform(action) }
    }

    private func click(_ facts: Facts) async throws(Words) {
        let node = facts.node
        // A field is not pressed: the caret comes to it.
        if facts.isText {
            if await focus(node) { return }
        } else {
            if Self.menus.contains(facts.role), await behind() { try await front() }
            if await does(kAXPressAction, node) { return }
            if await does(kAXPickAction, node) { return }
            if await chosen(node) { return }
        }
        await Pointer.click(at: try await point(of: node))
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

    private func type(_ text: String, into facts: Facts) async throws(Words) {
        let node = facts.node
        if facts.isSecret { throw Words("it holds a secret: the person types that themself") }
        if facts.isToggle { return try await toggle(facts, text) }
        if facts.role == kAXPopUpButtonRole { return try await select(text, in: facts) }
        let was = await off { Was(node) }
        if was.isNumber { return try await number(text, in: node) }
        if was.isDate { return try await date(text, in: node) }
        guard facts.isText || was.settable else { throw Words("nothing can be typed into \(Self.said(facts))") }
        if was.settable, await takes(node), await off({ node.set(kAXValueAttribute, text as CFString) }), await holds(text, node) { return }
        try await paste(text, over: node)
    }

    /// A text can be set in it. A page may write what a field is told to hold into the one with the caret, so there the caret
    /// has to be in it first.
    private func takes(_ node: Node) async -> Bool {
        let inPage = await off { node.upwards().contains { $0.string(kAXRoleAttribute) == "AXWebArea" } }
        if !inPage, await behind() { return true }
        return await focus(node) || !inPage
    }

    /// What is in a control before it is written into.
    private struct Was: Sendable {
        let isNumber, isDate, settable: Bool

        init(_ node: Node) {
            let value = node.value(kAXValueAttribute)
            (isNumber, isDate) = (value is NSNumber, value is Date)
            settable = node.settable(kAXValueAttribute)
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
    private func paste(_ text: String, over node: Node) async throws(Words) {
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

    private func number(_ text: String, in node: Node) async throws(Words) {
        guard let want = Double(text.tidy) else { throw Words("it takes a number") }
        let stands: @Sendable () -> Bool = {
            guard let now = node.value(kAXValueAttribute) as? NSNumber else { return false }
            return abs(now.doubleValue - want) < 1e-6 * max(1, abs(want))
        }
        if await off({ node.set(kAXValueAttribute, want as CFNumber) && stands() }) { return }
        // Step by step, while each brings it nearer.
        let there = await off { () -> Bool in
            var limit = Limit(.seconds(2), 200)
            var far = Double.infinity
            while !stands(), limit.spend(), let now = (node.value(kAXValueAttribute) as? NSNumber)?.doubleValue, abs(now - want) < far {
                far = abs(now - want)
                guard node.perform(now < want ? kAXIncrementAction : kAXDecrementAction) else { break }
            }
            return stands()
        }
        guard there else { throw Words("it does not take \(text.tidy.first(40))") }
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
