import SwiftUI

final class SearchModel: ObservableObject {
    @Published var query = ""
    @Published private(set) var results: [String] = []

    func run() {
        results = query.isEmpty ? [] : ["\(query) 1", "\(query) 2"]
    }
}

struct SearchScreen: View {
    @ObservedObject var model = SearchModel()

    var body: some View {
        VStack {
            TextField("Search", text: $model.query)
                .onSubmit { model.run() }
            List(model.results, id: \.self) { Text($0) }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
