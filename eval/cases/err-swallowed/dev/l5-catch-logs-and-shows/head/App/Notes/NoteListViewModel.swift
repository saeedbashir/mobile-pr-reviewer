import CoreData
import os

@MainActor
final class NoteListViewModel: ObservableObject {
    @Published var errorMessage: String?
    private let context: NSManagedObjectContext
    private let logger = Logger(subsystem: "app", category: "notes")

    init(context: NSManagedObjectContext) {
        self.context = context
    }

    func delete(_ note: Note) {
        context.delete(note)
        do {
            try context.save()
        } catch {
            logger.error("Delete failed: \(error.localizedDescription)")
            context.rollback()
            errorMessage = "Couldn't delete the note. Try again."
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
