// The way between this library and the app (`src/mac.rs`). The app may call on any thread; the work, and what is told of
// it, is on the main one, in the order it was called. The app starts on macOS 11 and the work needs 13: before it there
// is none, and nothing of 13 is asked for as the app starts.
import Foundation

/// The address the app has given with a question: it is handed back once, with the answer.
private struct Told: @unchecked Sendable {
    let to: UnsafeMutableRawPointer
}

/// A `Front` for each strategy the app holds, which only macOS 13 can name: made as it is first asked, gone with it.
@MainActor private var fronts: [UInt64: AnyObject] = [:]

@available(macOS 13, *)
@MainActor private func front(_ desk: UInt64) -> Front {
    if let front = fronts[desk] as? Front { return front }
    let front = Front()
    fronts[desk] = front
    return front
}

private func onMain(_ work: @escaping @MainActor @Sendable () -> Void) {
    DispatchQueue.main.async { MainActor.assumeIsolated(work) }
}

/// Whether this macOS has all that the work needs.
@_cdecl("localix_desk_there")
public func there() -> Bool {
    if #available(macOS 13, *) { true } else { false }
}

@_cdecl("localix_desk_reads")
public func reads() -> Bool { Access.reads }

@_cdecl("localix_desk_sees")
public func sees() -> Bool { Access.sees }

/// Has the system ask the person for the one leave or the other.
@_cdecl("localix_desk_allow")
public func allow(_ sees: Bool) {
    onMain { if sees { Access.askToSee() } else { Access.askToRead() } }
}

/// Shows the person where the microphone is allowed.
@_cdecl("localix_desk_allow_hearing")
public func allowHearing() {
    onMain { Access.show("Privacy_Microphone") }
}

@_cdecl("localix_desk_forget")
public func forget(_ desk: UInt64) {
    guard #available(macOS 13, *) else { return }
    // One that was never asked has nothing.
    onMain { (fronts[desk] as? Front)?.forget() }
}

/// The app holds that strategy no more.
@_cdecl("localix_desk_drop")
public func drop(_ desk: UInt64) {
    forget(desk)
    onMain { fronts[desk] = nil }
}

@_cdecl("localix_desk_read")
public func read(
    _ desk: UInt64, _ to: UnsafeMutableRawPointer,
    _ tell: @escaping @Sendable @convention(c) (
        UnsafeMutableRawPointer, Int32, UnsafePointer<UInt8>?, Int, UnsafePointer<UInt8>?, Int, UnsafePointer<Double>?
    ) -> Void
) {
    let told = Told(to: to)
    guard #available(macOS 13, *) else { return tell(to, 5, nil, 0, nil, 0, nil) }
    onMain {
        front(desk).read { came in
            switch came {
            case let .failure(why): tell(told.to, why.number, nil, 0, nil, 0, nil)
            case let .success((text, frame, app)):
                let frame = frame.map { [$0.minX, $0.minY, $0.width, $0.height].map(Double.init) }
                Array(text.utf8).withUnsafeBufferPointer { text in
                    Array(app.utf8).withUnsafeBufferPointer { app in
                        guard let frame else { return tell(told.to, 0, text.baseAddress, text.count, app.baseAddress, app.count, nil) }
                        frame.withUnsafeBufferPointer {
                            tell(told.to, 0, text.baseAddress, text.count, app.baseAddress, app.count, $0.baseAddress)
                        }
                    }
                }
            }
        }
    }
}

/// One question about the app in front, by its name; `args` is JSON. Both are copied before this returns. `tell` has whether
/// it failed, and the answer in JSON or why there is none.
@_cdecl("localix_desk_ask")
public func ask(
    _ desk: UInt64, _ name: UnsafePointer<UInt8>, _ nameSize: Int, _ args: UnsafePointer<UInt8>, _ argsSize: Int,
    _ to: UnsafeMutableRawPointer,
    _ tell: @escaping @Sendable @convention(c) (UnsafeMutableRawPointer, Bool, UnsafePointer<UInt8>?, Int) -> Void
) {
    let (told, what) = (Told(to: to), String(decoding: UnsafeBufferPointer(start: name, count: nameSize), as: UTF8.self))
    let args = Data(bytes: args, count: argsSize)
    guard #available(macOS 13, *) else { return tell(to, true, nil, 0) }
    onMain {
        front(desk).ask(what, args) { came in
            let (failed, bytes) = switch came {
            case let .success(answer): (false, [UInt8](answer))
            case let .failure(why): (true, Array(why.said.utf8))
            }
            bytes.withUnsafeBufferPointer { tell(told.to, failed, $0.baseAddress, $0.count) }
        }
    }
}

@_cdecl("localix_desk_shot")
public func shot(
    _ desk: UInt64, _ to: UnsafeMutableRawPointer,
    _ tell: @escaping @Sendable @convention(c) (UnsafeMutableRawPointer, UnsafePointer<UInt8>?, Int) -> Void
) {
    let told = Told(to: to)
    guard #available(macOS 13, *) else { return tell(to, nil, 0) }
    onMain {
        front(desk).shot { picture in
            guard let picture else { return tell(told.to, nil, 0) }
            [UInt8](picture).withUnsafeBufferPointer { tell(told.to, $0.baseAddress, $0.count) }
        }
    }
}

/// `from` is copied before this returns; `how` is a `Placing`.
@_cdecl("localix_desk_put")
public func put(
    _ desk: UInt64, _ from: UnsafePointer<UInt8>, _ size: Int, _ how: Int32,
    _ to: UnsafeMutableRawPointer,
    _ tell: @escaping @Sendable @convention(c) (UnsafeMutableRawPointer, Int32) -> Void
) {
    let (told, text) = (Told(to: to), String(decoding: UnsafeBufferPointer(start: from, count: size), as: UTF8.self))
    guard #available(macOS 13, *) else { return tell(to, Untaken.untaken.rawValue) }
    onMain { front(desk).put(text, Placing(rawValue: how) ?? .instead) { tell(told.to, $0?.rawValue ?? 0) } }
}

@available(macOS 13, *)
private extension Field.Refusal {
    /// As the app knows it (`src/mac.rs`).
    var number: Int32 {
        switch self {
        case .secret: 1
        case .closed: 2
        case .long: 3
        case .silent: 4
        case .none, .empty, .asleep: 5
        }
    }
}
