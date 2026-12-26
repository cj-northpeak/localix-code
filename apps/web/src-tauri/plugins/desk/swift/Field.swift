// The text field of another app, through the Mac's accessibility: what stands in it, where on the
// screen, and a part of it selected.
import AppKit
import ApplicationServices

@available(macOS 13, *)
@MainActor
struct Field: Typed {
    /// What is put right: this much of the field, by UTF-16 units, as the system counts.
    struct Part: Equatable {
        let text: String
        let range: NSRange
    }

    enum Refusal: Error {
        /// No text is seen here: no field, or the app does not say.
        case none
        /// The field has nothing in it yet.
        case empty
        /// Not a place for a text.
        case closed
        /// The app does not say what the person types in: it may have to be woken.
        case asleep
        /// The app does not answer at all: it hangs, or is busy with something else.
        case silent
        case secret
        /// Too long to take whole: the person selects a part.
        case long
    }

    /// The longest text taken, in UTF-16 units: past it the person selects a part.
    static let most = 4000

    /// Apps that are left alone: terminals, whose text is not being written, and those whose windows show secrets.
    private static let closed: Set = [
        "com.apple.Terminal", "com.googlecode.iterm2", "com.mitchellh.ghostty", "net.kovidgoyal.kitty",
        "org.alacritty", "com.github.wez.wezterm", "dev.warp.Warp-Stable", "co.zeit.hyper",
        "com.1password.1password", "com.agilebits.onepassword7", "com.bitwarden.desktop",
        "com.apple.Passwords", "com.apple.keychainaccess",
    ]

    /// Nothing of the app is read, seen or put into.
    static func closed(_ app: NSRunningApplication) -> Bool { closed.contains(app.bundleIdentifier ?? "") }

    /// How long any app has to answer one question about its text, in seconds. The questions are asked on the main
    /// thread, and the system's own patience is several times that.
    private static let patience: Float = 0.5

    /// Holds for the whole program.
    static func bePatient() { AXUIElementSetMessagingTimeout(AXUIElementCreateSystemWide(), patience) }

    /// The letters of that title, to tell one conversation from another: a number of unread messages comes and goes.
    static func letters(of title: String) -> String { title.filter(\.isLetter) }

    /// The title of the app's window in front.
    static func title(of app: NSRunningApplication) -> String {
        let whole = AXUIElementCreateApplication(app.processIdentifier)
        guard let window = element(value(whole, kAXFocusedWindowAttribute)) else { return "" }
        return value(window, kAXTitleAttribute) as? String ?? ""
    }

    let element: AXUIElement
    let app: NSRunningApplication

    /// What is asked off the main thread. The system's own names for an app and its field: they never change, and any thread
    /// may ask by them.
    private struct Asked: @unchecked Sendable {
        let app, field: AXUIElement
    }

    /// The person's caret is in this field, and not in another of the app. Not asked on the main thread: where the app is
    /// this very one, whose page is just getting its caret back, the answer needs that thread, and each question would
    /// hold it until it is given up.
    func focused() async -> Bool {
        let asked = Asked(app: AXUIElementCreateApplication(app.processIdentifier), field: element)
        return await Task.detached {
            Self.element(Self.value(asked.app, kAXFocusedUIElementAttribute)).map { CFEqual($0, asked.field) } ?? false
        }.value
    }

    /// The field the person types in now.
    init(of app: NSRunningApplication) throws(Refusal) {
        if Self.closed(app) { throw .closed }
        let whole = AXUIElementCreateApplication(app.processIdentifier)
        var found: CFTypeRef?
        let from = ContinuousClock.now
        let said = AXUIElementCopyAttributeValue(whole, kAXFocusedUIElementAttribute as CFString, &found)
        guard let element = Self.element(found) else {
            // One that knows nothing of such questions says the same at once.
            throw said == .cannotComplete && from.duration(to: .now) > .seconds(Double(Self.patience)) / 2 ? .silent : .asleep
        }
        let role = Self.value(element, kAXRoleAttribute) as? String
        guard Self.value(element, kAXSubroleAttribute) as? String != kAXSecureTextFieldSubrole else { throw .secret }
        guard [kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole].contains(role) else { throw .none }
        self.element = element
        self.app = app
    }

