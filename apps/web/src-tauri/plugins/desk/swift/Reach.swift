// A control within reach of the pointer: in sight, standing still, and with nothing over it.
import ApplicationServices

@available(macOS 13, *)
extension Hand {
    /// A point of the control that a press there reaches. `shown`: it is in sight already, and is left where it is.
    func point(of node: Node, shown: Bool = false) async throws(Words) -> CGPoint {
        try await front()
        if !shown, await !does("AXScrollToVisible", node), let pane = await off({ Pane(hiding: node) }) {
            _ = try await pane.show(node, by: self)
        }
        guard let frame = await still(node), frame.width > 0, frame.height > 0 else {
            throw Words("it is nowhere on the screen: scroll to it first")
        }
        let app = app
        let found = await off { Self.reached(node, frame, of: app) }
        switch found {
        case let .success(point): return point
        case let .failure(why): throw why
        }
    }

    /// Its frame, once two looks at it are alike: what slides in is pressed where it comes to rest.
    private func still(_ node: Node) async -> CGRect? {
        var last: CGRect?
        _ = await Paste.until(within: .milliseconds(500)) {
            let now = await off { node.frame }
            defer { last = now }
            return now != nil && now == last
        }
        return last
    }

    /// Its middle, else nearer to either end.
    private static func reached(_ node: Node, _ frame: CGRect, of app: pid_t) -> Result<CGPoint, Words> {
        var first: Words?
        for (across, down) in [(0.5, 0.5), (0.2, 0.5), (0.8, 0.5), (0.5, 0.2), (0.5, 0.8)] {
            let point = CGPoint(x: frame.minX + frame.width * across, y: frame.minY + frame.height * down)
            guard let over = over(node, at: point, of: app) else { return .success(point) }
            first = first ?? over
        }
        return .failure(first ?? Words("it is nowhere on the screen: scroll to it first"))
    }

    /// What lies over the control there; none, where a press reaches it.
    private static func over(_ node: Node, at point: CGPoint, of app: pid_t) -> Words? {
        let top: Node?
        do throws(Words) { top = try self.top(at: point, of: app) } catch { return error }
        // An app may tell of a part of the control, or of no more than what holds it.
        guard let top, !node.holds(top), !top.holds(node) else { return nil }
        let name = Facts(top)?.name ?? ""
        return Words(name.isEmpty ? "covered: something else lies over it" : "covered: \"\(name.first(60))\" lies over it")
    }

    /// What of the app a press there reaches, whatever it is; none, where the system does not say. It throws where that is
    /// another app's.
    private static func top(at point: CGPoint, of app: pid_t) throws(Words) -> Node? {
        let covered = Words("covered: a window of another app lies over it")
        // A window of ours, the card before all, is known by the list of windows: it is not asked here (`Node.there`).
        if app != getpid(), owner(at: point, among: Window.shown()) == getpid() { throw covered }
        var found: AXUIElement?
        let error = Node(app: app).there {
            AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(point.x), Float(point.y), &found)
        }
        guard error == .success, let found else {
            if error == .noValue { throw Words("it is nowhere on the screen: scroll to it first") }
            return nil
        }
        var owner: pid_t = 0
        guard AXUIElementGetPid(found, &owner) == .success, owner == app else { throw covered }
        return Node(found)
    }

    /// The pointer goes to a place where no control stands. The app is in front by now.
    func press(_ op: String, at point: CGPoint) async throws(Words) {
        let app = app
        try await off { () -> Result<Void, Words> in
            do throws(Words) { return .success(_ = try Self.top(at: point, of: app)) } catch { return .failure(error) }
        }.get()
        switch op {
        case "click": await Pointer.click(at: point)
        case "double": await Pointer.click(at: point, times: 2)
        case "context": await Pointer.click(at: point, .right)
        default: throw Words("no control stands there to \(op.first(20))")
        }
    }

    /// Whose the window in front there is.
    static func owner(at point: CGPoint, among windows: [Window]) -> pid_t? {
        windows.first { $0.frame.contains(point) && !$0.isClear }?.owner
    }
}
