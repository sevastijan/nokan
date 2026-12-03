import AppKit

// Entry point: a plain NSApplication with our delegate, no storyboard or nib.
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.run()
