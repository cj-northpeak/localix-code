// The leaves the system gives: to read and put a text in other apps, and to see their windows.
import AppKit
import ApplicationServices

enum Access {
    static var reads: Bool { AXIsProcessTrusted() }

    /// A picture of one window can be taken since macOS 14.
    static var sees: Bool {
        guard #available(macOS 14, *) else { return false }
        return CGPreflightScreenCaptureAccess()
    }

    /// The system asks, and shows its page itself where the person has said no before.
    static func askToRead() {
        _ = AXIsProcessTrustedWithOptions(["AXTrustedCheckOptionPrompt": true] as CFDictionary)
    }

    /// The system asks once; after that it says no more than no, and its page is shown instead.
    @MainActor static func askToSee() {
        guard #available(macOS 14, *) else { return }
        let asked = UserDefaults.standard.bool(forKey: "askedToSeeWindows")
        UserDefaults.standard.set(true, forKey: "askedToSeeWindows")
        guard !CGRequestScreenCaptureAccess(), asked else { return }
        show("Privacy_ScreenCapture")
    }

    /// The system's own page of one leave.
    @MainActor static func show(_ page: String) {
        let page = "x-apple.systempreferences:com.apple.preference.security?\(page)"
        if let page = URL(string: page) { NSWorkspace.shared.open(page) }
    }
}
