// When an app is done with what was asked of it: it tells of each change in its windows, and is quiet once none has come for
// a while. One that tells of none is given that while.
import ApplicationServices
import Foundation

@available(macOS 13, *)
@MainActor
final class Quiet {
    private static let still = Duration.milliseconds(200)
    private static let most = Duration.seconds(2)

    private nonisolated static let changes = [
        kAXFocusedUIElementChangedNotification, kAXFocusedWindowChangedNotification, kAXWindowCreatedNotification,
        kAXSheetCreatedNotification, kAXCreatedNotification, kAXUIElementDestroyedNotification, kAXValueChangedNotification,
        kAXTitleChangedNotification, kAXLayoutChangedNotification, kAXMenuOpenedNotification, kAXMenuClosedNotification,
        kAXRowCountChangedNotification, kAXSelectedRowsChangedNotification, "AXLoadComplete",
    ]

    /// The system's own name for one who listens, which any thread may use.
    private struct Ear: @unchecked Sendable { let raw: AXObserver }

    private let ear: Ear?
    private var heard = ContinuousClock.now

    /// Listens to the app until `stop`.
    init(to app: pid_t) async {
        var made: AXObserver?
        let hears: AXObserverCallback = { _, _, _, to in
            guard let to else { return }
            let quiet = Unmanaged<Quiet>.fromOpaque(to).takeUnretainedValue()
            // It is told where it was put to listen: on the main thread.
            MainActor.assumeIsolated { quiet.heard = .now }
        }
        ear = AXObserverCreate(app, hears, &made) == .success ? made.map(Ear.init) : nil
        guard let ear else { return }
        CFRunLoopAddSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(ear.raw), .commonModes)
        let to = UInt(bitPattern: Unmanaged.passUnretained(self).toOpaque())
        await off {
            let whole = Node(app: app)
            for change in Self.changes {
                _ = whole.there {
                    AXObserverAddNotification(ear.raw, whole.raw, change as CFString, UnsafeMutableRawPointer(bitPattern: to))
                }
            }
        }
    }

    /// Until nothing has changed for a while, and no longer than anybody waits.
    func settled() async {
        heard = .now
        _ = await Paste.until(within: Self.most) { heard.duration(to: .now) >= Self.still }
    }

    /// Nothing is told of it after this, so it may go.
    func stop() {
        if let ear { CFRunLoopRemoveSource(CFRunLoopGetMain(), AXObserverGetRunLoopSource(ear.raw), .commonModes) }
    }
}
