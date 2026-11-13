import SwiftUI

struct ProfileCard: View {
    let name: String
   tate private var following = false

    var body: some View {
        Button(following ? "Following" : "Follow") {
            self.following.toggle()
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
