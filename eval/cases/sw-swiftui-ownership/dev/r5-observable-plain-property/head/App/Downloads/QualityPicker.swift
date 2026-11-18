import SwiftUI

@Observable
final class QualityPickerModel {
    var selected: String
    let options = ["Auto", "High", "Low"]
    init(selected: String) { self.selected = selected }
}

struct QualityPicker: View {
    private var model: QualityPickerModel

    init(current: String) {
        model = QualityPickerModel(selected: current)
    }

    var body: some View {
        List(model.options, id: \.self) { option in
            Button(option) { model.selected = option }
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
