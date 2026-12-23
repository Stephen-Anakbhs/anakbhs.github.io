import SwiftUI
import WebKit

/// Without PAGE: an empty host for the touch test. With it: an app that opens pages in a browser of its own, the way mail and chat
/// apps do. INLINE=1 lets films play within the page (off unless an app asks for it), ASKS=1 wants a touch before any film plays.
@main
struct HostApp: App {
    var body: some Scene {
        WindowGroup {
            let given = ProcessInfo.processInfo.environment
            if let text = given["PAGE"], let address = URL(string: text) {
                NavigationView {
                    Browser(address: address, inline: given["INLINE"] == "1", asks: given["ASKS"] == "1")
                        .navigationBarTitle("Some app", displayMode: .inline)
                }
                .navigationViewStyle(.stack)
            } else { Text("probe host") }
        }
    }
}

struct Browser: UIViewRepresentable {
    let address: URL
    let inline: Bool
    let asks: Bool
    func makeUIView(context: Context) -> WKWebView {
        let how = WKWebViewConfiguration()
        how.allowsInlineMediaPlayback = inline
        if asks { how.mediaTypesRequiringUserActionForPlayback = .all }
        let view = WKWebView(frame: .zero, configuration: how)
        view.load(URLRequest(url: address))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
