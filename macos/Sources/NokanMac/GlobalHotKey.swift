import Carbon.HIToolbox

/// A system-wide keyboard shortcut registered with the Carbon hot key API.
///
/// Unlike an `NSEvent` global monitor, this needs no Accessibility permission.
final class GlobalHotKey {
    private static let signature: OSType = 0x4E4B_4E21 // "NKN!"

    private var hotKeyRef: EventHotKeyRef?
    private var handlerRef: EventHandlerRef?
    private let action: () -> Void

    /// Registers the shortcut.
    ///
    /// - Parameters:
    ///   - keyCode: Virtual key code, e.g. `kVK_ANSI_N`.
    ///   - modifiers: Carbon modifier mask, e.g. `optionKey | cmdKey`.
    ///   - action: Called on the main thread when the shortcut is pressed.
    /// - Returns: `nil` when another app already owns the shortcut.
    init?(keyCode: UInt32, modifiers: UInt32, action: @escaping () -> Void) {
        self.action = action

        var eventType = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let context = Unmanaged.passUnretained(self).toOpaque()
        let handlerStatus = InstallEventHandler(
            GetApplicationEventTarget(),
            { _, _, userData in
                guard let userData else { return OSStatus(eventNotHandledErr) }
                Unmanaged<GlobalHotKey>.fromOpaque(userData).takeUnretainedValue().action()
                return noErr
            },
            1,
            &eventType,
            context,
            &handlerRef
        )
        guard handlerStatus == noErr else { return nil }

        let hotKeyID = EventHotKeyID(signature: Self.signature, id: 1)
        let registerStatus = RegisterEventHotKey(keyCode, modifiers, hotKeyID, GetApplicationEventTarget(), 0, &hotKeyRef)
        guard registerStatus == noErr else { return nil }
    }

    deinit {
        if let hotKeyRef { UnregisterEventHotKey(hotKeyRef) }
        if let handlerRef { RemoveEventHandler(handlerRef) }
    }
}
