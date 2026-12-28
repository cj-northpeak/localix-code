// A window's controls and words as an outline tells them, in the web's words for what they are, so that one that reads pages
// reads any app. What was walked is a tree of items; what is told of it is worked out here, and asks nobody.
import ApplicationServices

struct Item: Equatable, Sendable {
    /// None: it only stands round others.
    var role: String?
    var name = ""
    var value: String?
    var states: [String] = []
    var ref: String?
    /// It is scrolled away.
    var away = false
    /// It is in a question that lies over the window.
    var dialog = false
    var kids: [Item] = []

    /// What a person sets or presses, or picks of several.
    static let controls: Set = [
        "textbox", "searchbox", "combobox", "checkbox", "radio", "switch", "slider", "spinbutton", "button", "link", "tab",
        "menuitem", "option", "row", "cell",
    ]
    /// They are known by what stands in them, where they have no name of their own.
    private static let filled: Set = ["row", "cell", "option", "button", "link", "menuitem", "tab", "heading"]
    /// So many things in one that can be pressed are a page or a pane, and no button.
    private static let small = 12

    static func role(_ role: String, _ subrole: String?) -> String? { subrole.flatMap { subroles[$0] } ?? roles[role] }

    private static let subroles = [
        kAXSearchFieldSubrole: "searchbox", kAXSwitchSubrole: "switch", kAXToggleSubrole: "switch", "AXTabButton": "tab",
        "AXLandmarkForm": "form", "AXApplicationDialog": "dialog", "AXApplicationAlertDialog": "dialog",
        "AXApplicationAlert": "dialog",
    ]

    private static let roles = [
        kAXTextFieldRole: "textbox", kAXTextAreaRole: "textbox", "AXDateTimeArea": "textbox", "AXDateField": "textbox",
        "AXTimeField": "textbox", kAXComboBoxRole: "combobox", kAXPopUpButtonRole: "combobox", kAXCheckBoxRole: "checkbox",
        kAXRadioButtonRole: "radio", kAXSliderRole: "slider", kAXIncrementorRole: "spinbutton", kAXButtonRole: "button",
        kAXMenuButtonRole: "button", kAXDisclosureTriangleRole: "button", kAXColorWellRole: "button", "AXLink": "link",
        kAXMenuItemRole: "menuitem", kAXMenuBarItemRole: "menuitem", kAXRowRole: "row", kAXCellRole: "cell",
        kAXHeadingRole: "heading", kAXImageRole: "img", kAXListRole: "list", kAXBrowserRole: "list", kAXTableRole: "table",
        kAXGridRole: "table", kAXOutlineRole: "tree", kAXSheetRole: "dialog", kAXPopoverRole: "dialog",
        kAXToolbarRole: "toolbar", kAXRadioGroupRole: "group", kAXTabGroupRole: "group", kAXGroupRole: "group",
        kAXStaticTextRole: "text", kAXProgressIndicatorRole: "text", kAXLevelIndicatorRole: "text",
    ]

    /// The words in it, side by side.
    var words: String {
        var all = [name.isEmpty ? value ?? "" : name]
        if kids.isEmpty || !all[0].isEmpty { return all[0] }
        all = kids.map(\.words).filter { !$0.isEmpty }
        return all.joined(separator: role == "row" ? " | " : " ")
    }

    /// The items without the words that only say the window's `title` again; where they name what they stand in, a row
    /// that leads to the page now open, they stay.
    static func untitled(_ items: [Item], _ title: String) -> [Item] {
        items.filter { $0.role != "text" || $0.name != title }.map { item in
            guard item.role.map(filled.contains) != true else { return item }
            var item = item
            item.kids = untitled(item.kids, title)
            return item
        }
    }

    private var count: Int { kids.reduce(1) { $0 + $1.count } }

