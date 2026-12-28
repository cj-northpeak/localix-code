// What stands in an element, as far as a person would look: of a list as long as an address book, what is shown of it.
import ApplicationServices

@available(macOS 13, *)
enum Kids {
    /// They stand by themselves, whatever an app has inside of them.
    static let leaves: Set = [
        kAXButtonRole, kAXCheckBoxRole, kAXRadioButtonRole, kAXStaticTextRole, kAXSliderRole, kAXIncrementorRole,
        kAXTextFieldRole, kAXTextAreaRole, kAXComboBoxRole, kAXMenuButtonRole, kAXColorWellRole, kAXProgressIndicatorRole,
        kAXLevelIndicatorRole, kAXDisclosureTriangleRole, "AXDateTimeArea",
    ]

    /// They belong to the window and not to what it shows.
    static let frame: Set = [
        kAXScrollBarRole, kAXSplitterRole, kAXGrowAreaRole, kAXRulerRole, kAXRulerMarkerRole, kAXHelpTagRole, kAXMatteRole,
        kAXColumnRole, kAXValueIndicatorRole, kAXHandleRole,
    ]

    /// `all`: what is scrolled away too.
    static func of(_ facts: Facts, all: Bool) -> [Node] {
        let node = facts.node
        switch facts.role {
        case kAXTableRole, kAXOutlineRole:
            let shown = all ? [] : node.nodes(kAXVisibleRowsAttribute, most: 200)
            let rows = shown.isEmpty ? node.nodes(kAXRowsAttribute, most: all ? 500 : 200) : shown
            let head = node.node(kAXHeaderAttribute).map { [$0] } ?? []
            return rows.isEmpty ? node.nodes(kAXChildrenAttribute, most: 500) : head + rows
        case kAXListRole, kAXGridRole:
            let shown = all ? [] : node.nodes(kAXVisibleChildrenAttribute, most: 200)
            return shown.isEmpty ? node.nodes(kAXChildrenAttribute, most: 500) : shown
        default:
            return node.nodes(kAXChildrenAttribute)
        }
    }
}
