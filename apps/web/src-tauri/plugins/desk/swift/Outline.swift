// The controls of the window and what it says, walked from its top: a question that lies over it first.
import ApplicationServices

/// The answer to `outline`, as the hands read a page's snapshot (`packages/hands/src/probe-replies.ts`).
@available(macOS 13, *)
struct Outline: Encodable, Sendable {
    let epoch, title, url, outline: String
    let elements: [Element]

    struct Ask: Decodable, Sendable {
        var named, within: String?
    }

    /// Of all of the window, or of what stands `within` one of its controls.
    init(of root: Node, _ app: (node: Node, id: String), _ ask: Ask, mute: Bool, _ refs: inout Refs) throws(Words) {
        let part = try ask.within.map { ref throws(Words) in try refs.node(ref, nil) }
        if part?.gone == true { throw Words("stale: that part of the window is gone") }
        refs.begin()
        var walk = Walk(refs, all: ask.named != nil || part != nil, mute: mute)
        let title = (root.string(kAXTitleAttribute) ?? "").tidy
        // One the app has opened over it, which it is to be answered first.
        if part == nil, let over = app.node.node(kAXFocusedWindowAttribute), over != root, over.flag(kAXModalAttribute) == true {
            walk.window(over, over: true)
        }
        walk.window(part ?? root, over: false)
        refs = walk.refs
        let walked = Item.untitled(walk.items, title)
        let items = walked.compactMap { $0.told() }
        epoch = refs.epoch
        self.title = title.first(200)
        let page = walk.page ?? (part == nil ? nil : Round.page(in: root))
        url = (page.flatMap(Round.address) ?? "app://\(app.id)").first(2000)
        outline = ask.named == nil ? Lines.text(of: items) : ""
        let saying = ask.named.map { Element.saying($0, in: walked) } ?? []
        elements = Array((Element.all(of: items) + saying).prefix(1500))
    }
}

@available(macOS 13, *)
private struct Walk {
    private(set) var refs: Refs
    private(set) var items: [Item] = []
    private(set) var page: Node?
    /// What is scrolled away too.
    private let all: Bool
    private let mute: Bool
    private var limit = Limit(.milliseconds(2500), 6000)
    private var told = 0

    init(_ refs: Refs, all: Bool, mute: Bool) { (self.refs, self.all, self.mute) = (refs, all, mute) }

    /// The parts of a window's own frame: to close it is no use of it.
    private static let buttons: Set = [
        kAXCloseButtonSubrole, kAXMinimizeButtonSubrole, kAXZoomButtonSubrole, kAXFullScreenButtonSubrole,
    ]

    mutating func window(_ node: Node, over: Bool) {
        guard let facts = Facts(node) else { return }
        let isWindow = facts.role == kAXWindowRole
        let dialog = over || facts.isDialog || (isWindow && node.flag(kAXModalAttribute) == true)
        guard isWindow else { return items += item(node, Sight(clip: nil, dialog: dialog)).map { [$0] } ?? [] }
        let kids = self.kids(of: facts, Sight(clip: facts.frame, dialog: dialog))
        items += over ? [Item(role: "dialog", name: facts.name, dialog: true, kids: kids)] : kids
    }

    /// What is known of a place before what stands in it is looked at.
    private struct Sight {
        /// What of the screen it is seen through.
        var clip: CGRect?
        var dialog: Bool
        /// It stands in a page, and not in what a browser shows round one.
        var inPage = false
        var deep = 0

        func shows(_ frame: CGRect?) -> Bool {
            guard let clip, let frame else { return true }
            return frame.width > 0 && frame.height > 0 && frame.intersects(clip)
        }
    }

    private mutating func kids(of facts: Facts, _ sight: Sight) -> [Item] {
        let kids = Kids.of(facts, all: all)
        // A sheet lies over the rest, and is told first.
        let sheets = facts.role == kAXWindowRole ? kids.filter { $0.string(kAXRoleAttribute) == kAXSheetRole } : []
        return (sheets + kids.filter { !sheets.contains($0) }).compactMap { item($0, sight) }
    }

    private mutating func item(_ node: Node, _ sight: Sight) -> Item? {
        guard sight.deep < 80, told < 1500, limit.spend(), let facts = Facts(node), !Kids.frame.contains(facts.role),
              !Self.buttons.contains(facts.subrole ?? "") else { return nil }
        var sight = sight
        sight.deep += 1
        sight.inPage = sight.inPage || facts.role == "AXWebArea"
        sight.dialog = sight.dialog || covers(facts, inPage: sight.inPage)
        var item = Item(role: Item.role(facts.role, facts.subrole), name: facts.label)
        (item.away, item.dialog) = (!sight.shows(facts.frame), sight.dialog)
        if facts.role == "AXWebArea", page == nil { page = node }
        // What an app drew itself may say that it can be pressed, and no more.
        if [kAXGroupRole, kAXUnknownRole].contains(facts.role) || facts.role == kAXImageRole, facts.node.actions.contains(kAXPressAction) { item.role = "button" }
        fill(&item, facts)
        if item.role != nil, item.role != "group" || !item.name.isEmpty {
            told += 1
            item.ref = refs.ref(for: node)
        }
        if facts.role == kAXScrollAreaRole, let frame = facts.frame { sight.clip = sight.clip?.intersection(frame) ?? frame }
        item.kids = under(facts, sight)
        return item
    }

    /// It is a question to be answered before the rest. A browser's bar over a page calls itself one too, and says that it
    /// keeps nobody from the page; a page's own often says so and lies over all of it.
    private func covers(_ facts: Facts, inPage: Bool) -> Bool {
        facts.isDialog && (inPage || facts.node.flag(kAXModalAttribute) != false)
    }

    private func fill(_ item: inout Item, _ facts: Facts) {
        let value = facts.value
        if facts.isToggle {
            if value == "true" { item.states.append(item.role == "tab" ? "selected" : "checked") }
            if value == "mixed" { item.states.append("mixed") }
        } else if facts.role == kAXStaticTextRole {
            // Words are what they say, whatever they are called.
            if let value, value.says { item.name = value }
        } else if item.role == "text" {
            item.name = [item.name, value ?? ""].filter { !$0.isEmpty }.joined(separator: " ")
        } else if !(mute && facts.isText) {
            item.value = value
        }
        if !facts.enabled { item.states.append("disabled") }
        if facts.focused { item.states.append("focused") }
        if facts.selected, !item.states.contains("selected") { item.states.append("selected") }
        if facts.expanded { item.states.append("expanded") }
    }

    private mutating func under(_ facts: Facts, _ sight: Sight) -> [Item] {
        // The list of one that is open; a closed one may tell of its list too, which stands nowhere.
        if facts.role == kAXPopUpButtonRole || facts.role == kAXMenuButtonRole || facts.role == kAXComboBoxRole {
            let open = facts.node.nodes(kAXChildrenAttribute, most: 5).compactMap { Facts($0) }.filter {
                [kAXMenuRole, kAXListRole, kAXScrollAreaRole].contains($0.role) && ($0.frame?.height ?? 0) > 1
            }
            return open.compactMap { item($0.node, Sight(clip: nil, dialog: sight.dialog, deep: sight.deep)) }
        }
        // A button with no name of its own has it in the words inside.
        if Kids.leaves.contains(facts.role), !(facts.role == kAXButtonRole && facts.name.isEmpty) { return [] }
        return kids(of: facts, sight)
    }
}
