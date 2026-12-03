import XCTest
@testable import NokanCore

/// Unit tests for the host-independent logic of the macOS client.
final class LinkPolicyTests: XCTestCase {
    private let host = "nokan.nkdlab.space"
    private let appPage = URL(string: "https://nokan.nkdlab.space/board/1")!

    func testMailtoOpensExternally() {
        let decision = LinkPolicy.decide(target: URL(string: "mailto:a@b.c")!, current: appPage, isUserClick: false, appHost: host)
        XCTAssertEqual(decision, .openExternally)
    }

    func testClickToOtherHostFromAppOpensExternally() {
        let decision = LinkPolicy.decide(target: URL(string: "https://github.com/x")!, current: appPage, isUserClick: true, appHost: host)
        XCTAssertEqual(decision, .openExternally)
    }

    func testClickInsideAppStays() {
        let decision = LinkPolicy.decide(target: URL(string: "https://nokan.nkdlab.space/calendar")!, current: appPage, isUserClick: true, appHost: host)
        XCTAssertEqual(decision, .allow)
    }

    func testOAuthRedirectStays() {
        let decision = LinkPolicy.decide(target: URL(string: "https://accounts.google.com/o/oauth2")!, current: appPage, isUserClick: false, appHost: host)
        XCTAssertEqual(decision, .allow)
    }

    func testClickOnProviderPageStays() {
        let google = URL(string: "https://accounts.google.com/signin")!
        let decision = LinkPolicy.decide(target: URL(string: "https://accounts.google.com/next")!, current: google, isUserClick: true, appHost: host)
        XCTAssertEqual(decision, .allow)
    }

    func testBlobStays() {
        let decision = LinkPolicy.decide(target: URL(string: "blob:https://nokan.nkdlab.space/1")!, current: appPage, isUserClick: true, appHost: host)
        XCTAssertEqual(decision, .allow)
    }
}

final class DownloadNamingTests: XCTestCase {
    private let dir = URL(fileURLWithPath: "/tmp/dl")

    func testSanitizeStripsSeparatorsAndLeadingDots() {
        XCTAssertEqual(DownloadNaming.sanitize("../../etc/passwd"), "-..-etc-passwd")
        XCTAssertEqual(DownloadNaming.sanitize("   "), DownloadNaming.fallbackName)
        XCTAssertEqual(DownloadNaming.sanitize(".hidden"), "hidden")
    }

    func testUniqueURLAddsCounterBeforeExtension() {
        let taken: Set<String> = ["/tmp/dl/report.pdf", "/tmp/dl/report (1).pdf"]
        let url = DownloadNaming.uniqueURL(in: dir, suggested: "report.pdf") { taken.contains($0.path) }
        XCTAssertEqual(url.lastPathComponent, "report (2).pdf")
    }

    func testUniqueURLKeepsFreeName() {
        let url = DownloadNaming.uniqueURL(in: dir, suggested: "a.zip") { _ in false }
        XCTAssertEqual(url.lastPathComponent, "a.zip")
    }
}

final class BridgeMessageTests: XCTestCase {
    func testParsesNotify() {
        let message = BridgeMessage(body: ["type": "notify", "id": "n1", "title": "T", "body": "B", "tag": "chat-1", "url": "https://nokan.nkdlab.space/chat"])
        XCTAssertEqual(message, .notify(id: "n1", title: "T", body: "B", tag: "chat-1", url: URL(string: "https://nokan.nkdlab.space/chat")))
    }

    func testRejectsNotifyWithoutId() {
        XCTAssertNil(BridgeMessage(body: ["type": "notify", "title": "T"]))
    }

    func testTruncatesLongText() {
        let long = String(repeating: "x", count: 2_000)
        guard case let .notify(_, title, _, _, _) = BridgeMessage(body: ["type": "notify", "id": "n1", "title": long]) else {
            return XCTFail("expected notify")
        }
        XCTAssertEqual(title.count, BridgeMessage.maxTextLength)
    }

    func testParsesBadge() {
        XCTAssertEqual(BridgeMessage(body: ["type": "badge", "count": NSNumber(value: 3)]), .badge(count: 3))
        XCTAssertEqual(BridgeMessage(body: ["type": "badge", "count": NSNumber(value: -1)]), .badge(count: nil))
    }

    func testRejectsUnknownType() {
        XCTAssertNil(BridgeMessage(body: ["type": "eval"]))
        XCTAssertNil(BridgeMessage(body: "notify"))
    }
}

final class BridgeScriptTests: XCTestCase {
    func testPermissionIsBakedIn() {
        let source = BridgeScript.source(permission: .granted)
        XCTAssertTrue(source.contains("let permission = 'granted';"))
        XCTAssertFalse(source.contains("__NOKAN_PERMISSION__"))
    }

    func testClickCallDropsUnsafeCharacters() {
        XCTAssertEqual(BridgeScript.clickCall(id: "n1');alert(1);//"), "!!(window.__nokanNative && window.__nokanNative.click('n1alert1'));")
    }
}
