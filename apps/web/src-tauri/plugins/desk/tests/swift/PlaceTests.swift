// A place of a picture on the screen, words that are waited for, a menu read by one path alone, and whose things over the app
// are never told: without an app.
import Foundation
import Testing
@testable import LocalixDesk

struct PlaceTests {
    private let shown = Shown(window: 7, frame: CGRect(x: 100, y: 50, width: 800, height: 600), width: 1568, height: 1176)

    @Test func aPlaceOfThePictureIsOneOfTheScreen() throws {
        let point = try shown.point(At(x: 784, y: 588, width: 1568, height: 1176), now: shown.frame)
        #expect(point == CGPoint(x: 500, y: 350))
    }

    @Test func aPlaceOfAWindowThatMovedIsRefused() {
        let at = At(x: 10, y: 10, width: 1568, height: 1176)
        for now in [shown.frame.offsetBy(dx: 1, dy: 0), CGRect(x: 100, y: 50, width: 801, height: 600), nil] {
            #expect(throws: Words.self) { try shown.point(at, now: now) }
        }
    }

    @Test func aPlaceOutsideOrOfAnotherPictureIsRefused() {
        for at in [At(x: 1568, y: 5, width: 1568, height: 1176), At(x: 5, y: -1, width: 1568, height: 1176), At(x: 5, y: 5, width: 800, height: 600)] {
            #expect(throws: Words.self) { try shown.point(at, now: shown.frame) }
        }
    }
}

/// What a page draws over itself, by the way from the focus out to the page.
struct DrawnTests {
    private let page = Drawn.Step(role: "AXWebArea")
    private let group = Drawn.Step(role: "AXGroup")
    private let menu = Drawn.Step(role: "AXMenu")

    @Test func theOutermostOverThePageIsTold() {
        let dialog = Drawn.Step(role: "AXGroup", isDialog: true)
        #expect(Drawn.outermost(of: [group, menu, group, page]) == 1)
        #expect(Drawn.outermost(of: [group, menu, dialog, group, page, dialog]) == 2)
        #expect(Drawn.outermost(of: [group, page]) == nil)
        // One that is shut, and one of an app that has no page.
        #expect(Drawn.outermost(of: [Drawn.Step(role: "AXMenu", height: 0), page]) == nil)
        #expect(Drawn.outermost(of: [menu, Drawn.Step(role: "AXWindow")]) == nil)
    }

    @Test func aCommandOfAPagesMenuIsPressedWhileItIsSeen() {
        let round = ["AXMenuItem", "AXMenu", "AXGroup", "AXWebArea", "AXGroup", "AXWindow"]
        #expect(!Hand.isShut(in: round, height: 28) && Hand.isShut(in: round, height: 0))
        // One of the system's is there only while its own window is; one with no menu round it is a window's.
        #expect(Hand.isShut(in: ["AXMenuItem", "AXMenu", "AXButton", "AXWindow"], height: 22))
        #expect(!Hand.isShut(in: ["AXMenuItem", "AXGroup", "AXWindow"], height: 22))
    }
}

struct WantedTests {
    private func button(_ name: String, value: String? = nil) -> Item { Item(role: "button", name: name, value: value, ref: "e1") }

    @Test func aShortNameAValueAndWordsAreFoundInAnyCase() {
        let wanted = Wanted("light")
        #expect(wanted.isSaid(in: [Item(kids: [button("Auto"), button("Light")])]))
        #expect(wanted.isSaid(in: [button("Appearance", value: "Light")]))
        #expect(wanted.isSaid(in: [Item(role: "text", name: "Twilight begins")]))
        #expect(!wanted.isSaid(in: [button("Dark")]) && !Wanted(" ").isSaid(in: [button("Light")]))
    }

    /// An app may cut one line into several.
    @Test func wordsAreFoundAcrossTheThingsThatSayThem() {
        let line = Item(kids: [Item(role: "text", name: "3 files"), Item(role: "text", name: "copied\nto Desktop")])
        #expect(Wanted("Files copied to desktop").isSaid(in: [line]))
    }
}

/// A menu that remembers which of its parts were opened.
private final class Menu: Entry {
    let title: String
    private let kids: [Menu]
    private(set) var opened = false

    init(_ title: String, _ kids: [Menu] = []) { (self.title, self.kids) = (title, kids) }

    var under: [Menu] {
        opened = true
        return kids
    }
}

struct MenuTests {
    private let file = Menu("File", [Menu("Open…"), Menu("Export", [Menu("PDF…"), Menu("Text…")])])
    private let edit = Menu("Edit", [Menu("Find", [Menu("Find Next")])])

    @Test func onlyTheMenusOfThePathAreOpened() throws {
        let (lines, path) = try Commands.led(by: ["file", "Export", "PDF..."], from: [file, edit])
        #expect(lines.map(\.title) == ["PDF…", "Text…"] && path == ["File", "Export"])
        #expect(file.opened && !edit.opened)
    }

    /// The closest are told of the menu it stopped at.
    @Test func aCommandThatIsNotThereLeavesItsNeighbours() throws {
        let (lines, path) = try Commands.led(by: ["File", "Save"], from: [file, edit])
        #expect(lines.map(\.title) == ["Open…", "Export"] && path == ["File"])
        #expect(throws: Words("the menu has no \"View\"; it has: File, Edit")) { try Commands.led(by: ["View", "Zoom"], from: [file, edit]) }
    }
}

struct BarTests {
    /// Their icons, menus and windows are not told of, nor is a question about a password or a permission.
    @Test func passwordManagersAndTheSystemsQuestionsAreLeftAlone() {
        for id in ["com.1password.1password", "com.1password.1password-launcher", "com.bitwarden.desktop", "com.apple.Passwords",
                   "com.apple.Passwords.MenuBarExtra", "com.apple.SecurityAgent", "com.apple.UserNotificationCenter"] {
            #expect(Field.secret(id), "\(id)")
        }
        #expect(!Field.secret("com.apple.controlcenter") && !Field.secret("com.apple.mail") && !Field.secret(""))
    }

    @Test func whatFloatsIsAboveTheWindowsAndNoPartOfTheBarItself() {
        let frame = CGRect(x: 0, y: 0, width: 300, height: 400)
        let all = [(1, 0), (2, 24), (3, 25), (4, 101), (5, 23)].map { Window(id: 1, owner: $0.0, layer: $0.1, frame: frame) }
        #expect(Bar.floats(all).keys.sorted() == [4, 5])
    }
}