    /// An app built on Chromium tells of its fields only once asked to: Electron's by a name of its
    /// own, Chrome by the one VoiceOver uses. It stays awake until it quits.
    static func wake(_ app: NSRunningApplication) {
        let whole = AXUIElementCreateApplication(app.processIdentifier)
        if AXUIElementSetAttributeValue(whole, "AXManualAccessibility" as CFString, kCFBooleanTrue) != .success {
            AXUIElementSetAttributeValue(whole, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
        }
    }

    var text: String { Self.value(element, kAXValueAttribute) as? String ?? "" }
    var selectedText: String { Self.value(element, kAXSelectedTextAttribute) as? String ?? "" }

    /// Nothing is typed in it: no letter, or only what the app shows in an empty one.
    var blank: Bool {
        let all = text
        return !all.contains { $0.isLetter || $0.isNumber } || all == Self.value(element, kAXPlaceholderValueAttribute) as? String
    }

    var selected: NSRange? {
        guard let value = Self.value(element, kAXSelectedTextRangeAttribute), CFGetTypeID(value) == AXValueGetTypeID()
        else { return nil }
        var range = CFRange()
        guard AXValueGetValue(value as! AXValue, .cfRange, &range) else { return nil }
        return Self.range(range)
    }

    /// A range as an app gives it; one that says there is none ends a program that cuts a text by it.
    static func range(_ range: CFRange) -> NSRange? {
        range.location >= 0 && range.length >= 0 ? NSRange(location: range.location, length: range.length) : nil
    }

    /// What to put right: what is selected, else the whole field, else the paragraph of the caret.
    func part() throws(Refusal) -> Part {
        let (all, selected) = (text as NSString, selected)
        if blank { throw .empty }
        let whole: NSRange = if let selected, selected.length > 0 {
            selected
        } else if all.length <= Self.most {
            NSRange(location: 0, length: all.length)
        } else {
            all.paragraphRange(for: NSRange(location: min(selected?.location ?? 0, all.length), length: 0))
        }
        guard whole.length <= Self.most else { throw .long }
        guard NSMaxRange(whole) <= all.length else { throw .none }
        let range = Self.worded(whole, in: all)
        let part = all.substring(with: range)
        guard part.contains(where: \.isLetter) else { throw .none }
        return Part(text: part, range: range)
    }

    /// `range` without the ends of lines it ends with. A page tells of one after the last line that nobody typed, and it
    /// cannot be selected.
    static func worded(_ range: NSRange, in text: NSString) -> NSRange {
        var length = range.length
        while length > 0, let last = Unicode.Scalar(text.character(at: range.location + length - 1)),
              CharacterSet.newlines.contains(last) { length -= 1 }
        return NSRange(location: range.location, length: length)
    }

    /// The letters of `range` all look alike, or the app has no word for how they look.
    func even(_ range: NSRange) -> Bool {
        let (told, error) = told(kAXAttributedStringForRangeParameterizedAttribute, of: range)
        // An app that knows and fails has a look it cannot hand over: TextEdit and a link.
        guard let text = told as? NSAttributedString else { return error != .failure }
        // What the app marks by itself is no look of the text.
        let marks: Set = ["AXMisspelled", "AXMarkedMisspelled", "AXAutocorrected", "AXDidSpellCheck"]
        var looks: Set<NSDictionary> = []
        text.enumerateAttributes(in: NSRange(location: 0, length: text.length)) { all, _, _ in
            looks.insert(all.filter { !marks.contains($0.key.rawValue) } as NSDictionary)
        }
        return looks.count < 2
    }

    /// Selects `range` in the app.
    func select(_ range: NSRange) {
        var range = CFRange(location: range.location, length: range.length)
        guard let value = AXValueCreate(.cfRange, &range) else { return }
        AXUIElementSetAttributeValue(element, kAXSelectedTextRangeAttribute as CFString, value)
    }

    /// Where the text stands, from the top left of the main screen; the field where that is not told.
    func frame(of range: NSRange) -> CGRect? {
        var frame = CGRect.zero
        if let out = told(kAXBoundsForRangeParameterizedAttribute, of: range).value, CFGetTypeID(out) == AXValueGetTypeID(), AXValueGetValue(out as! AXValue, .cgRect, &frame),
           frame.height > 0 { return frame }
        return place
    }

    /// Where the field itself stands.
    var place: CGRect? {
        var (origin, size) = (CGPoint.zero, CGSize.zero)
        guard let at = Self.value(element, kAXPositionAttribute), CFGetTypeID(at) == AXValueGetTypeID(),
              let of = Self.value(element, kAXSizeAttribute), CFGetTypeID(of) == AXValueGetTypeID(),
              AXValueGetValue(at as! AXValue, .cgPoint, &origin), AXValueGetValue(of as! AXValue, .cgSize, &size)
        else { return nil }
        return CGRect(origin: origin, size: size)
    }

    private func told(_ name: String, of range: NSRange) -> (value: CFTypeRef?, error: AXError) {
        var range = CFRange(location: range.location, length: range.length)
        var out: CFTypeRef?
        guard let asked = AXValueCreate(.cfRange, &range) else { return (nil, .illegalArgument) }
        let error = AXUIElementCopyParameterizedAttributeValue(element, name as CFString, asked, &out)
        return (error == .success ? out : nil, error)
    }

    private nonisolated static func value(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
        var out: CFTypeRef?
        return AXUIElementCopyAttributeValue(element, name as CFString, &out) == .success ? out : nil
    }

    private nonisolated static func element(_ value: CFTypeRef?) -> AXUIElement? {
        guard let value, CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
        return (value as! AXUIElement)
    }
}
