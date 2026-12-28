// Every question about the app in front, by its name: `look` first, and then what is asked of the window it took. They are
// answered one after another, so that what is read after an act is what the act came to.
import AppKit

@available(macOS 13, *)
extension Front {
    /// `told` once, with the answer in JSON or why there is none.
    func ask(_ what: String, _ args: Data, _ told: @escaping @MainActor (Result<Data, Words>) -> Void) {
        if what == "look" { return look(told) }
        if what == "again" {
            do throws(Words) { again(any: try Self.read(AgainAsk.self, args).any, told) } catch { told(.failure(error)) }
            return
        }
        // Of the window that is seen now, though its turn may come once another is.
        let (before, seen) = (asking, seen)
        asking = Task {
            await before?.value
            do throws(Words) {
                guard let seen else { throw .closed }
                try await stands(seen)
                let answer = try await answer(what, args, seen)
                guard self.seen?.turn == seen.turn else { throw .closed }
                told(.success(answer))
            } catch {
                told(.failure(error))
            }
        }
    }

    private func stands(_ seen: Seen) async throws(Words) {
        guard self.seen?.turn == seen.turn else { throw .closed }
        try await seen.stands()
    }

    private struct None: Codable {}
    /// `quiet`: the person is elsewhere, and is not to notice.
    private struct Manner: Decodable { var quiet: Bool? }
    private struct AgainAsk: Decodable { let any: Bool }
    private struct AroundAsk: Decodable { var most: Int? }

    private func answer(_ what: String, _ args: Data, _ seen: Seen) async throws(Words) -> Data {
        let (id, root, focus, mute) = (seen.id, seen.root, seen.focus, Field.terminal(seen.app))
        let quiet = try Self.read(Manner.self, args).quiet == true
        switch what {
        case "front":
            await off { _ = root.perform(kAXRaiseAction) }
            try await hand(seen, quiet: false).front()
            return try Self.written(None())
        case "icon": return try Self.written(try Self.icon(of: seen.app))
        case "around":
            let most = min(200_000, max(0, try Self.read(AroundAsk.self, args).most ?? 12000))
            return try Self.written(await off { Around(focus, in: root, mute: mute, most: most) })
        case "outline":
            let ask = try Self.read(Outline.Ask.self, args)
            let (refs, name) = (refs, seen.app.bundleIdentifier ?? "")
            let (came, after) = await off { () -> (Result<Outline, Words>, Refs) in
                var refs = refs
                do throws(Words) {
                    return (.success(try Outline(of: root, (Node(app: id), name), ask, mute: mute, &refs)), refs)
                } catch { return (.failure(error), refs) }
            }
            if self.seen?.turn == seen.turn { self.refs = after }
            return try Self.written(try came.get())
        case "act":
            let ask = try Self.read(ActAsk.self, args)
            try await settled(seen, quiet) { hand throws(Words) in try await self.act(ask, hand, oneLine: mute) }
            return try Self.written(None())
        case "keys":
            let ask = try Self.read(KeysAsk.self, args)
            return try Self.written(Pressed(pressed: try await press(ask, seen, quiet)))
        case "scroll":
            let ask = try Self.read(ScrollAsk.self, args)
            let node = try ask.ref.map { ref throws(Words) in try refs.node(ref, ask.epoch) }
            guard let pane = await off({ Pane(round: node ?? focus, in: root) }) else { throw Words("nothing scrolls here") }
            guard ask.to == "view" else { return try Self.written(try await pane.scroll(ask.to, by: hand(seen, quiet: quiet))) }
            guard let node else { throw Words("to bring a control into view, its ref is needed") }
            return try Self.written(try await pane.show(node, by: hand(seen, quiet: quiet)))
        case "commands":
            let came = await off { () -> Result<Commands, Words> in
                do throws(Words) { return .success(try Commands(of: Node(app: id))) } catch { return .failure(error) }
            }
            return try Self.written(try came.get())
        case "press-command":
            let path = try Self.read(CommandAsk.self, args).path
            try await settled(seen, quiet) { hand throws(Words) in
                // An app hears of its own menu wherever it is.
                if !quiet { try await hand.front() }
                let why = await off { () -> Words? in
                    do throws(Words) { try Commands.press(path, in: Node(app: id)) } catch { return error }
                    return nil
                }
                if let why { throw why }
            }
            return try Self.written(None())
        default: throw Words("there is no such question: \(what.first(40))")
        }
    }

