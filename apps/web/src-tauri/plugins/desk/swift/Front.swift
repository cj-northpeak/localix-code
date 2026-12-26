// The app in front, from the text read there to the one put: what was read is kept here until it is put or left, and
// nowhere else.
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
    /// A read that is still under way.
    private var reading: Task<Void, Never>?
    /// The window's picture, where the read began one.
    private var picture: Task<Data, Error>?
    /// Which text is read: another one, or none, has another.
    private var turn = 0
    private let clipboard: Paste

    init(clipboard: Paste = .shared) { self.clipboard = clipboard }

    /// Reads the text in front. `told` once: with the text, where it stands and the app's name, or with why there is none.
    func read(_ told: @escaping @MainActor (Result<(String, CGRect?, String), Field.Refusal>) -> Void) {
        forget()
        guard Access.reads, let app = NSWorkspace.shared.frontmostApplication else { return told(.failure(.none)) }
        Field.bePatient()
        reading = Task {
            do throws(Field.Refusal) {
                let read = try await Reading.of(app)
                // It was left meanwhile: nothing of it is kept.
                if Task.isCancelled {
                    read.picture?.cancel()
                    throw .none
                }
                (here, picture) = (Here(source: read.source, app: app, title: Field.title(of: app)), read.picture)
                told(.success((read.source.text, read.frame, app.localizedName ?? "")))
            } catch {
                told(.failure(error))
            }
        }
    }

    /// Takes the picture of the window it was read in, the one begun with the read first.
    func shot(_ told: @escaping @MainActor (Data?) -> Void) {
        guard let here, Access.sees else { return told(nil) }
        let (asked, taking) = (turn, picture ?? Reading.picture(of: here.app, here.source.field))
        picture = nil
        Task {
            let data = try? await taking.value
            told(asked == turn ? data : nil)
        }
    }

    /// Puts the text; what was read is forgotten at once. `told` why it was copied instead.
    func put(_ text: String, after: Bool, _ told: @escaping @MainActor (Untaken?) -> Void) {
        let here = here
        forget()
        Task {
            do throws(Untaken) {
                guard let here else { throw .moved }
                try await toFront(here)
                let (app, title) = (here.app, Field.letters(of: here.title))
                let putting = Putting(source: here.source, clipboard: clipboard) { Field.letters(of: Field.title(of: app)) == title }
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
        turn += 1
        reading?.cancel()
        picture?.cancel()
        (here, reading, picture) = (nil, nil, nil)
    }

    /// The app has the keys, and is in front: the person may be in another by now.
    private func toFront(_ here: Here) async throws(Untaken) {
        guard await Paste.until({ !Self.cardHasKeys }) else { throw .untaken }
        if here.app.isActive {
            // It may be this one, whose window gets no keys by itself as the card goes.
            if NSApp?.isActive == true, NSApp.keyWindow == nil { NSApp.windows.first { $0.isVisible && $0.canBecomeMain }?.makeKey() }
            return
        }
        here.app.activate()
        guard await Paste.until({ here.app.isActive }) else { throw .away }
        // The app in front, its field has the caret a moment later. One that tells of no field is given that moment.
        if here.source.field != nil, await !Paste.until({ (try? Field(of: here.app)) != nil }) { throw .away }
        try? await Task.sleep(for: .milliseconds(150))
    }

    /// The card is a panel that has the keys without its app being in front: what is pressed would go to it.
    private static var cardHasKeys: Bool { NSApp?.keyWindow?.styleMask.contains(.nonactivatingPanel) == true }
}
