// A text goes only where the one it is for still stands, and over nothing else. The field and the app are the test's own, on a
// clipboard of its own.
import AppKit
import Testing
@testable import LocalixDesk

/// A field with its app, which copies and pastes as its keys are pressed.
@MainActor
private final class App: Typed {
    let board: NSPasteboard
    var all: String
    var range: NSRange
    var caret = true
    var focused: Bool { caret }
    var place: CGRect? { nil }
    /// Its letters all look alike.
    var plain = true
    /// Another selection than the one it is told is made in it.
    var stubborn = false
    /// It does nothing at a paste.
    var deaf = false
    private(set) var pastes = 0

    init(_ all: String, selected: NSRange) {
        (self.all, range) = (all, selected)
        board = .withUniqueName()
        board.clearContents()
        board.setString("the person's", forType: .string)
    }

    var text: String { all }
    var selected: NSRange? { range }
    var selectedText: String { (all as NSString).substring(with: range) }
    var blank: Bool { !all.contains(where: \.isLetter) }
    func even(_: NSRange) -> Bool { plain }
    func select(_ range: NSRange) { if !stubborn { self.range = range } }
    var there: String? { board.string(forType: .string) }

    var clipboard: Paste {
        Paste(on: board, press: { key in Task { @MainActor in self.press(key) } }, touches: { 0 })
    }

    private func press(_ key: Paste.Key) {
        switch key {
        case .copy:
            guard range.length > 0 else { return }
            board.clearContents()
            board.setString(selectedText, forType: .string)
        case .paste:
            guard !deaf, let text = board.string(forType: .string) else { return }
            pastes += 1
            all = (all as NSString).replacingCharacters(in: range, with: text)
            range = NSRange(location: range.location + text.utf16.count, length: 0)
        case .left: range.length = 0
        case .right: range = NSRange(location: NSMaxRange(range), length: 0)
        }
    }

    /// Has it put in, where `source` was read; why it was not.
    func put(_ text: String, _ source: Source, after: Bool = false, here: Bool = false, same: Bool = true) async -> Untaken? {
        let putting = Putting(source: source, clipboard: clipboard) { same }
        do throws(Untaken) {
            if here { try await putting.here(text) } else if after { try await putting.after(text) } else { try await putting.instead(text) }
            return nil
        } catch { return error }
    }
}

private func at(_ location: Int, _ length: Int = 0) -> NSRange { NSRange(location: location, length: length) }

@MainActor
struct PutTests {
    private func whole(_ app: App) -> Source { .field(app, .init(text: app.all, range: at(0, app.all.utf16.count))) }

    @Test func aCorrectionIsOnePasteAndTheClipboardIsGivenBack() async {
        let app = App("i know teh way", selected: at(14))
        #expect(await app.put("I know the way", whole(app)) == nil)
        #expect(app.all == "I know the way" && app.pastes == 1 && app.range == at(14))
        #expect(await Paste.until { app.there == "the person's" })
    }

    @Test func whereTheLookOfTheTextChangesEachWordIsPutByItself() async {
        let app = App("i know teh way", selected: at(0))
        app.plain = false
        #expect(await app.put("I know the way", whole(app)) == nil)
        #expect(app.all == "I know the way" && app.pastes == 2)
    }

    @Test func onlyWhatWasSelectedIsReplaced() async {
        let app = App("dear Ana, helo", selected: at(10, 4))
        #expect(await app.put("hello", .field(app, .init(text: "helo", range: at(10, 4)))) == nil)
        #expect(app.all == "dear Ana, hello")
    }

    @Test func whatGoesOnIsPutBehindAndTheTextStays() async {
        let app = App("We could meet. Best, Ana", selected: at(0, 14))
        let part = Field.Part(text: "We could meet.", range: at(0, 14))
        #expect(await app.put(" On Friday?", .field(app, part), after: true) == nil)
        #expect(app.all == "We could meet. On Friday? Best, Ana")
        #expect(await Paste.until { app.there == "the person's" })
    }

    @Test(arguments: [false, true]) func aTextThatChangedMeanwhileIsLeftAlone(after: Bool) async {
        let app = App("helo", selected: at(4))
        let source = whole(app)
        app.all = "hi there"
        #expect(await app.put("hello", source, after: after) == .moved)
        #expect(app.all == "hi there" && app.pastes == 0)
    }

    @Test(arguments: [false, true]) func nothingIsPutIntoAFieldWithoutTheCaret(after: Bool) async {
        let app = App("helo", selected: at(4))
        app.caret = false
        #expect(await app.put("hello", whole(app), after: after) == .elsewhere)
        #expect(app.pastes == 0)
    }

    /// A page has its caret back a moment after its window has the keys: ours, as the card over it goes.
    @Test(arguments: [false, true]) func aFieldWithTheCaretAMomentLaterIsWaitedFor(after: Bool) async {
        let app = App("helo", selected: at(4))
        app.caret = false
        let source = whole(app)
        Task {
            try? await Task.sleep(for: .milliseconds(120))
            app.caret = true
        }
        #expect(await app.put(after ? " there" : "hello", source, after: after) == nil)
        #expect(app.all == (after ? "helo there" : "hello"))
        let empty = App("", selected: at(0))
        empty.caret = false
        Task {
            try? await Task.sleep(for: .milliseconds(120))
            empty.caret = true
        }
        #expect(await empty.put("Sure", .blank(empty)) == nil)
        #expect(empty.all == "Sure")
    }

