import Foundation

@MainActor
final class WeatherWidgetModel: ObservableObject {
    @Published private(set) var temperature: Int?
    private let service: WeatherService

    init(service: WeatherService) {
        self.service = service
    }

    func load() async {
        temperature = try? await service.currentTemperature()
    }
}

// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
