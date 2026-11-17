import SwiftUI

/// Starts at `initialQuantity` and then owns the count; the caller reads it back through `onCommit`.
struct QuantityStepper: View {
    let onCommit: (Int) -> Void
    @State private var quantity: Int

    init(initialQuantity: Int, onCommit: @escaping (Int) -> Void) {
        self.onCommit = onCommit
        _quantity = State(initialValue: initialQuantity)
    }

    var body: some View {
        HStack {
            Stepper("Quantity \(quantity)", value: $quantity, in: 1...10)
            Button("Done") { onCommit(quantity) }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
