import SwiftUI

struct Note: Identifiable, Hashable {
    let id: UUID
    var title: String
    var body: String
}

struct NoteEditor: View {
    let note: Note

    var body: some View {
        Text(note.body)
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