    /// The tree as it is told: a row is called by its words, which are not told again under it; words that stand together
    /// are one line; what says nothing is gone.
    func told() -> Item? {
        var item = self
        if role == "button", count > Self.small { (item.role, item.ref) = ("group", nil) }
        item.kids = Self.together(kids.compactMap { $0.told() })
        if let role = item.role, Self.filled.contains(role), item.name.isEmpty {
            item.name = item.words.first(300)
            if !item.name.isEmpty { item.kids = item.kids.flatMap(\.unsaid) }
        }
        // A heading, or a link in one, says the same as the words it holds.
        if !item.name.isEmpty { item.kids.removeAll { $0.role == "text" && item.name.contains($0.words) } }
        switch item.role {
        case nil: return item.kids.isEmpty ? nil : item
        case "text", "heading", "img": return item.words.says || !item.kids.isEmpty ? item : nil
        case "group" where item.name.isEmpty:
            (item.role, item.ref) = (nil, nil)
            return item.kids.isEmpty ? nil : item
        case let role? where Self.controls.contains(role):
            // A row, a cell or a picture that can be pressed and says nothing is of no use to anybody.
            return item.name.isEmpty && item.kids.isEmpty && ["row", "cell", "option"].contains(role) ? nil : item
        default: return item.kids.isEmpty && item.name.isEmpty ? nil : item
        }
    }

    /// What its row's words did not tell: the controls in it.
    private var unsaid: [Item] {
        guard let role, Self.controls.contains(role), role != "cell" else { return kids.flatMap(\.unsaid) }
        return [self]
    }

    private static func together(_ items: [Item]) -> [Item] {
        var all: [Item] = []
        for item in items {
            if item.role == "text", let last = all.last, last.role == "text", last.away == item.away,
               last.words.utf16.count + item.words.utf16.count < 1500 {
                all[all.count - 1] = Item(role: "text", name: last.words + " " + item.words, away: last.away, dialog: last.dialog)
            } else {
                all.append(item)
            }
        }
        return all
    }
}

/// A control as a name or a ref finds it.
struct Element: Encodable, Equatable, Sendable {
    let ref: String
    var role, name: String
    var dialog: Bool?
    var away: Bool?
    /// Where several have the name, or it has none: the words of its row, or those before it.
    var of: String?

    /// What is set, whose words stand before it.
    private static let set: Set = ["switch", "checkbox", "combobox", "slider", "spinbutton", "textbox"]

    static func all(of items: [Item]) -> [Element] {
        var all: [(element: Element, row: String)] = []
        func gather(_ items: [Item], row: String) {
            var before = ""
            for item in items {
                let isSet = item.role.map(set.contains) == true
                let by = row.isEmpty && isSet && item.name.isEmpty ? before : row
                if let element = Element(item), item.role.map(Item.controls.contains) == true { all.append((element, by)) }
                gather(item.kids, row: item.role == "row" ? item.name : row)
                before = item.role == "text" ? item.words : ""
            }
        }
        gather(items, row: "")
        let count = Dictionary(grouping: all, by: \.element.name).mapValues(\.count)
        return all.map { one in
            var element = one.element
            if element.name.isEmpty || count[element.name, default: 0] > 1, !one.row.isEmpty, one.row != element.name { element.of = one.row.first(80) }
            return element
        }
    }

    /// What is no control but says `name`, and nothing more: the innermost of each. Of the tree as it was walked.
    static func saying(_ name: String, in items: [Item]) -> [Element] {
        let wanted = name.tidy.lowercased()
        guard !wanted.isEmpty else { return [] }
        return items.flatMap { item in
            let inside = saying(name, in: item.kids)
            guard inside.isEmpty, let role = item.role, !Item.controls.contains(role), item.words.tidy.lowercased() == wanted,
                  var element = Element(item) else { return inside }
            (element.role, element.name) = ("text", item.words.tidy)
            return [element]
        }
    }

    init?(_ item: Item) {
        guard let ref = item.ref, let role = item.role else { return nil }
        (self.ref, self.role, name) = (ref, role, item.name)
        (dialog, away) = (item.dialog ? true : nil, item.away ? true : nil)
    }
}
