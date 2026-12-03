import Foundation

/// Web `Notification.permission` values mirrored from the native authorization status.
public enum NotificationPermission: String {
    case granted
    case denied
    case `default`
}
