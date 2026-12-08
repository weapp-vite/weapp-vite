import UIKit
import WebKit

private enum GameOrigin {
    static let scheme = "wevu-game"
    private static let host = "local"
    static let entry = URL(string: "\(scheme)://\(host)/index.html")!

    static func components(for url: URL?) -> URLComponents? {
        guard let url, let components = URLComponents(url: url, resolvingAgainstBaseURL: true),
              components.scheme?.lowercased() == scheme, components.host?.lowercased() == host,
              components.port == nil, components.user == nil, components.password == nil else {
            return nil
        }
        return components
    }
}

@MainActor
private final class GameSchemeHandler: NSObject, WKURLSchemeHandler {
    private let gameDirectory = Bundle.main.bundleURL.standardizedFileURL.resolvingSymlinksInPath()
        .appendingPathComponent("Game", isDirectory: true)

    #if WEVU_VERIFY
    private(set) var loadedPaths: Set<String> = []
    #endif

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let request = task.request
        guard request.httpMethod == "GET", let url = request.url,
              let components = GameOrigin.components(for: url) else {
            task.didFailWithError(URLError(.unsupportedURL))
            return
        }

        let path = components.path
        let relativePath = String(path.dropFirst())
        guard path.first == "/", !relativePath.isEmpty, !relativePath.utf8.contains(0),
              relativePath.split(separator: "/", omittingEmptySubsequences: false).allSatisfy({
                  !$0.isEmpty && $0 != "." && $0 != ".."
              }) else {
            task.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        let requestedFile = gameDirectory.appendingPathComponent(relativePath, isDirectory: false)
        let file = requestedFile.standardizedFileURL.resolvingSymlinksInPath()
        // Game 本身也不能是指向包内其他目录或包外的符号链接。
        guard file.path.hasPrefix(gameDirectory.path + "/") else {
            task.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        do {
            guard try file.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
                task.didFailWithError(URLError(.noPermissionsToReadFile))
                return
            }
            let data = try Data(contentsOf: file, options: .mappedIfSafe)
            let headers = [
                "Content-Type": Self.contentType(for: requestedFile.pathExtension),
                "Content-Length": String(data.count),
                "Content-Security-Policy": "default-src wevu-game://local; style-src wevu-game://local 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-src 'none'",
            ]
            guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: headers) else {
                task.didFailWithError(URLError(.badServerResponse))
                return
            }
            task.didReceive(response)
            task.didReceive(data)
            #if WEVU_VERIFY
            loadedPaths.insert(relativePath)
            #endif
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {
        // 包内文件同步读取；没有需要取消的异步工作。
    }

    private static func contentType(for fileExtension: String) -> String {
        switch fileExtension.lowercased() {
        case "html": return "text/html; charset=utf-8"
        case "js", "mjs": return "text/javascript; charset=utf-8"
        case "json": return "application/json"
        case "png": return "image/png"
        case "ttf": return "font/ttf"
        case "css": return "text/css; charset=utf-8"
        default: return "application/octet-stream"
        }
    }
}

private final class GameViewController: UIViewController, WKNavigationDelegate {
    private let schemeHandler = GameSchemeHandler()
    #if WEVU_VERIFY
    private var primaryNavigation: WKNavigation?
    #endif

    override func viewDidLoad() {
        #if WEVU_VERIFY
        reportGameVerification("WEVU_IOS_PHASE scene attached")
        #endif
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.setURLSchemeHandler(schemeHandler, forURLScheme: GameOrigin.scheme)

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        let safeArea = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safeArea.topAnchor),
            webView.bottomAnchor.constraint(equalTo: safeArea.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: safeArea.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safeArea.trailingAnchor),
        ])

        let navigation = webView.load(URLRequest(url: GameOrigin.entry))
        #if WEVU_VERIFY
        primaryNavigation = navigation
        #endif
        if navigation == nil {
            showFailure("The bundled page did not begin loading.", in: webView)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard action.targetFrame != nil, GameOrigin.components(for: action.request.url) != nil else {
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    #if WEVU_VERIFY
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reportGameVerification("WEVU_IOS_PHASE local page loaded")
        guard let primaryNavigation, navigation === primaryNavigation else { return }
        self.primaryNavigation = nil
        runGameVerification(webView, loadedPaths: { [schemeHandler] in schemeHandler.loadedPaths })
    }
    #endif

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        reportNavigationFailure(error, in: webView)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        reportNavigationFailure(error, in: webView)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        showFailure("The web content process quit unexpectedly.", in: webView)
    }

    private func reportNavigationFailure(_ error: Error, in webView: WKWebView) {
        if (error as? URLError)?.code != .cancelled {
            showFailure(error.localizedDescription, in: webView)
        }
    }

    private func showFailure(_ detail: String, in webView: WKWebView) {
        guard !webView.isHidden else { return }
        webView.isHidden = true

        let message = UILabel()
        message.text = "Could not load Dungeon.\n\(detail)"
        message.numberOfLines = 0
        message.textAlignment = .center
        message.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(message)
        NSLayoutConstraint.activate([
            message.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            message.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            message.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
        ])

        #if WEVU_VERIFY
        reportGameVerification("WEVU_VERIFY_FAIL: \(detail)")
        #endif
    }
}

final class AppDelegate: UIResponder, UIApplicationDelegate {}

@objc(DungeonSceneDelegate)
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = GameViewController()
        self.window = window
        window.makeKeyAndVisible()
    }
}

UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AppDelegate.self))
