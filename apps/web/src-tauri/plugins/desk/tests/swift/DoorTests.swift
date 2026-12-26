// The way in, as the app calls it: each answer comes once, with the address it was asked with, and never within the call. What
// is asked here reads, presses and copies nothing.
import Foundation
import Testing
@testable import LocalixDesk

@MainActor private var told: [Int] = []

@MainActor
struct DoorTests {
    @Test func anAnswerComesOnceWithItsAddressAndAfterTheCall() async throws {
        let to = try #require(UnsafeMutableRawPointer(bitPattern: 7))
        shot(1, to) { to, picture, _ in
            let number = picture == nil ? Int(bitPattern: to) : 0
            MainActor.assumeIsolated { told.append(number) }
        }
        drop(1)
        #expect(told.isEmpty)
        #expect(await Paste.until { !told.isEmpty })
        try await Task.sleep(for: .milliseconds(100))
        #expect(told == [7])
    }
}
