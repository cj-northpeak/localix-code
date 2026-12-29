// A number set in a slider or a stepper: told to it, else step by step. Not every one stands where it is told to; it is left as
// near as it goes, and what it stands at is said.
import ApplicationServices
import Foundation

@available(macOS 13, *)
extension Hand {
    /// A control may show what it was told a moment later.
    private static let hears = Duration.milliseconds(500)

    func number(_ text: String, in node: Node) async throws(Words) -> String? {
        guard let want = Double(text.tidy) else { throw Words("it takes a number") }
        let read: @Sendable () async -> Double? = { await off { (node.value(kAXValueAttribute) as? NSNumber)?.doubleValue } }
        guard let was = await read() else { throw Words("it does not say what it stands at") }
        if Self.near(was, want) { return nil }
        /// What it comes to once `told` is done to it; none, where nothing changed.
        let after = { @MainActor (from: Double, told: @escaping @Sendable () -> Bool) async -> Double? in
            guard await off(told) else { return nil }
            var last = from
            _ = await Paste.until(within: Self.hears) {
                let now = await read() ?? from
                defer { last = now }
                // It may glide there: it has come to rest once two looks are alike.
                return Self.near(now, want) || (now != from && now == last)
            }
            return last == from ? nil : last
        }
        var now = await after(was) { node.set(kAXValueAttribute, want as CFNumber) } ?? was
        if now == was {
            now = await Self.nearest(to: want, from: was) { from, up in
                await after(from) { node.perform(up ? kAXIncrementAction : kAXDecrementAction) }
            }
        }
        if Self.near(now, want) { return nil }
        let stands = String(format: "%g", now)
        guard now != was else { throw Words("it does not take \(text.tidy.first(40)), and stands at \(stands) as before") }
        return "It stands at \(stands) now: that is as near to \(text.tidy.first(40)) as it goes."
    }

    static func near(_ one: Double, _ want: Double) -> Bool { abs(one - want) < 1e-6 * max(1, abs(want)) }

    /// Where steps lead that each bring it nearer; one that led further away is taken back. `step`: what it stands at after one
    /// from there, up or down; none, it did not move.
    @MainActor
    static func nearest(to want: Double, from start: Double, step: @MainActor (Double, Bool) async -> Double?) async -> Double {
        var (now, limit) = (start, Limit(.seconds(4), 200))
        while !near(now, want), limit.spend() {
            let up = now < want
            guard let next = await step(now, up) else { break }
            if abs(next - want) >= abs(now - want) { return await step(next, !up) ?? next }
            now = next
        }
        return now
    }
}
