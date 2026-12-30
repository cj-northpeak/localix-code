// What is worked out as a number is set, a file is named and what is chosen is told: without an app.
import Foundation
import Testing
@testable import LocalixDesk

struct HandTests {
    /// A slider that goes by tenths from where it stood, as the brightness of a screen does.
    @MainActor private func steps(to want: Double, from start: Double, by size: Double = 0.1, most: Double = 1) async -> (end: Double, at: Double) {
        var at = start
        let end = await Hand.nearest(to: want, from: start) { from, up in
            at = min(most, max(0, at + (up ? size : -size)))
            return at == from ? nil : at
        }
        return (end, at)
    }

    @MainActor @Test func aSliderIsLeftWhereItIsNearest() async {
        let passed = await steps(to: 0.6, from: 0.485)
        #expect(abs(passed.end - 0.585) < 1e-9 && abs(passed.at - passed.end) < 1e-9)
        let near = await steps(to: 0.5, from: 0.485)
        #expect(abs(near.at - 0.485) < 1e-9 && abs(near.end - near.at) < 1e-9)
        let down = await steps(to: 2, from: 9, by: 1, most: 10)
        #expect(down.end == 2 && down.at == 2)
        let past = await steps(to: 5, from: 0.5, by: 0.25)
        #expect(past.end == 1 && past.at == 1)
        let stuck = await Hand.nearest(to: 1, from: 0.2) { _, _ in nil }
        #expect(stuck == 0.2)
    }

    /// What a field shows is no proof: the file's address is.
    @Test func aFileIsCalledByItsAddress() {
        let file = URL(fileURLWithPath: "/tmp/one/note.txt")
        #expect(Hand.isCalled(file, "note.txt", shown: "note.txt"))
        #expect(!Hand.isCalled(file, "new.txt", shown: "new.txt") && !Hand.isCalled(file, "note", shown: "note.txt"))
        // Its ending is kept from sight.
        #expect(Hand.isCalled(file, "note", shown: "note"))
        #expect(Hand.isCalled(URL(fileURLWithPath: "/tmp/a:b"), "a/b", shown: "a/b"))
        #expect(Hand.isCalled(URL(fileURLWithPath: "/tmp/\u{438}\u{306}.txt"), "\u{439}.txt", shown: ""))
    }

    @Test func ofWhatIsChosenTheFirstNamesAreTold() {
        let some = Chosen(names: ["a\n.txt", "", "b", "c", "d"], count: 9)
        #expect(some.names == ["a .txt", "b", "c"] && some.count == 9)
        #expect(Chosen() == Chosen(names: [], count: 0))
    }

    /// The person is asked about a choice by its words, so that none is pressed by a part of them unsaid.
    @Test func aChoiceThatIsPressedIsToldByItsWholeName() {
        #expect(Hand.isToTell("Delete Conversation", wanted: "Conversation", asked: false, isCommand: false))
        #expect(!Hand.isToTell("Copy Link", wanted: "copy  link", asked: false, isCommand: false))
        #expect(Hand.isToTell("Delete", wanted: "Delete", asked: false, isCommand: true))
        #expect(!Hand.isToTell("Delete", wanted: "Delete", asked: true, isCommand: true))
    }
}
