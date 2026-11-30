import Foundation

final class CSVReader {
    private let lines: [Substring]
    private var rowHandler: (([String]) -> Void)?

    init(data: Data) {
        lines = String(decoding: data, as: UTF8.self).split(separator: "\n")
    }

    func onRow(_ handler: @escaping ([String]) -> Void) {
        rowHandler = handler
    }

    func read() {
        for line in lines {
            rowHandler?(line.split(separator: ",").map(String.init))
        }
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
