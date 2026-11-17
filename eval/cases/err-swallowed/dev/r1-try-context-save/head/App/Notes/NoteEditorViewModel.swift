import CoreData

@MainActor
final class NoteEditorViewModel: ObservableObject {
    @Published var title = ""
    @Published var body = ""
    @Published var isPresented = true
    private let note: Note
    private let context: NSManagedObjectContext

    init(note: Note, context: NSManagedObjectContext) {
        self.note = note
        self.context = context
        title = note.title ?? ""
        body = note.body ?? ""
    }

    func done() {
        note.title = title
        note.body = body
        note.updatedAt = Date()
        try? context.save()
        isPresented = false
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
