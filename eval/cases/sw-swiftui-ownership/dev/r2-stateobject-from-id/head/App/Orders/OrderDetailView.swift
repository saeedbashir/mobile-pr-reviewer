import SwiftUI

@MainActor
final class OrderDetailModel: ObservableObject {
    let orderID: String
    @Published private(set) var status = "Loading"

    init(orderID: String) {
        self.orderID = orderID
    }

    func load() async {
        status = "Shipped"
    }
}

struct OrderDetailView: View {
    let orderID: String
    @StateObject private var model: OrderDetailModel

    init(orderID: String) {
        self.orderID = orderID
        _model = StateObject(wrappedValue: OrderDetailModel(orderID: orderID))
    }

    var body: some View {
        VStack {
            Text("Order \(model.orderID)")
            Text(model.status)
        }
        .task { await model.load() }
    }
}

struct OrdersSplitView: View {
    let orderIDs: [String]
    @State private var selection: String?

    var body: some View {
        NavigationSplitView {
            List(orderIDs, id: \.self, selection: $selection) { Text($0) }
        } detail: {
            if let selection {
                OrderDetailView(orderID: selection)
            }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
