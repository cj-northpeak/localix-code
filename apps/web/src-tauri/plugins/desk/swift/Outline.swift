// The controls of the window and what it says, walked from its top: a question that lies over it first.
import ApplicationServices

/// The answer to `outline`, as the hands read a page's snapshot (`packages/hands/src/probe-replies.ts`).
@available(macOS 13, *)
struct Outline: Encodable, Sendable {
    let epoch, title, url, outline: String
    let elements: [Element]
    /// Whose window it is: another app may have come in front by what was done.
    var app: Look.App?

    struct Ask: Decodable, Sendable {
        var named, within: String?
        /// The one control at a place of the last picture.
        var at: At?
        var place: Where?
    }

    /// Of all of the window, or of what stands `within` one of its controls. To look a name up is no other outline: what the
    /// agent has read holds.
    init(of root: Node, _ app: (node: Node, id: String), _ ask: Ask, mute: Bool, _ refs: inout Refs) throws(Words) {
        let part = try ask.within.map { ref throws(Words) in try refs.node(ref, nil) }
        if part?.gone == true { throw Words("stale: that part of the window is gone") }
        if ask.named == nil { refs.begin() } else { refs.goOn() }
        let title = (root.string(kAXTitleAttribute) ?? "").tidy
        let walked = { (all: Bool, refs: inout Refs) in
            var walk = Walk(refs, all: all, mute: mute, most: ask.named == nil ? Element.most : .max)
            if let part { walk.window(part, over: false) } else { walk.whole(root, of: app.node) }
            refs = walk.refs
            return walk
        }
        var (walk, seen) = (walked(ask.named == nil && part != nil, &refs), [Element]())
        if let named = ask.named {
            // What is in sight is meant before a row of the same name far down a list, whose end may not be come to.
            seen = Element.called(named, in: walk.items)
            if !seen.contains(where: { $0.role != "text" }) { walk = walked(true, &refs) }
        }
        let page = walk.page ?? (part == nil ? nil : Round.page(in: root))
        let url = page.flatMap(Round.address) ?? "app://\(app.id)"
        self.init(Item.untitled(walk.items, title), title: title, url: url, named: ask.named, epoch: refs.epoch, seen: seen)
    }

    /// `seen`: what has that name and was in sight already, which the walk may not have come to.
    init(_ walked: [Item], title: String, url: String, named: String?, epoch: String, seen: [Element] = []) {
        let items = walked.compactMap { $0.told() }
        let all = Element.all(of: items)
        var saying: [Element] = []
        if let named {
            saying = Element.saying(named, in: walked)
            saying += seen.filter { one in one.role == "text" && one.isCalled(named) && !saying.contains { $0.ref == one.ref } }
            // A line that says it among other words is better than nothing.
            if saying.isEmpty, !all.contains(where: { $0.has(named) }) {
                saying = seen.isEmpty ? Element.saying(named, among: true, in: walked) : seen
            }
        }
        self.init(
            epoch: epoch, title: title.first(200), url: url.first(2000), outline: named == nil ? Lines.text(of: items) : "",
            elements: Array((Element.first(all, by: named) + saying).prefix(Element.most))
        )
    }

    init(epoch: String, title: String, url: String, outline: String, elements: [Element]) {
        (self.epoch, self.title, self.url, self.outline, self.elements) = (epoch, title, url, outline, elements)
    }
}

/// The two places a question is about: the window that was looked at, and what the system shows over every app (`Bar.swift`).
enum Where: String, Decodable, Sendable { case app, system }
