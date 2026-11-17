import Foundation

@MainActor
final class LibraryViewModel: ObservableObject {
    @Published private(set) var books: [Book] = []
    @Published private(set) var errorMessage: String?
    private let baseURL: URL

    init(baseURL: URL) {
        self.baseURL = baseURL
    }

    func load() async {
        do {
            let (data, _) = try await URLSession.shared.data(from: baseURL.appendingPathComponent("books"))
            books = try JSONDecoder().decode([Book].self, from: data)
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
