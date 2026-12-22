import UIKit
import WebKit
import UserNotifications

/// The page asks with `webkit.messageHandlers.spiral.postMessage({type, id, ...})`; answers go back through
/// `SpiralNative.reply(id, ok, data)`.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    static let shared = Bridge()
    weak var web: WKWebView?
    let recorder = Recorder()
    let alerts = Alerts()
    private let apple = AppleSignIn()
    private var loaded = false
    private var waitingLink: String?

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        // only our own bundled page may ask for anything
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.protocol == WebFolder.scheme,
              let ask = message.body as? [String: Any], let type = ask["type"] as? String else { return }
        if type == "haptic" { Haptics.play(ask["kind"] as? String ?? "tick"); return }
        guard let id = ask["id"] as? Int else { return }
        Task {
            do { self.reply(id, true, try await self.answer(type, ask)) }
            catch { self.reply(id, false, ["error": error.localizedDescription]) }
        }
    }

    private func answer(_ type: String, _ ask: [String: Any]) async throws -> [String: Any] {
        switch type {
        case "record.ready":
            try await recorder.ready(); return [:]
        case "record.start":
            try recorder.start(max: ask["max"] as? Double ?? 90); return [:]
        case "record.stop":
            let take = try recorder.stop()
            return ["b64": take.data.base64EncodedString(), "duration": take.duration]
        case "record.cancel":
            recorder.cancel(); return [:]
        case "transcribe":
            guard let b64 = ask["b64"] as? String, let data = Data(base64Encoded: b64) else { throw Trouble("There’s no recording to write out.") }
            return try await Transcriber.words(in: data, named: ask["name"] as? String ?? "part.m4a")
        case "apple":
            return try await apple.signIn(from: web?.window)
        case "push":
            guard let token = try await alerts.token(ask: ask["ask"] as? Bool ?? false) else { return [:] }
            #if DEBUG
            return ["token": token, "sandbox": true]
            #else
            return ["token": token, "sandbox": false]
            #endif
        case "share":
            var items: [Any] = []
            if let text = ask["text"] as? String { items.append(text) }
            if let link = ask["url"] as? String, let url = URL(string: link) { items.append(url) }
            present(items); return [:]
        case "file":
            guard let b64 = ask["b64"] as? String, let data = Data(base64Encoded: b64) else { throw Trouble("That file couldn’t be saved.") }
            let name = (ask["name"] as? String ?? "Story.mp3").replacingOccurrences(of: "/", with: "-")
            let file = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            try data.write(to: file); present([file]); return [:]
        case "print":
            guard let web else { return [:] }
            let info = UIPrintInfo(dictionary: nil)
            info.jobName = ask["title"] as? String ?? "Story Spiral"
            let sheet = UIPrintInteractionController.shared
            sheet.printInfo = info
            sheet.printFormatter = web.viewPrintFormatter()
            sheet.present(animated: true); return [:]
        default:
            throw Trouble("The app doesn’t know how to do that yet.")
        }
    }

    private func reply(_ id: Int, _ ok: Bool, _ data: [String: Any]) {
        web?.callAsyncJavaScript("window.SpiralNative && SpiralNative.reply(id, ok, data)", arguments: ["id": id, "ok": ok, "data": data], in: nil, in: .page)
    }

    /// A link from outside: an invitation, a shared story, or a tapped alert.
    func open(_ link: String) {
        guard loaded else { waitingLink = link; return }
        web?.callAsyncJavaScript("window.SpiralNative && SpiralNative.open(link)", arguments: ["link": link], in: nil, in: .page)
    }
    func resumed() {
        guard loaded else { return }
        web?.callAsyncJavaScript("window.SpiralNative && SpiralNative.resumed()", arguments: [:], in: nil, in: .page)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    // MARK: the page's own navigation and questions
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded = true
        if let link = waitingLink { waitingLink = nil; open(link) }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { loaded = false; webView.reload() }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let scheme = url.scheme?.lowercased() else { return decisionHandler(.cancel) }
        if scheme == WebFolder.scheme || scheme == "about" || scheme == "blob" { return decisionHandler(.allow) }
        if ["https", "mailto"].contains(scheme) { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor () -> Void) {
        ask(message, buttons: [("OK", .default, { _ in completionHandler() })], otherwise: { completionHandler() })
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        ask(message, buttons: [("Cancel", .cancel, { _ in completionHandler(false) }), ("Yes", .default, { _ in completionHandler(true) })], otherwise: { completionHandler(false) })
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (String?) -> Void) {
        ask(prompt, field: defaultText ?? "", buttons: [("Cancel", .cancel, { _ in completionHandler(nil) }), ("Send", .default, { completionHandler($0) })], otherwise: { completionHandler(nil) })
    }

    private var top: UIViewController? {
        var at = web?.window?.rootViewController
        while let next = at?.presentedViewController { at = next }
        return at
    }
    private func ask(_ message: String, field: String? = nil, buttons: [(String, UIAlertAction.Style, (String?) -> Void)], otherwise: () -> Void) {
        guard let top else { return otherwise() }
        let box = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if let field { box.addTextField { $0.text = field } }
        for (title, style, act) in buttons { box.addAction(UIAlertAction(title: title, style: style) { [weak box] _ in act(box?.textFields?.first?.text) }) }
        top.present(box, animated: true)
    }
    private func present(_ items: [Any]) {
        guard let top, let web else { return }
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = web
        sheet.popoverPresentationController?.sourceRect = CGRect(x: web.bounds.midX, y: web.bounds.midY, width: 1, height: 1)
        top.present(sheet, animated: true)
    }
}

struct Trouble: LocalizedError {
    let errorDescription: String?
    init(_ text: String) { errorDescription = text }
}

@MainActor
enum Haptics {
    private static let tick = UISelectionFeedbackGenerator()
    private static let soft = UIImpactFeedbackGenerator(style: .soft)
    private static let firm = UIImpactFeedbackGenerator(style: .medium)
    private static let done = UINotificationFeedbackGenerator()
    static func play(_ kind: String) {
        switch kind {
        case "soft": soft.impactOccurred()
        case "firm": firm.impactOccurred()
        case "done": done.notificationOccurred(.success)
        default: tick.selectionChanged(); tick.prepare()
        }
    }
}
