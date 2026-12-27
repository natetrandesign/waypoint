import UniformTypeIdentifiers
import WebKit

/// Serves the built web app straight from the bundle.
final class BundledSite: NSObject, WKURLSchemeHandler {
    static let scheme = "waypoint"
    static let home = URL(string: "waypoint://app/index.html")!

    private let root = Bundle.main.bundleURL.appendingPathComponent("dist").standardizedFileURL

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return task.didFailWithError(URLError(.badURL)) }
        let file = root.appendingPathComponent(url.path == "/" ? "index.html" : url.path).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/") else { return task.didFailWithError(URLError(.noPermissionsToReadFile)) }
        do {
            let data = try Data(contentsOf: file)
            // Modules only run when they are served as JavaScript.
            let type = file.pathExtension == "js" ? "text/javascript" : UTType(filenameExtension: file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
            let headers = ["Content-Type": type, "Content-Length": String(data.count)]
            task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
