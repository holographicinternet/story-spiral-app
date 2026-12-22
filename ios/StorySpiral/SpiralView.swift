import SwiftUI
import WebKit
import UniformTypeIdentifiers

struct SpiralView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.setURLSchemeHandler(WebFolder(), forURLScheme: WebFolder.scheme)
        config.userContentController.add(Bridge.shared, name: "spiral")

        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = Bridge.shared
        web.uiDelegate = Bridge.shared
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = UIColor(red: 0.953, green: 0.933, blue: 0.894, alpha: 1)
        web.allowsBackForwardNavigationGestures = true
        #if DEBUG
        web.isInspectable = true
        #endif
        Bridge.shared.web = web
        web.load(URLRequest(url: URL(string: "\(WebFolder.scheme)://app/index.html")!))
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// Serves the bundled `web` folder at spiral://app/...
final class WebFolder: NSObject, WKURLSchemeHandler {
    static let scheme = "spiral"
    private let root = Bundle.main.resourceURL!.appendingPathComponent("web", isDirectory: true).standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path.hasSuffix("/") { path += "index.html" }
        let file = root.appendingPathComponent(path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!)
            task.didFinish()
            return
        }
        let mime = file.pathExtension == "webmanifest" ? "application/manifest+json"
            : UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        let type = mime.hasPrefix("text/") || mime.contains("javascript") ? mime + "; charset=utf-8" : mime
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-store"])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
