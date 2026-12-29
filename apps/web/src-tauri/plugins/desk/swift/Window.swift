// The windows on the screen as the system lists them, the one in front first: whose each is, on which layer, and where.
import CoreGraphics
import Foundation

struct Window: Equatable, Sendable {
    let id: CGWindowID
    let owner: pid_t
    /// The windows of apps are on 0; what floats over them all is above.
    let layer: Int
    let frame: CGRect
    /// Nothing of it is seen.
    var isClear = false

    static func shown() -> [Window] {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID)
        return (all as? [[CFString: Any]] ?? []).compactMap(Window.init)
    }

    /// One window, as two tell where it stands.
    static func near(_ one: CGRect, _ other: CGRect) -> Bool {
        abs(one.midX - other.midX) < 4 && abs(one.midY - other.midY) < 4
    }

    /// Two of one app may have one middle.
    static func same(_ one: CGRect, _ other: CGRect) -> Bool { near(one, other) && abs(one.width - other.width) < 8 }

    /// Where that one stands now, the desktop's too; none, where it is not on the screen.
    static func frame(of id: CGWindowID) -> CGRect? {
        let told = CGWindowListCopyWindowInfo(.optionIncludingWindow, id) as? [[CFString: Any]]
        return told?.first { $0[kCGWindowIsOnscreen] as? Bool == true }.flatMap(Window.init)?.frame
    }

    /// The app has a menu open.
    static func hasMenu(of app: pid_t) -> Bool {
        shown().contains { $0.owner == app && $0.layer == Int(CGWindowLevelForKey(.popUpMenuWindow)) }
    }
}

private extension Window {
    init?(_ info: [CFString: Any]) {
        guard let id = info[kCGWindowNumber] as? CGWindowID, let owner = info[kCGWindowOwnerPID] as? pid_t,
              let bounds = info[kCGWindowBounds] as? NSDictionary, let frame = CGRect(dictionaryRepresentation: bounds) else { return nil }
        let isClear = (info[kCGWindowAlpha] as? Double ?? 1) <= 0
        self.init(id: id, owner: owner, layer: info[kCGWindowLayer] as? Int ?? 0, frame: frame, isClear: isClear)
    }
}
