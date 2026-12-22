import UIKit
import UserNotifications

/// Turn alerts: asks permission when the person joins a circle, and hands the page this phone's address for them.
@MainActor
final class Alerts {
    private var waiting: [CheckedContinuation<String?, Error>] = []

    func token(ask: Bool) async throws -> String? {
        let center = UNUserNotificationCenter.current()
        switch await center.notificationSettings().authorizationStatus {
        case .authorized, .provisional, .ephemeral: break
        case .notDetermined:
            guard ask, try await center.requestAuthorization(options: [.alert, .sound]) else { return nil }
        default: return nil
        }
        return try await withCheckedThrowingContinuation { waiting.append($0); UIApplication.shared.registerForRemoteNotifications() }
    }
    func arrived(_ token: String) { let all = waiting; waiting = []; all.forEach { $0.resume(returning: token) } }
    func failed(_ error: Error) { let all = waiting; waiting = []; all.forEach { $0.resume(throwing: error) } }
}
