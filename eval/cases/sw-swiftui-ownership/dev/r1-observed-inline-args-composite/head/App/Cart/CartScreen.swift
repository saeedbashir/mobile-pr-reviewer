import SwiftUI

struct CartScreen: View {
    let title: String
    @ObservedObject private var cart = CartModel(store: .shared)

    var body: some View {
        List {
            ForEach(cart.lines) { line in
                HStack {
                    Text(line.name)
                    Spacer()
                    Text(Currency.format(line.cents))
                }
            }
            .onDelete { cart.remove(at: $0) }
        }
        .navigationTitle(title)
        .task { await cart.load() }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
