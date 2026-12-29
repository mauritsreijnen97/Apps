import SwiftUI
import WebKit
import UIKit

/// Shows the Aletsch Live web app full screen. Links to other sites open in Safari.
struct WebAppView: UIViewRepresentable {
    let url: URL

    // Pages that stay inside the app: the app itself, its data and the official piste map.
    static let ownHosts: Set<String> = ["mauritsreijnen97.github.io", "aletsch-live.higgsfield.app", "www.siscontrol.ch"]

    func makeCoordinator() -> Coordinator { Coordinator(start: url) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.websiteDataStore = .default()
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "LaunchRed")
        let refresh = UIRefreshControl()
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        web.scrollView.refreshControl = refresh
        context.coordinator.web = web
        web.load(URLRequest(url: url))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let start: URL
        weak var web: WKWebView?
        init(start: URL) { self.start = start }

        @objc func reload(_ sender: UIRefreshControl) {
            if web?.url == nil { web?.load(URLRequest(url: start)) } else { web?.reload() }
            DispatchQueue.main.asyncAfter(deadline: .now() + 1) { sender.endRefreshing() }
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let target = action.request.url else { return decisionHandler(.allow) }
            let scheme = target.scheme?.lowercased() ?? ""
            if ["http", "https", "about", "blob", "data"].contains(scheme) == false {
                UIApplication.shared.open(target)
                return decisionHandler(.cancel)
            }
            if action.navigationType == .linkActivated, let host = target.host, !WebAppView.ownHosts.contains(host) {
                UIApplication.shared.open(target)
                return decisionHandler(.cancel)
            }
            decisionHandler(.allow)
        }

        // Links with target="_blank" open in Safari.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let target = action.request.url { UIApplication.shared.open(target) }
            return nil
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            showOffline(webView)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            if (error as NSError).code != NSURLErrorCancelled { showOffline(webView) }
        }

        private func showOffline(_ webView: WKWebView) {
            let html = """
            <html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
            <body style="margin:0;height:100vh;display:grid;place-items:center;background:#DA291C;color:#fff;font:600 17px -apple-system,system-ui;text-align:center;padding:24px">
            <div><p style="font-size:22px;margin:0 0 8px">No connection</p><p style="opacity:.85;margin:0">Pull down to try again.</p></div></body></html>
            """
            webView.loadHTMLString(html, baseURL: nil)
        }
    }
}
