import SwiftUI

final class Session: ObservableObject {
    @Published var userName: String?
    func signOut() { userName = nil }
}

struct AccountHeader: View {
    @EnvironmentObject var session: Session

    var body: some View {
        HStack {
            Text(session.userName ?? "Guest")
            Button("Sign out") { session.signOut() }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
