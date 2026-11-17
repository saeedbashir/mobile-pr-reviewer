import SwiftUI

struct Note: Identifiable, Hashable {
    let id: UUID
    var title: String
    var body: String
}

struct NoteEditor: View {
    let note: Note
    let onSave: (Note) -> Void
    @State private var draft: String

    init(note: Note, onSave: @escaping (Note) -> Void) {
        self.note = note
        self.onSave = onSave
        _draft = State(initialValue: note.body)
    }

    var body: some View {
        VStack {
            Text(note.title).font(.headline)
            TextEditor(text: $draft)
            Button("Save") {
                var updated = note
                updated.body = draft
                onSave(updated)
            }
        }
    }
}

struct NotesBrowser: View {
    @State private var notes: [Note] = []
    @State private var selected: Note?

    var body: some View {
        HStack {
            List(notes, selection: $selected) { Text($0.title).tag($0) }
            if let selected {
                NoteEditor(note: selected) { saved in
                    if let i = notes.firstIndex(where: { $0.id == saved.id }) { notes[i] = saved }
                }
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
