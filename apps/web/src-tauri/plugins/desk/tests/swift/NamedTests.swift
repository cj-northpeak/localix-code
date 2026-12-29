// Which app is meant by a name, and which is not opened for an agent: without an app.
import Foundation
import Testing
@testable import LocalixDesk

struct NamedTests {
    private func app(_ names: String..., id: String, process: pid_t? = nil) -> Named {
        Named(id: id, names: names, place: URL(fileURLWithPath: "/Applications/\(names.last ?? "").app"), process: process)
    }

    private var running: [Named] {
        [app("Code", "Visual Studio Code", id: "com.microsoft.VSCode", process: 7), app("Safari", id: "com.apple.Safari", process: 8)]
    }

    private var installed: [Named] {
        [
            app("Code", "Visual Studio Code", id: "com.microsoft.VSCode"), app("Codex", id: "com.example.codex"),
            app("Календарь", "Calendar", id: "com.apple.iCal"), app("Notes", id: "com.apple.Notes"), app("Notes Export", id: "com.example.export"),
            app("Cyprix: экзамен", id: "com.example.cyprix"), app("\u{200e}WhatsApp", id: "net.whatsapp.WhatsApp"),
        ]
    }

    private func meant(_ words: String) throws(Words) -> Named {
        let installed = installed
        return try Named.meant(by: words, running: running) { installed }
    }

    @Test func itGoesByAnyOfItsNamesInAnyCase() throws {
        for (words, id) in [
            ("calendar", "com.apple.iCal"), ("КАЛЕНДАРЬ", "com.apple.iCal"), ("COM.APPLE.ICAL", "com.apple.iCal"), (" Calendar.app ", "com.apple.iCal"),
            ("whatsapp", "net.whatsapp.WhatsApp"), ("cyprix", "com.example.cyprix"), ("studio", "com.microsoft.VSCode"),
        ] {
            #expect(try meant(words).id == id, "\(words)")
        }
    }

    @Test func oneThatRunsIsMeantBeforeOneThatIsInstalled() throws {
        #expect(try meant("Visual Studio Code").process == 7 && meant("cod").process == 7)
        #expect(try meant("Notes").process == nil)
    }

    @Test func anExactNameIsMeantBeforeAPartOfAnother() throws {
        #expect(try meant("notes").id == "com.apple.Notes" && meant("codex").id == "com.example.codex")
    }

    @Test func whatIsInstalledIsReadOnlyWhereNoneThatRunsIsCalledSo() throws {
        let one = try Named.meant(by: "Safari", running: running) { Issue.record("the folders were read"); return [] }
        #expect(one.process == 8)
    }

    @Test func severalAreNamedAndNoneIsSaid() {
        #expect(throws: Words("several apps are called so: Notes, Notes Export; name one of them whole")) { try meant("note") }
        #expect(throws: Words("there is no app called \"Foo\" on this Mac")) { try meant("Foo") }
        #expect(throws: Words("an app is opened by its name")) { try meant(" .app") }
        // Two of one name are told apart by their ids.
        let twice = [app("Player", id: "a.player"), app("Player", id: "b.player")]
        #expect(throws: Words("several apps are called so: Player (a.player), Player (b.player); name one of them whole")) {
            try Named.meant(by: "player", running: []) { twice }
        }
    }

    /// One app may stand in two folders, and run twice.
    @Test func copiesOfOneAppAreOneApp() throws {
        let copies = [app("Notes", id: "com.apple.Notes"), app("Notes", id: "com.apple.notes")]
        #expect(try Named.meant(by: "notes", running: []) { copies } == copies[0])
    }

    @Test func someAreNotOpenedForAnAgent() throws {
        #expect(app("Passwords", id: "com.apple.Passwords").refusal?.said.hasPrefix("closed: Passwords") == true)
        #expect(app("Terminal", id: "com.apple.Terminal").refusal?.said.contains("your own shell") == true)
        #expect(app("Localix Code", id: "ai.localix.code").refusal?.said.contains("this very app") == true)
        #expect(app("Mail", id: "com.apple.mail").refusal == nil)
    }
}
