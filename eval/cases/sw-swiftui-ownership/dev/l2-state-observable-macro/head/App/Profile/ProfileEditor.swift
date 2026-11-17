import SwiftUI
import Observation

@Observable
final class ProfileForm {
    var displayName = ""
    var bio = ""

    var isValid: Bool { !displayName.isEmpty }
}

struct ProfileEditor: View {
    @State private var form = ProfileForm()

    var body: some View {
        Form {
            TextField("Name", text: $form.displayName)
            TextField("Bio", text: $form.bio)
            Button("Save") {}
                .disabled(!form.isValid)
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
