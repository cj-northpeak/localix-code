// The names an outline gives its controls, and the elements they are of. One keeps its name from one outline to the next, so
// that what changed is seen; a name holds for the two last outlines, while its element lives.
import Foundation

@available(macOS 13, *)
struct Refs: Sendable {
    private struct Epoch: Sendable {
        let name: String
        var nodes: [String: Node] = [:]
        var refs: [Node: String] = [:]
    }

    private var epochs: [Epoch] = []
    private var last = 0
    private let prefix: String

    /// `prefix`: of this window alone, so that a name of the one before it is nobody's here.
    init(_ prefix: String) { self.prefix = prefix }

    var epoch: String { epochs.last?.name ?? "" }

    /// Another outline is begun.
    mutating func begin() {
        last += 1
        epochs = epochs.suffix(1) + [Epoch(name: "\(prefix).\(last)")]
    }

    private var count = 0

    mutating func ref(for node: Node) -> String {
        guard let at = epochs.indices.last else { return "" }
        if let ref = epochs.lazy.compactMap({ $0.refs[node] }).first {
            (epochs[at].refs[node], epochs[at].nodes[ref]) = (ref, node)
            return ref
        }
        count += 1
        let ref = "e\(count)"
        (epochs[at].refs[node], epochs[at].nodes[ref]) = (ref, node)
        return ref
    }

    /// Without an epoch either will do: no two controls have one name.
    func node(_ ref: String, _ epoch: String?) throws(Words) -> Node {
        let known = epochs.filter { epoch == nil || $0.name == epoch }
        if known.isEmpty { throw Words("stale: the window has another outline now") }
        guard let node = known.compactMap({ $0.nodes[ref] }).last else { throw Words("no control has the ref \(ref.first(20))") }
        return node
    }
}
