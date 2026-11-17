import SwiftUI

struct ReadingListView: View {
    @State private var items: [Book] = []
    let api: LibraryAPI

    var body: some View {
        List(items) { book in
            Text(book.title)
        }
        .task {
            items = (try? await api.readingList()) ?? []
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
