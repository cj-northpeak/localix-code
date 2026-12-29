// A text put where the caret is now in an app that is worked in, whatever was looked at there before: the field is read as the app
// has its keys back.
import AppKit

@available(macOS 13, *)
extension Front {
    func putHere(_ text: String, in app: NSRunningApplication) async throws(Untaken) {
        if Field.secret(app) { throw .nowhere }
        let isTerminal = Field.terminal(app)
        // In a terminal the end of a line would run it: the person is to do that.
        guard let text = isTerminal ? text.command : text else { throw .untaken }
        try await toFront(app, field: false)
        // A terminal says of no field that it takes a text, and an app that tells of none may take one all the same.
        let field = isTerminal ? nil : try await field(in: app)
        do throws(Untaken) {
            try await Putting(source: .blank(field.map(Afar.init)), clipboard: clipboard) { true }.here(text)
        } catch {
            // Nobody read it: there is nothing that takes a text, or one that is only read.
            guard error == .untaken, !isTerminal else { throw error }
            guard let node = field?.node, await off({ Round.writes(node) }) else { throw .nowhere }
            throw error
        }
    }

    /// The field with the caret, now or a moment later: a page has it back only after its window has the keys. None, where the app
    /// does not say what the person types in.
    private func field(in app: NSRunningApplication) async throws(Untaken) -> Field? {
        _ = try? await Awake.focus(in: app)
        var came: Result<Field, Field.Refusal> = .failure(.none)
        _ = await Paste.until {
            do throws(Field.Refusal) { came = .success(try await Field(of: app)) } catch { came = .failure(error) }
            return (try? came.get()) != nil
        }
        switch came {
        case let .success(field): return field
        case .failure(.asleep): return nil
        case .failure(.silent): throw .untaken
        case .failure: throw .nowhere
        }
    }
}
