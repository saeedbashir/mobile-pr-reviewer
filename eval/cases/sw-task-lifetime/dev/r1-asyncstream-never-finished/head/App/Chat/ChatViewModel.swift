import Foundation

@MainActor
final class ChatViewModel: ObservableObject {
    @Published private(set) var messages: [ChatMessage] = []
    private let socket: ChatSocket
    private var listenTask: Task<Void, Never>?
    private let incoming: AsyncStream<ChatMessage>
    private let continuation: AsyncStream<ChatMessage>.Continuation

    init(socket: ChatSocket) {
        self.socket = socket
        (incoming, continuation) = AsyncStream.makeStream(of: ChatMessage.self)
    }

    func connect() {
        let continuation = continuation
        socket.onMessage = { message in
            continuation.yield(message)
        }
        socket.open()
        listenTask = Task {
            for await message in self.incoming {
                self.messages.append(message)
            }
        }
    }

    deinit {
        listenTask?.cancel()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
