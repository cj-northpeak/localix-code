// What an outline says of a window, and what a name finds in it: of a tree of the test's own.
import Testing
@testable import LocalixDesk

private func text(_ words: String, away: Bool = false) -> Item { Item(role: "text", name: words, ref: "e0", away: away) }
private func control(_ role: String, _ name: String, _ ref: String, value: String? = nil, states: [String] = []) -> Item {
    Item(role: role, name: name, value: value, states: states, ref: ref)
}

private func lines(_ items: [Item], most: Int = Lines.most) -> String { Lines.text(of: items.compactMap { $0.told() }, most: most) }

struct OutlineTests {
    @Test func aThingIsALineAsAPageHasIt() {
        let form = Item(role: "form", name: "Mail", kids: [
            Item(kids: [control("textbox", "Subject", "e4", value: "Re:\n trip", states: ["focused"])]),
            control("checkbox", "Urgent", "e5", states: ["checked", "disabled"]),
            control("textbox", "Password", "e6"),
            text("Sent"), text("today"),
            control("button", "Send", "e2"),
        ])
        #expect(lines([form]) == """
        - form "Mail"
          - textbox "Subject" [focused] [ref=e4]: Re: trip
          - checkbox "Urgent" [checked] [disabled] [ref=e5]
          - textbox "Password" [ref=e6]
          - text "Sent today"
          - button "Send" [ref=e2]
        """)
    }

    @Test func whatSaysNothingIsNotTold() {
        #expect(lines([Item(kids: [Item(role: "group")]), Item(role: "list"), text("·"), Item(role: "img")]) == "")
        #expect(lines([Item(role: "group", ref: "e1", kids: [text("Hi")])]) == "- text \"Hi\"")
    }

    @Test func aRowIsItsWordsAndTheControlsInIt() {
        let row = Item(role: "row", ref: "e7", kids: [
            Item(role: "cell", ref: "e8", kids: [text("Ana")]),
            Item(role: "cell", ref: "e9", kids: [text("Re: trip"), control("button", "Delete", "e10")]),
        ])
        #expect(lines([Item(role: "table", kids: [row])]) == """
        - table
          - row "Ana | Re: trip Delete" [ref=e7]
            - button "Delete" [ref=e10]
        """)
    }

    @Test func aHeadingOrALinkSaysItsWordsOnce() {
        let link = Item(role: "link", ref: "e1", kids: [text("Read more")])
        #expect(lines([link]) == "- link \"Read more\" [ref=e1]")
        #expect(lines([Item(role: "heading", ref: "e2", kids: [link])]) == """
        - heading "Read more"
          - link "Read more" [ref=e1]
        """)
    }

    /// A page may take presses as a whole, and is no button for it.
    @Test func aPaneThatCanBePressedIsNoButton() {
        let kids = (0 ..< 20).map { control("button", "Go \($0)", "e\($0)") }
        let told = Item(role: "button", ref: "e99", kids: kids).told()
        #expect(told?.role == nil && told?.kids.count == 20)
    }

    @Test func aLongWindowLosesFirstWhatIsAway() {
        var far = control("button", "Far", "e2")
        far.away = true
        let items = [control("button", "Near", "e1"), text(String(repeating: "word ", count: 60), away: true), far]
        #expect(lines(items, most: 200) == "- button \"Near\" [ref=e1]\n- button \"Far\" [ref=e2]")
        let many = (0 ..< 1000).map { control("button", "Button number \($0)", "e\($0)") }
        let told = lines(many)
        #expect(told.utf16.count <= Lines.most && told.hasSuffix("… (the outline stops here)"))
    }

    @Test func controlsOfOneNameAreToldByTheirRow() {
        let rows = ["Ana", "Ben"].enumerated().map { at, name in
            Item(role: "row", name: name, ref: "e\(at)", kids: [control("button", "Delete", "e1\(at)")])
        }
        let found = Element.all(of: rows).filter { $0.role == "button" }
        #expect(found.map(\.of) == ["Ana", "Ben"])
        #expect(Element.all(of: [control("button", "Send", "e1"), text("Hi")]) == [Element(control("button", "Send", "e1"))])
    }

    /// A person is asked about it, so it has to be told from the others.
    @Test func aControlWithNoNameIsToldByWhatStandsByIt() {
        let row = Item(role: "row", name: "Books", ref: "e1", kids: [control("switch", "", "e2")])
        let pane = [text("Clipboard"), control("switch", "", "e3"), control("button", "", "e4")]
        #expect(Element.all(of: [row] + pane).map(\.of) == [nil, "Books", "Clipboard", nil])
    }

    @Test func theWindowsTitleIsSaidOnceButNamesItsRow() {
        let row = Item(role: "row", ref: "e1", kids: [Item(role: "cell", ref: "e2", kids: [text("Spotlight")])])
        let items = Item.untitled([Item(role: "tree", ref: "e3", kids: [row]), text("Spotlight"), text("Finds things")], "Spotlight")
        #expect(lines(items) == """
        - tree [ref=e3]
          - row "Spotlight" [ref=e1]
        - text "Finds things"
        """)
    }

    @Test func aNameIsFoundInWordsAlone() {
        let card = Item(role: "group", name: "Weekend rides", ref: "e1", kids: [text("Weekend  Rides"), control("button", "Weekend rides", "e3")])
        let found = Element.saying("weekend rides", in: [card])
        #expect(found.count == 1 && found.first?.role == "text" && found.first?.ref == "e0")
        #expect(Element.saying("", in: [card]).isEmpty)
    }

    @Test func aRoleIsInTheWordsOfAPage() {
        #expect(Item.role("AXTextField", "AXSecureTextField") == "textbox")
        #expect(Item.role("AXTextField", "AXSearchField") == "searchbox")
        #expect(Item.role("AXCheckBox", "AXSwitch") == "switch")
        #expect(Item.role("AXPopUpButton", nil) == "combobox")
        #expect(Item.role("AXScrollArea", nil) == nil)
    }

    @Test func aRefHoldsForTwoOutlinesAndKeepsItsName() throws {
        let (one, other) = (Node(app: 1), Node(app: 2))
        var refs = Refs("7")
        refs.begin()
        let (first, ref) = (refs.epoch, refs.ref(for: one))
        refs.begin()
        #expect(refs.ref(for: other) != ref && refs.ref(for: one) == ref)
        #expect(try refs.node(ref, first) == one)
        #expect(try refs.node(ref, nil) == one)
        refs.begin()
        #expect(throws: Words.self) { try refs.node(ref, first) }
        #expect(throws: Words("no control has the ref e99")) { try refs.node("e99", nil) }
    }
}
