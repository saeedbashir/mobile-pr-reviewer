import Foundation

final class AddressValidator {
    private let rules = AddressRule.all

    func validate(_ form: AddressForm, report: @escaping ([String]) -> Void) {
        let errors = rules.compactMap { $0.error(in: form) }
        report(errors)
    }

    var ruleCount: Int { rules.count }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
