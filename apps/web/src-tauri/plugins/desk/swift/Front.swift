// The app in front, from the text read there to the one put, and the window that is asked about meanwhile (`Ask.swift`):
// what was read is kept here until it is put or left, and nowhere else.
import AppKit

@available(macOS 13, *)
@MainActor
final class Front {
    /// What was read, and where.
    struct Here {
        let source: Source
        let app: NSRunningApplication
        /// The window's title then: another conversation has another.
        let title: String
    }

    private(set) var here: Here?
    /// The window that was looked at, until it is left: it can be asked about after a text is put there too.
    private(set) var seen: Seen?
    /// The controls of it that an outline has named.
    var refs = Refs("")
    /// The last of the questions, one after another.
    var asking: Task<Void, Never>?
    /// A read that is still under way.
    private var reading: Task<Void, Never>?
    /// The window's picture, where the read began one.
    private var picture: Task<Data, Error>?
    /// Which text is read: another one, or none, has another.
    private var turn = 0
    let clipboard: Paste

    init(clipboard: Paste = .shared) { self.clipboard = clipboard }

    /// Reads the text in front. `told` once: with the text, where it stands and the app's name, or with why there is none.
    func read(_ told: @escaping @MainActor (Result<(String, CGRect?, String), Field.Refusal>) -> Void) {
        forget()
        guard Access.reads, let app = NSWorkspace.shared.frontmostApplication else { return told(.failure(.none)) }
        Field.bePatient()
        reading = Task {
            do throws(Field.Refusal) {
                let read = try await Reading.of(app)
                let title = await off { Field.title(of: app) }
                // It was left meanwhile: nothing of it is kept.
                if Task.isCancelled {
                    read.picture?.cancel()
                    throw .none
                }
                (here, picture) = (Here(source: read.source, app: app, title: title), read.picture)
                told(.success((read.source.text, read.frame, app.localizedName ?? "")))
            } catch {
                told(.failure(error))
            }
        }
    }

    /// Looks where the person is. A text there is kept as one that is read, and the window to be asked about.
    func look(_ told: @escaping @MainActor (Result<Data, Words>) -> Void) {
        forget()
        guard Access.reads else { return told(.failure(Words("reads"))) }
        guard let app = NSWorkspace.shared.frontmostApplication else { return told(.failure(Words("silent"))) }
        if Field.secret(app) { return told(.failure(Words("closed"))) }
        Field.bePatient()
        let asked = turn
        reading = Task {
            do throws(Words) {
                let looking = try await Looking(at: app)
                let title = looking.look.spot.window.title
                if asked != turn || Task.isCancelled {
                    looking.reading?.picture?.cancel()
                    throw .closed
                }
                here = looking.reading.map { Here(source: $0.source, app: app, title: title) }
                picture = looking.reading?.picture
                let root = looking.root ?? Node(app: app.processIdentifier)
                seen = Seen(turn: asked, app: app, root: root, focus: looking.focus, place: looking.place)
                refs = Refs("\(asked)")
                told(.success(try Self.written(looking.look)))
            } catch {
                told(.failure(error))
            }
        }
    }

    /// Looks once more, the person having done something in the app that was looked at: what they have chosen by now. Null, and
    /// the last look stands, where they are in another app, or, but for `any`, there is nothing to take.
    func again(any: Bool, _ told: @escaping @MainActor (Result<Data, Words>) -> Void) {
        guard let last = seen, last.app.isActive else { return told(Self.nothing) }
        Task {
            do throws(Words) {
                let looking = try await Looking(at: last.app, copies: false)
                // Something else was looked at, read or put meanwhile.
                guard seen?.turn == last.turn, any || looking.hasSomething else { return told(Self.nothing) }
                spend()
                here = looking.reading.map { Here(source: $0.source, app: last.app, title: looking.look.spot.window.title) }
                let root = looking.root ?? last.root
                seen = Seen(turn: turn, app: last.app, root: root, focus: looking.focus, place: looking.place)
                refs = Refs("\(turn)")
                told(.success(try Self.written(looking.look)))
            } catch {
                told(.failure(error))
            }
        }
    }

    private static let nothing = Result<Data, Words>.success(Data("null".utf8))

    /// Takes the picture of the window it was read in, the one begun with the read first.
    func shot(_ told: @escaping @MainActor (Data?) -> Void) {
        guard let app = here?.app ?? seen?.app, Access.sees else { return told(nil) }
        let (asked, begun, field, seen) = (turn, picture, here?.source.field, seen)
        picture = nil
        Task {
            var taking = begun
            if taking == nil {
                let (place, window) = await (field?.place ?? seen?.place, off { seen?.root.frame })
                taking = Reading.picture(of: app, at: place, in: window)
            }
            let data = try? await taking?.value
            told(asked == turn ? data : nil)
        }
    }

    /// Puts the text; what was read is forgotten at once, but not the window that was looked at. `told` why it was copied instead.
    func put(_ text: String, after: Bool, _ told: @escaping @MainActor (Untaken?) -> Void) {
        let here = here
        spend()
        Task {
            do throws(Untaken) {
                guard let here else { throw .moved }
                // In a terminal the end of a line would run it: the person is to do that.
                guard let text = Field.terminal(here.app) ? text.command : text else { throw .untaken }
                try await toFront(here.app, field: here.source.field != nil)
                let (app, title) = (here.app, Field.letters(of: here.title))
                let putting = Putting(source: here.source, clipboard: clipboard) { await off { Field.letters(of: Field.title(of: app)) } == title }
                if after { try await putting.after(text) } else { try await putting.instead(text) }
                told(nil)
            } catch {
                // It is not put where it was not meant to go: the person has it to paste.
                clipboard.copy(text)
                told(error)
            }
        }
    }

    func forget() {
        spend()
        (seen, refs) = (nil, Refs(""))
    }

    /// What was read is nobody's any more, nor what is still being read.
    private func spend() {
        turn += 1
        reading?.cancel()
        picture?.cancel()
        (here, reading, picture) = (nil, nil, nil)
    }

    /// The app has the keys, and is in front: the person may be in another by now.
    func toFront(_ app: NSRunningApplication, field: Bool) async throws(Untaken) {
        guard await Paste.until({ !Self.cardHasKeys }) else { throw .untaken }
        if app.isActive {
            // It may be this one, whose window gets no keys by itself as the card goes.
            if NSApp?.isActive == true, NSApp.keyWindow == nil { NSApp.windows.first { $0.isVisible && $0.canBecomeMain }?.makeKey() }
            return
        }
        app.activate()
        // The system heeds that from an app that is in front itself, which ours is not under its window; this from any that may
        // act in others.
        let id = app.processIdentifier
        await off { _ = Node(app: id).set(kAXFrontmostAttribute, kCFBooleanTrue) }
        guard await Paste.until({ app.isActive }) else { throw .away }
        // The app in front, its field has the caret a moment later. One that tells of no field is given that moment.
        if field, await !Paste.until({ (try? await Field(of: app)) != nil }) { throw .away }
        try? await Task.sleep(for: .milliseconds(150))
    }

    /// The card is a panel that has the keys without its app being in front: what is pressed would go to it.
    private static var cardHasKeys: Bool { NSApp?.keyWindow?.styleMask.contains(.nonactivatingPanel) == true }
}
