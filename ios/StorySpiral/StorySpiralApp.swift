import SwiftUI
import UserNotifications

/// Story Spiral for iPhone: the page in the bundled `web` folder does the screens, and this app gives it
/// what a phone does better: recording, turn alerts, haptics, Sign in with Apple, sharing and printing.
@main
struct StorySpiralApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            SpiralView()
                .ignoresSafeArea()
                .onOpenURL { Bridge.shared.open($0.absoluteString) }
                .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { if let url = $0.webpageURL { Bridge.shared.open(url.absoluteString) } }
                .onChange(of: phase) { _, now in if now == .active { Bridge.shared.resumed() } }
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Bridge.shared.alerts.arrived(deviceToken.map { String(format: "%02x", $0) }.joined())
    }
    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Bridge.shared.alerts.failed(error)
    }
    // An alert that arrives while the app is open still shows.
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) {
        done([.banner, .sound])
    }
    // Tapping an alert opens its story.
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        if let link = response.notification.request.content.userInfo["link"] as? String {
            DispatchQueue.main.async { Bridge.shared.open(link) }
        }
        done()
    }
}
