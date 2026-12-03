import Foundation
import NokanCore
import UserNotifications

/// Shows notifications coming from the web page in Notification Center and reports clicks back.
final class NotificationService: NSObject, UNUserNotificationCenterDelegate {
    private enum InfoKey {
        static let id = "id"
        static let url = "url"
    }

    /// Called on the main thread when the user clicks a notification.
    var onClick: ((_ id: String, _ url: URL?) -> Void)?

    private let center = UNUserNotificationCenter.current()

    override init() {
        super.init()
        center.delegate = self
    }

    /// Reads the current authorization and asks the user if they have not decided yet.
    ///
    /// - Parameter completion: Called on the main thread with the resulting permission.
    func requestAuthorization(completion: @escaping (NotificationPermission) -> Void) {
        center.getNotificationSettings { [center] settings in
            switch settings.authorizationStatus {
            case .authorized, .provisional:
                DispatchQueue.main.async { completion(.granted) }
            case .denied:
                DispatchQueue.main.async { completion(.denied) }
            case .notDetermined:
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    DispatchQueue.main.async { completion(granted ? .granted : .denied) }
                }
            @unknown default:
                DispatchQueue.main.async { completion(.default) }
            }
        }
    }

    /// Delivers a notification.
    ///
    /// A non-empty `tag` replaces an earlier notification with the same tag, as in browsers.
    ///
    /// - Parameters:
    ///   - id: Shim id, sent back on click.
    ///   - title: Notification title.
    ///   - body: Notification text.
    ///   - tag: Web notification tag.
    ///   - url: Page that created the notification.
    func show(id: String, title: String, body: String, tag: String, url: URL?) {
        let content = UNMutableNotificationContent()
        content.title = title.isEmpty ? "Nokan" : title
        content.body = body
        content.sound = .default
        content.userInfo = [InfoKey.id: id, InfoKey.url: url?.absoluteString ?? ""]

        let request = UNNotificationRequest(identifier: tag.isEmpty ? id : tag, content: content, trigger: nil)
        center.add(request) { error in
            if let error { NSLog("Nokan: notification failed: \(error.localizedDescription)") }
        }
    }

    /// Removes a delivered notification.
    ///
    /// - Parameters:
    ///   - id: Shim id.
    ///   - tag: Web notification tag, used as the request identifier when present.
    func remove(id: String, tag: String) {
        let identifier = tag.isEmpty ? id : tag
        center.removeDeliveredNotifications(withIdentifiers: [identifier])
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
    }

    // MARK: UNUserNotificationCenterDelegate

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        // The web app decides when to notify; show banners even while the app is frontmost.
        completionHandler([.banner, .list, .sound])
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let info = response.notification.request.content.userInfo
        let id = info[InfoKey.id] as? String ?? ""
        let url = (info[InfoKey.url] as? String).flatMap { $0.isEmpty ? nil : URL(string: $0) }
        DispatchQueue.main.async { [weak self] in
            self?.onClick?(id, url)
            completionHandler()
        }
    }
}
