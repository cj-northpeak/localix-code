// The field a text is typed in, as much of it as a text is put by. `Field` is one of another app; a test has its own.
import CoreGraphics
import Foundation

@available(macOS 13, *)
@MainActor
protocol Typed {
    /// All that stands in it.
    var text: String { get }
    var selectedText: String { get }
    /// By UTF-16 units; none, where the app does not say.
    var selected: NSRange? { get }
    /// Nothing is typed in it.
    var blank: Bool { get }
    /// The person's caret is in this field, and not in another of the app.
    func focused() async -> Bool
    /// Where the field stands, from the top left of the main screen.
    var place: CGRect? { get }
    /// The letters of a range all look alike, or the app has no word for how they look.
    func even(_ range: NSRange) -> Bool
    func select(_ range: NSRange)
}

@available(macOS 13, *)
extension Typed {
    /// `text` stands at `range`.
    func holds(_ text: String, at range: NSRange) -> Bool {
        let all = self.text as NSString
        return NSMaxRange(range) <= all.length && all.substring(with: range).plain == text.plain
    }
}

extension String {
    /// A page keeps a space beside its tags as one that does not break: to us they are one.
    var plain: String { replacingOccurrences(of: "\u{a0}", with: " ") }
}