    @Test func nothingIsPutOverASelectionThatStays() async {
        let app = App("helo you", selected: at(5, 3))
        app.stubborn = true
        #expect(await app.put(" there", whole(app), after: true) == .selected)
        #expect(await app.put("hello you", whole(app)) == .moved)
        #expect(app.all == "helo you" && app.pastes == 0)
    }

    @Test func aReplyGoesWhereNothingIsTypedYet() async {
        let app = App("", selected: at(0))
        #expect(await app.put("Sure", .blank(app)) == nil)
        #expect(app.all == "Sure")
        #expect(await app.put("Sure", .blank(app)) == .moved, "something is typed by now")
        let other = App("", selected: at(0))
        #expect(await other.put("Sure", .blank(other), same: false) == .another)
        #expect(other.pastes == 0)
    }

    /// One that tells nothing of its fields is asked what is selected, as a person would.
    @Test func anAppThatTellsNothingIsPutIntoOnlyOverWhatWasRead() async {
        let app = App("say helo to her", selected: at(4, 4))
        #expect(await app.put("hello", .copied("helo")) == nil)
        #expect(app.all == "say hello to her")
        app.range = at(0, 3)
        #expect(await app.put("hello", .copied("helo")) == .moved)
        #expect(await app.put("Sure", .blank(nil)) == .selected)
        #expect(app.all == "say hello to her")
    }

    @Test func anAppThatTellsNothingHasItsSelectionLeftAsItIs() async {
        let app = App("say hello", selected: at(4, 5))
        #expect(await app.put(" to her", .copied("hello"), after: true) == nil)
        #expect(app.all == "say hello to her")
    }

    @Test func anAppThatTakesNothingIsSaidTo() async {
        let app = App("helo", selected: at(4))
        app.deaf = true
        #expect(await app.put("hello", whole(app)) == .untaken)
        #expect(app.there == "the person's")
    }

    @Test func aTextOfNoPlaceReadBeforeGoesWhereTheCaretIs() async {
        let app = App("dear Ana, best", selected: at(10))
        #expect(await app.put("see you. ", .blank(app), here: true, same: false) == nil)
        #expect(app.all == "dear Ana, see you. best" && app.pastes == 1 && app.range == at(19))
        #expect(await Paste.until { app.there == "the person's" })
    }

    @Test func whatIsSelectedThereIsReplacedByIt() async {
        let app = App("dear Ana, helo", selected: at(10, 4))
        #expect(await app.put("hello", .blank(app), here: true) == nil)
        #expect(app.all == "dear Ana, hello" && app.pastes == 1)
        // It is there already, and nobody could see another land.
        app.range = at(10, 5)
        #expect(await app.put("hello", .blank(app), here: true) == nil)
        #expect(app.all == "dear Ana, hello" && app.pastes == 1)
    }

    @Test func aFieldThatTakesNothingIsSaidToWhereverTheTextWasFor() async {
        let app = App("helo", selected: at(4))
        app.deaf = true
        #expect(await app.put("hello", .blank(app), here: true) == .untaken)
        app.caret = false
        #expect(await app.put("hello", .blank(app), here: true) == .elsewhere)
        #expect(app.all == "helo")
    }

    /// One that tells nothing of its fields is given it as by a person.
    @Test func anAppThatTellsNothingIsGivenItAtItsCaret() async {
        let app = App("say ", selected: at(4))
        #expect(await app.put("hello", .blank(nil), here: true) == nil)
        #expect(app.all == "say hello")
    }

    /// Nothing was read, or it is forgotten: the person has the text to paste.
    @Test(arguments: [(Placing.instead, Untaken.moved), (.after, .moved), (.here, .nowhere)])
    func whatCannotBePutIsCopied(_ how: Placing, _ why: Untaken) async {
        let app = App("", selected: at(0))
        let front = Front(clipboard: app.clipboard)
        let told = await withCheckedContinuation { told in front.put("hello", how) { told.resume(returning: $0) } }
        #expect(told == why && app.there == "hello" && front.here == nil)
    }

    /// A page ends its field with a line of its own making: where the text is replaced whole, that cannot be selected.
    @Test func whatIsPutRightEndsWithItsLastWord() {
        #expect(Field.worded(at(0, 6), in: "hello\n") == at(0, 5))
        #expect(Field.worded(at(0, 9), in: "one\ntwo\n\n") == at(0, 7))
        #expect(Field.worded(at(2, 3), in: "hello") == at(2, 3))
        #expect(Field.worded(at(0, 2), in: "\n\n") == at(0, 0))
    }

    @Test func thereIsNoPictureOfWhatWasNotRead() async {
        let front = Front(clipboard: App("", selected: at(0)).clipboard)
        #expect(await withCheckedContinuation { told in front.shot { told.resume(returning: $0) } } == nil)
    }
}

struct PlacingTests {
    /// The shell knows them by these numbers.
    @Test func theNumbersAreThoseTheShellHas() {
        #expect([Placing.instead, .after, .here].map(\.rawValue) == [0, 1, 2])
        #expect([Untaken.moved, .untaken, .nowhere].map(\.rawValue) == [1, 6, 7])
    }
}
