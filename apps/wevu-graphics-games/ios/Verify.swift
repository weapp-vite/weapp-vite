import Foundation
import WebKit

@MainActor
func reportGameVerification(_ line: String) {
    let data = Data((line + "\n").utf8)
    let url = URL.cachesDirectory.appendingPathComponent("wevu-game-verification.log")
    do {
        if FileManager.default.fileExists(atPath: url.path) {
            let file = try FileHandle(forWritingTo: url)
            defer { try? file.close() }
            try file.seekToEnd()
            try file.write(contentsOf: data)
        } else {
            try data.write(to: url, options: .atomic)
        }
    } catch {
        FileHandle.standardError.write(Data("Could not record iOS verification: \(error)\n".utf8))
    }
}

@MainActor
private final class GameProgress: NSObject, WKScriptMessageHandler {
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let state = message.body as? String,
              state == "await-background" || state == "observed-background" else { return }
        reportGameVerification("WEVU_IOS_STEP \(state)")
    }
}

@MainActor
func runGameVerification(_ webView: WKWebView, loadedPaths: @escaping () -> Set<String>) {
    Task { @MainActor in
        let controller = webView.configuration.userContentController
        do {
            guard let fixture = Bundle.main.url(forResource: "verify-journey", withExtension: "json") else {
                throw CocoaError(.fileNoSuchFile)
            }
            let journey = try JSONSerialization.jsonObject(with: Data(contentsOf: fixture))
            let restoreScore = CommandLine.arguments.contains("--wevu-verify-restored-score")
            let code = """
                const { default: verify } = await import(new URL('verify-game.mjs', document.baseURI).href);
                return await verify(journey, restoreScore);
                """
            controller.add(GameProgress(), name: "wevuGameProgress")
            defer { controller.removeScriptMessageHandler(forName: "wevuGameProgress") }
            let value = try await webView.callAsyncJavaScript(
                code, arguments: ["journey": journey, "restoreScore": restoreScore], contentWorld: .page
            )
            if restoreScore, value as? Bool == true {
                reportGameVerification("WEVU_IOS_RESTORE_PASS: saved best score is visible after restarting the app process")
                return
            }
            let expected: Set<String> = ["assets/torch.json", "assets/torch.png", "assets/ember-digits.ttf"]
            let missing = expected.subtracting(loadedPaths())
            if value as? Bool == true, missing.isEmpty {
                reportGameVerification("WEVU_IOS_PASS: local atlas, sprite and font; paused, won, restarted, and won again")
            } else {
                reportGameVerification("WEVU_IOS_FAIL: missing local assets \(missing.sorted()) or incomplete journey")
            }
        } catch {
            reportGameVerification("WEVU_IOS_FAIL: \(error)")
        }
    }
}
