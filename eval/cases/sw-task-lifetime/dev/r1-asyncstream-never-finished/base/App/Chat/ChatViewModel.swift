import Foundation

@MainActor
final class ChatViewModel: ObservableObject {
    @Published private(set) var messages: [ChatMessage] = []
    private let socket: ChatSocket
    private var listenTask: Task<Void, Never>?

    init(socket: ChatSocket) {
        self.socket = socket
    }

    func connect() {
        socket.onMessage = { message in
            print(message)
        }
        socket.open()
    }

    deinit {
        listenTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
