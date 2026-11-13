import RevenueCat

final class PaywallViewModel {
    var isPro = false

    func buy(_ package: Package) async {
        do {
            let result = try await Purchases.shared.purchase(package: package)
            isPro = result.customerInfo.entitlements["pro"]?.isActive == true
        } catch {
            isPro = false
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
