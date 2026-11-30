import Foundation

final class ImportSession {
    private(set) var rows: [[String]] = []

    func load(_ data: Data) {
        rows.removeAll()
        let reader = CSVReader(data: data)
        reader.onRow { row in
            self.rows.append(row)
        }
        reader.read()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
