// A date or a time set in a control: told to it, else typed into its parts, as a page's field for one has them, in whatever order
// the person's language puts them.
import ApplicationServices
import Foundation

@available(macOS 13, *)
extension Hand {
    func date(_ text: String, in node: Node, inPage: Bool) async throws(Words) -> String? {
        guard let want = Self.date(text.tidy) else { throw Words("it takes a date as 2026-12-31 or 2026-12-31T18:30, and a time as 18:30") }
        let took = await off { () -> Bool in
            guard node.set(kAXValueAttribute, want as CFDate), let now = node.value(kAXValueAttribute) as? Date else { return false }
            return abs(now.timeIntervalSince(want)) < 60
        }
        if took { return nil }
        let parts = await off { Self.parts(of: node) }
        guard let kind = Parts(widths: parts.map { $0.frame?.width ?? 0 }) else { throw Words("it does not take that date") }
        try await front()
        let orders = await off { Self.isDayFirst(parts) }.map { [$0] } ?? [Parts.isDayFirst, !Parts.isDayFirst]
        for isDayFirst in orders {
            let typed = kind.typed(want, isDayFirst: isDayFirst)
            for (part, letters) in zip(parts, typed) {
                guard await off({ part.set(kAXFocusedAttribute, kCFBooleanTrue) }) else { throw Words("the caret does not go into its parts") }
                try? await Task.sleep(for: .milliseconds(20))
                for letter in letters { Chord(String(letter))?.press(in: app) }
                // The keys come after the word to go to the next part, unless they are waited for: it would hear the last of them.
                try? await Task.sleep(for: .milliseconds(40))
                guard let number = Double(letters) else { continue }
                _ = await Paste.until(within: .milliseconds(400)) { await off { Self.number(in: part) == number } }
            }
            let stands: @Sendable () -> Bool = {
                if let now = node.value(kAXValueAttribute) as? Date { return kind.shown(now) == kind.shown(want) }
                // One browser tells of the parts alone.
                return zip(parts, typed).allSatisfy { part, letters in Double(letters).map { $0 == Self.number(in: part) } ?? true }
            }
            if await Paste.until(within: Self.soon, { await off(stands) }) { return nil }
            // A time has no other order.
            if !kind.hasDay { break }
        }
        let now = await off { node.value(kAXValueAttribute) as? Date }
        throw Words("it was typed, and the field shows \(now.map(kind.shown) ?? "nothing") instead")
    }

    private static func number(in part: Node) -> Double? { (part.value(kAXValueAttribute) as? NSNumber)?.doubleValue }

    /// By how high its parts go, where they say so: a month to 12, a day to 31.
    private static func isDayFirst(_ parts: [Node]) -> Bool? {
        let most = parts.prefix(3).map { ($0.value(kAXMaxValueAttribute) as? NSNumber)?.doubleValue ?? 0 }
        guard let month = most.firstIndex(of: 12), let day = most.firstIndex(of: 31) else { return nil }
        return day < month
    }

    /// The day, the month and the rest, from the left.
    static func parts(of field: Node) -> [Node] {
        var (line, limit) = ([field], Limit(.milliseconds(500), 100))
        while !line.isEmpty, limit.spend() {
            let kids = line.flatMap { $0.nodes(kAXChildrenAttribute, most: 20) }
            let parts = kids.filter { $0.string(kAXRoleAttribute) == kAXIncrementorRole }
            if !parts.isEmpty { return parts }
            line = kids
        }
        return []
    }

    static func date(_ text: String) -> Date? {
        let reads = Facts.clock
        for shape in ["yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd'T'HH:mm", "yyyy-MM-dd HH:mm", "yyyy-MM-dd", "HH:mm"] {
            reads.dateFormat = shape
            // A time by itself is one of the first day there is, as a page counts.
            if shape == "HH:mm" { reads.defaultDate = Date(timeIntervalSince1970: -Double(TimeZone.current.secondsFromGMT(for: .init(timeIntervalSince1970: 0)))) }
            if let date = reads.date(from: text) { return date }
        }
        return ISO8601DateFormatter().date(from: text)
    }
}

/// What the parts of a field for a date are, told by how many there are and how wide: a year is as wide as two of the others.
@available(macOS 13, *)
struct Parts: Equatable {
    /// Where the year stands among the three of a day; none, there is a time alone.
    let year: Int?
    /// How many tell the time after them.
    let time: Int

    var hasDay: Bool { year != nil }

    init?(widths: [CGFloat]) {
        guard widths.count > 1 else { return nil }
        let day = widths.prefix(3)
        let wide = day.count == 3 ? day.indices.first { at in day.indices.allSatisfy { $0 == at || day[at] > day[$0] * 1.5 } } : nil
        (year, time) = (wide, widths.count - (wide == nil ? 0 : 3))
        guard time == 0 || time > 1 else { return nil }
    }

    /// In the person's language the day comes before the month.
    static var isDayFirst: Bool {
        let shape = DateFormatter.dateFormat(fromTemplate: "yMd", options: 0, locale: .current) ?? "dMy"
        return (shape.firstIndex(of: "d") ?? shape.startIndex) < (shape.firstIndex(of: "M") ?? shape.endIndex)
    }

    /// What is typed into each.
    func typed(_ date: Date, isDayFirst: Bool) -> [String] {
        let all = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        let two = { (part: Int?) in String(format: "%02d", part ?? 0) }
        var out: [String] = []
        if let year {
            out = isDayFirst ? [two(all.day), two(all.month)] : [two(all.month), two(all.day)]
            out.insert(String(format: "%04d", all.year ?? 0), at: year)
        }
        guard time > 0 else { return out }
        // Past the seconds, or with no room for them, the last says which half of the day it is.
        let (hour, isHalved) = (all.hour ?? 0, time > 2)
        out += [two(isHalved ? (hour + 11) % 12 + 1 : hour), two(all.minute)]
        if time > 3 { out.append(two(all.second)) }
        if isHalved { out.append(hour < 12 ? "a" : "p") }
        return out
    }

    /// As much of a date as there are parts for.
    func shown(_ date: Date) -> String {
        let clock = Facts.clock
        // A page tells a day as its midnight by the clock of today, an hour off in the other half of the year.
        let date = time == 0 ? date.addingTimeInterval(7200) : date
        clock.dateFormat = [year == nil ? nil : "yyyy-MM-dd", time == 0 ? nil : "HH:mm"].compactMap { $0 }.joined(separator: "'T'")
        return clock.string(from: date)
    }
}
