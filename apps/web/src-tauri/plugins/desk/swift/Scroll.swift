// A pane of the app scrolled as a person does it, by a screen of it or to an end; or until a control stands in sight. By its
// scroll bar where it has one, else by the wheel.
import ApplicationServices
import Foundation

/// The question `scroll`.
struct ScrollAsk: Decodable, Sendable {
    let to: String
    var ref, epoch: String?
}

/// Where a pane stands now, in screens of it: how many are above, and how many it holds.
struct Stand: Encodable, Equatable, Sendable {
    let moved: Bool
    let at, of: Double

    init(moved: Bool, above: Double, whole: Double, shown: Double) {
        let screen = max(1, shown)
        self.moved = moved
        at = Self.round(max(0, above) / screen)
        of = Self.round(max(whole, shown) / screen)
    }

    private static func round(_ value: Double) -> Double { (value * 10).rounded() / 10 }
}

@available(macOS 13, *)
struct Pane: Sendable {
    private let node: Node
    private let frame: CGRect
    private let bar: Node?

    /// A step leaves a little of the last screen, to go on from.
    private static let step = 0.85
    private static let panes: Set = [kAXScrollAreaRole, "AXWebArea"]

    /// The pane round `node`, else the largest of the window.
    init?(round node: Node?, in root: Node) {
        guard let pane = node.flatMap(Self.holding) ?? Self.largest(in: root), let frame = pane.frame else { return nil }
        self.node = pane
        bar = pane.node(kAXVerticalScrollBarAttribute)
        // A page may tell how tall it is, and not how much of it is seen.
        self.frame = root.frame.map { $0.intersection(frame) }.flatMap { $0.isNull ? nil : $0 } ?? frame
    }

    private static func holding(_ node: Node) -> Node? {
        let round = node.upwards().filter { $0.string(kAXRoleAttribute).map(panes.contains) == true }
        return round.first { $0.node(kAXVerticalScrollBarAttribute) != nil } ?? round.first
    }

    private static func largest(in root: Node) -> Node? {
        var limit = Limit(.milliseconds(500), 600)
        var (line, best, size) = ([root], Node?.none, CGFloat(0))
        while !line.isEmpty, !limit.over {
            var next: [Node] = []
            for node in line where limit.spend() {
                let told = node.many([kAXRoleAttribute, kAXPositionAttribute, kAXSizeAttribute])
                if let role = told[kAXRoleAttribute] as? String, panes.contains(role),
                   let frame = Node.frame(told[kAXPositionAttribute], told[kAXSizeAttribute]), frame.width * frame.height > size {
                    (best, size) = (node, frame.width * frame.height)
                }
                next += node.nodes(kAXChildrenAttribute, most: 50)
            }
            line = next
        }
        return best
    }

    /// What it holds, and how much of that is above what is shown.
    private struct Held: Equatable, Sendable {
        var above, whole: Double
        /// Where a few of the things in it stand: they move, whatever else is told.
        var things: [CGRect]
    }

    private func held() -> Held {
        let inside = node.nodes(kAXContentsAttribute, most: 1).first ?? node.nodes(kAXChildrenAttribute, most: 1).first
        let content = node.string(kAXRoleAttribute) == "AXWebArea" ? node.frame : inside?.frame
        let whole = max(content?.height ?? 0, frame.height)
        var things: [CGRect] = []
        var next = inside
        while let one = next, things.count < 6 {
            if let frame = one.frame { things.append(frame) }
            next = one.nodes(kAXChildrenAttribute, most: 1).first
        }
        let above = content.map { Double(frame.minY - $0.minY) } ?? 0
        // The bar knows best: some panes tell of what is shown alone.
        let part = (bar?.value(kAXValueAttribute) as? NSNumber)?.doubleValue
        return Held(above: part.map { $0 * (whole - frame.height) } ?? above, whole: whole, things: things)
    }

    /// `up` and `down` a screen, `top` and `bottom` to an end.
    func scroll(_ to: String, by hand: Hand) async throws(Words) -> Stand {
        guard ["up", "down", "top", "bottom"].contains(to) else { 
            throw Words("a scroll goes up, down, top, bottom or view, not \(to.first(20))")
        }
        let was = await off { held() }
        let room = was.whole - frame.height
        let end: Double = switch to {
        case "top": 0
        case "bottom": max(0, room)
        default: was.above + frame.height * Self.step * (to == "up" ? -1 : 1)
        }
        let heard = await off { () -> Bool in
            guard let bar, room > 1 else { return false }
            return bar.set(kAXValueAttribute, min(1, max(0, end / room)) as CFNumber)
        }
        // A page moves a moment after its bar is told to.
        let moved = heard ? await Paste.until(within: .milliseconds(300)) { await off { held() != was } } : false
        if !moved, !(bar != nil && room > 1 && abs(min(room, max(0, end)) - was.above) < 1) {
            try await hand.front()
            let ends: [String: Double] = ["top": -1_000_000, "bottom": 1_000_000]
            let far = ends[to] ?? (end - was.above)
            await Pointer.wheel(at: CGPoint(x: frame.midX, y: frame.midY), by: far)
        }
        return await stand(since: was)
    }

    /// The control brought into sight, by the app itself.
    func show(_ node: Node, by hand: Hand) async throws(Words) -> Stand {
        let was = await off { held() }
        if await !hand.does("AXScrollToVisible", node) {
            guard let at = await off({ node.frame }) else { throw Words("it is nowhere on the screen") }
            if !frame.contains(CGPoint(x: at.midX, y: at.midY)) {
                try await hand.front()
                await Pointer.wheel(at: CGPoint(x: frame.midX, y: frame.midY), by: at.midY - frame.midY)
            }
        }
        return await stand(since: was)
    }

    /// Once it has come to rest: a pane may glide.
    private func stand(since was: Held) async -> Stand {
        var last: Held?
        _ = await Paste.until {
            let now = await off { held() }
            defer { last = now }
            try? await Task.sleep(for: .milliseconds(60))
            return now == last
        }
        let now = last ?? was
        return Stand(moved: now != was, above: now.above, whole: now.whole, shown: frame.height)
    }
}