    /// Does what changes the app, and waits until it is done with that.
    private func settled(_ seen: Seen, _ quiet: Bool, _ work: @MainActor (Hand) async throws(Words) -> Void) async throws(Words) {
        let ear = await Quiet(to: seen.id)
        defer { ear.stop() }
        try await work(hand(seen, quiet: quiet))
        await ear.settled()
    }

    private func act(_ ask: ActAsk, _ hand: Hand, oneLine: Bool) async throws(Words) {
        guard let ref = ask.ref else {
            guard ask.op == "insert" else { throw Words("to \(ask.op.first(20)) a control, its ref is needed") }
            return try await hand.insert(ask.value ?? "", oneLine: oneLine)
        }
        let node = try refs.node(ref, ask.epoch)
        let to = ask.op == "drag" ? try refs.node(ask.value ?? "", ask.epoch) : nil
        if await off({ node.gone }) { throw Words("stale: the control is gone") }
        try await hand.act(ask.op, on: node, to: to, ask.value ?? "")
    }

    private func press(_ ask: KeysAsk, _ seen: Seen, _ quiet: Bool) async throws(Words) -> Int {
        let (chords, id) = (try ask.chords(), seen.id)
        try await hand(seen, quiet: quiet).front()
        let isSecret = await off { (try? Field.focus(in: id)).flatMap { Facts($0) }?.isSecret == true }
        if isSecret, chords.contains(where: \.types) { throw Words("it holds a secret: the person types that themself") }
        let (wait, end) = (Duration.milliseconds(min(2000, max(0, ask.delay ?? 60))), ContinuousClock.now + KeysAsk.time)
        var pressed = 0
        // The person may leave while they are pressed, and no more of them is then.
        for chord in chords where .now < end && self.seen?.turn == seen.turn {
            chord.press(in: id)
            pressed += 1
            if pressed < chords.count { try? await Task.sleep(for: wait) }
        }
        return pressed
    }

    private func hand(_ seen: Seen, quiet: Bool) -> Hand {
        let behind: @MainActor @Sendable () async -> Bool = { if quiet { await !seen.isInFront() } else { false } }
        return Hand(app: seen.id, clipboard: clipboard, behind: behind) { [weak self] () async throws(Words) in
            guard let self, self.seen?.turn == seen.turn else { throw .closed }
            if await behind() {
                throw Words("the person is in another window, and this can only be done with \(seen.app.localizedName ?? "the app") in front: do what can be done without it, then stop and say what is left")
            }
            do throws(Untaken) { try await self.toFront(seen.app, field: false) } catch {
                throw Words(error == .away ? "the app did not come to the front" : "the window over the app still has the keys")
            }
        }
    }

    private static func read<T: Decodable>(_ type: T.Type, _ args: Data) throws(Words) -> T {
        do { return try JSONDecoder().decode(type, from: args) } catch { throw Words("the question is not as it is asked: \(why(error))") }
    }

    /// What is wrong with a question, without what was in it.
    private static func why(_ error: Error) -> String {
        switch error {
        case let DecodingError.keyNotFound(key, _): "it has no `\(key.stringValue)`"
        case let DecodingError.typeMismatch(_, at), let DecodingError.valueNotFound(_, at):
            "`\(at.codingPath.map(\.stringValue).joined(separator: "."))` is of another kind"
        default: "it cannot be read"
        }
    }

    /// The app's own picture, as an address a page can show: twice the points it is drawn at.
    private static func icon(of app: NSRunningApplication) throws(Words) -> String {
        let side = 40
        let bits = NSBitmapImageRep(
            bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8, samplesPerPixel: 4,
            hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0
        )
        guard let icon = app.icon, let bits, let context = NSGraphicsContext(bitmapImageRep: bits) else { throw Words("the app has no picture") }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = context
        icon.draw(in: NSRect(x: 0, y: 0, width: side, height: side))
        NSGraphicsContext.restoreGraphicsState()
        guard let png = bits.representation(using: .png, properties: [:]) else { throw Words("the app has no picture") }
        return "data:image/png;base64,\(png.base64EncodedString())"
    }

    static func written(_ answer: some Encodable) throws(Words) -> Data {
        do { return try JSONEncoder().encode(answer) } catch { throw Words("the answer cannot be written") }
    }
}
