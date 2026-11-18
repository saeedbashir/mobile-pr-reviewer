import SwiftUI

struct ProgressScreen: View {
    @StateObject private var viewModel: ProgressViewModel

    init(viewModel: ProgressViewModel) {
        _viewModel = StateObject(wrappedValue: viewModel)
    }

    var body: some View {
        Text(viewModel.summary)
            .task { await viewModel.load() }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
