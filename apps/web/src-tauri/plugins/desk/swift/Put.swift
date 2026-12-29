// A text put where the last one was read: only where that still stands, and over nothing else. One that is of no such place goes
// where the caret is.
import AppKit

/// Why a text was not put in, by the number the C face has for it (`src/mac.rs`).
enum Untaken: Int32, Error {
    /// The text that was read stands there no more.
    case moved = 1
    /// The window shows another conversation.
    case another
    /// The caret is in another field.
    case elsewhere
    /// Something was selected since.
    case selected
    /// The app was behind another, and did not come to the front.
    case away
    /// The app did not take it.
    case untaken
    /// The caret is in nothing that takes a text.
    case nowhere
}

/// Where a text goes, by the number the C face has for it (`src/mac.rs`).
enum Placing: Int32, Sendable {
    /// In the place of what was read, or behind it.
    case instead, after
    /// Where the caret is now, whatever was read.
    case here
}

@available(macOS 13, *)
@MainActor
struct Putting {
    let source: Source
    let clipboard: Paste
    /// The window still shows the conversation the text was read in.
    let same: @MainActor () async -> Bool

    /// In the place of what was read.
    func instead(_ text: String) async throws(Untaken) {
        switch source {
        case let .field(field, part): try await swap(field, part, text)
        case let .copied(read):
            guard await clipboard.copied() == read else { throw .moved }
            try await paste(text, in: nil) { _ in false }
        case let .blank(field): try await insert(text, in: field)
        }
    }

    /// Behind what was read, which is not touched.
    func after(_ text: String) async throws(Untaken) {
        switch source {
        case let .field(field, part):
            try await caret(in: field)
            try await stands(part, in: field)
            let end = NSRange(location: NSMaxRange(part.range), length: 0)
            try await caret(at: end, of: field)
            try await stands(part, in: field)
            let whole = NSRange(location: part.range.location, length: part.range.length + text.utf16.count)
            try await paste(text, in: field) { await $0.holds(part.text + text, at: whole) }
        case let .copied(read):
            guard await clipboard.copied() == read else { throw .moved }
            await clipboard.goBehind(read)
            // It is selected still where the app did not hear of the key: it would be typed over.
            guard await clipboard.copied() == nil else { throw .selected }
            try await paste(text, in: nil) { _ in false }
        case let .blank(field): try await insert(text, in: field)
        }
    }

    /// Where the caret is now: in the place of what is selected there.
    func here(_ text: String) async throws(Untaken) {
        guard let field = source.field else { return try await paste(text, in: nil) { _ in false } }
        try await caret(in: field)
        let range = await field.selected
        // The same again changes nothing, by which it would be seen to land.
        if let range, range.length > 0, await field.selectedText == text { return }
        try await paste(text, in: field) { field in
            guard let range else { return await field.text.plain.contains(text.plain) }
            return await field.holds(text, at: NSRange(location: range.location, length: text.utf16.count))
        }
    }

    /// Where the caret is, while nothing is typed there yet.
    private func insert(_ text: String, in field: (any Typed)?) async throws(Untaken) {
        if await field?.blank == false { throw .moved }
        // The app may show another conversation by now, in the same field.
        guard await same() else { throw .another }
        if let field {
            try await caret(in: field)
        } else if await clipboard.copied() != nil {
            // An app that tells of no field is asked for what is selected as a person would.
            throw .selected
        }
        try await paste(text, in: field) { await $0.text.plain.contains(text.plain) }
    }

    private func stands(_ part: Field.Part, in field: any Typed) async throws(Untaken) {
        // The keys go to the field with the caret, whichever is looked at.
        guard await field.focused else { throw .elsewhere }
        guard await field.holds(part.text, at: part.range) else { throw .moved }
    }

    /// The field has the caret, now or a moment later: a page gets it back only after its window has the keys, and that is
    /// how it is with our own each time, as the card over it goes.
    private func caret(in field: any Typed) async throws(Untaken) {
        guard await Paste.until({ await field.focused }) else { throw .elsewhere }
    }

    /// Brings the caret there, out of anything that is selected.
    private func caret(at end: NSRange, of field: any Typed) async throws(Untaken) {
        guard await Paste.until({
            if await field.selected != end { await field.select(end) }
            return await field.selected == end
        }) else { throw .selected }
        // An editor may take its own selection back a moment later.
        try? await Task.sleep(for: .milliseconds(60))
        guard await field.selected == end else { throw .selected }
    }

    private func swap(_ field: any Typed, _ part: Field.Part, _ text: String) async throws(Untaken) {
        // One paste is undone at one stroke, but takes the look of its first letter: where bold or a
        // link stands between two changes, each is put by itself.
        guard let whole = Change(from: part.text, to: text) else { return }
        let even = await field.even(whole.range.moved(by: part.range.location))
        let changes = even ? [whole] : Change.each(from: part.text, to: text)
        try await caret(in: field)
        try await stands(part, in: field)
        var caret = await field.selected.map(NSMaxRange)
        // From the last to the first: what stands before a change keeps its place.
        for change in changes.reversed() {
            let old = change.range.moved(by: part.range.location)
            // Nothing is pasted over what is not known to be selected. A field that has just got the keys back may
            // choose its own text a moment later.
            guard await Paste.until({
                if await field.selected != old { await field.select(old) }
                guard await field.selected == old else { return false }
                return await field.selectedText.plain == change.old.plain
            }) else { throw .moved }
            let new = NSRange(location: old.location, length: change.new.utf16.count)
            try await paste(change.new, in: field) { field in
                guard await field.selected != old else { return false }
                return await field.holds(change.new, at: new)
            }
            caret = caret.map { change.moved($0, in: old) }
        }
        if let caret { await field.select(NSRange(location: caret, length: 0)) }
    }

    /// Pastes a text; `stands` says that the field has it. One that the app has read is told as not put only where the field
    /// is as it was.
    private func paste(_ text: String, in field: (any Typed)?, _ stands: @escaping @MainActor (any Typed) async -> Bool) async throws(Untaken) {
        let before = await field?.text
        let landed: @MainActor () async -> Bool = {
            guard let field, await field.text != before else { return false }
            return await stands(field)
        }
        switch await clipboard.put(text, landed: landed) {
        case .seen: return
        // An app that said nothing of its field says nothing of this either.
        case .read: if let field, await field.text == before { throw .untaken }
        case .no: throw .untaken
        }
    }
}
