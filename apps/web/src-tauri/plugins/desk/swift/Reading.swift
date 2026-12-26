// The text in front of the person, or an empty place for one; and the picture of its window.
import AppKit

@available(macOS 13, *)
enum Source {
    case field(any Typed, Field.Part)
    /// What was selected in an app that tells nothing of its fields.
    case copied(String)
    /// Nothing is typed yet; no field where the app does not tell of it.
    case blank((any Typed)?)

    var text: String {
        switch self {
        case let .field(_, part): part.text
        case let .copied(text): text
        case .blank: ""
        }
    }

    var field: (any Typed)? {
        switch self {
        case let .field(field, _): field
        case .copied: nil
        case let .blank(field): field
        }
    }
}

@available(macOS 13, *)
@MainActor
struct Reading {
    let source: Source
    /// Where the text stands.
    let frame: CGRect?
    /// The window's picture, begun while an empty place was still being looked into.
    var picture: Task<Data, Error>?

    /// Nobody waits for it any more, or the app is behind another by now, whose words nobody asked about.
    private static func over(_ app: NSRunningApplication) -> Bool { Task.isCancelled || !app.isActive }

    static func of(_ app: NSRunningApplication) async throws(Field.Refusal) -> Reading {
        var field: Field?
        let refusal: Field.Refusal
        do {
            let found = try await self.found(in: app)
            field = found
            let part = try found.part()
            return Reading(source: .field(found, part), frame: found.frame(of: part.range))
        } catch {
            refusal = error
        }
        guard [.none, .asleep, .empty].contains(refusal) else { throw refusal }
        let blank = refusal != .none
        guard !over(app) else { throw .none }
        // A reply is wanted where nothing is typed: its picture is on its way meanwhile, if the system lets it be taken.
        let picture = blank && Access.sees ? Self.picture(of: app, field) : nil
        let frame = field?.frame(of: NSRange())
        // An app may say that a field is empty and still have something selected in it, but mostly it is
        // right, and the person waits.
        if let text = await Paste.shared.copied(within: refusal == .empty ? Paste.glance : Paste.copying), text.contains(where: \.isLetter) {
            guard text.utf16.count <= Field.most else { throw .long }
            return Reading(source: .copied(text), frame: frame)
        }
        guard blank else { throw refusal }
        return Reading(source: .blank(field), frame: frame, picture: picture)
    }

    static func picture(of app: NSRunningApplication, _ field: (any Typed)?) -> Task<Data, Error> {
        let (id, place) = (app.processIdentifier, field?.place)
        return Task {
            guard #available(macOS 14, *) else { throw Late() }
            return try await within(Shot.patience) { try await Shot.taken(of: id, field: place) }
        }
    }

    /// The field. A page just opened takes a moment to tell of it; an app that sleeps is woken, which
    /// Chrome needs two seconds for, once in its life.
    private static func found(in app: NSRunningApplication) async throws(Field.Refusal) -> Field {
        for wait in [Duration.milliseconds(200), .seconds(3)] {
            var refusal: Field.Refusal?
            var field: Field?
            _ = await Paste.until(within: wait) {
                do throws(Field.Refusal) { field = try Field(of: app) } catch { refusal = error }
                return field != nil || ![.asleep, .silent].contains(refusal)
            }
            if let field { return field }
            if let refusal, ![.asleep, .silent].contains(refusal) { throw refusal }
            // It was asked twice and said nothing: to wake it would only take longer.
            if refusal == .silent { throw .silent }
            if Task.isCancelled { throw .none }
            Field.wake(app)
        }
        throw .asleep
    }
}
