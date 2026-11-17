struct SearchEmptyState {
    func message(for query: String) -> String {
        return query.isEmpty ? "Start typing to search" : "No results for \"\(query)\""
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
