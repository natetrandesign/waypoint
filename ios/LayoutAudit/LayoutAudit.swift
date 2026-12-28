import WebKit
import XCTest
@testable import Waypoint

/// Measures the real screens on the device: type sizes, the eight point grid, edges, touch targets, safe areas and contrast.
@MainActor
final class LayoutAudit: XCTestCase {
    private var web: WKWebView!

    private struct Words: Decodable { let text: String; let size: Double; let bold: Bool; let color: [Double]; let x, y, w, h: Double }
    private struct Measured: Decodable { let sizes: [String]; let problems: [String]; let words: [Words] }

    override func setUp() async throws {
        let controller = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { ($0.delegate as? SceneDelegate)?.window?.rootViewController as? WebViewController }.first)
        web = controller.webView
        try await wait("document.querySelector('.topbar')")
        try await js("localStorage.clear(); location.reload()")
        try await Task.sleep(for: .seconds(1))
        try await wait("document.querySelector('.empty')")
        try await Task.sleep(for: .seconds(3))
    }

    override func tearDown() async throws { web.window?.windowScene?.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait)) }

    func testEveryScreen() async throws {
        try XCTSkipIf(web.bounds.width > 900, "This screen gets the laptop layout")
        let secure = try await web.evaluateJavaScript("[isSecureContext, 'VideoEncoder' in window, 'share' in navigator, 'webkitSpeechRecognition' in window].join()")
        print("AUDIT browser: secure, encoder, share, speech =", secure ?? "nil")
        try await audit("empty")
        try await press("Map"); try await audit("map-empty"); try await press("Search for a city")
        try await press("Say your route"); try await audit("voice"); try await press("Cancel")
        try await press("Try the sample"); try await Task.sleep(for: .seconds(2)); try await audit("map")
        try await tapMap(); try await audit("map-offer"); try await press("Add as stop"); try await Task.sleep(for: .seconds(2)); try await audit("map-added")
        try await press("Keep adding"); try await js("[...document.querySelectorAll('.station-button')].at(-1).click()"); try await press("Cities"); try await js("document.querySelector('.open-stop-tools .icon-button').click()"); try await press("Map")
        try await press("Cities"); try await audit("cities")
        try await js("[...document.querySelectorAll('.station-button')].at(-1).click()"); try await audit("last-stop")
        try await press("Clear"); try await audit("clear"); try await press("Keep the trip")
        try await press("Share")
        for part in [0.03, 0.3, 0.6, 0.98] {
            try await js("const e=document.querySelector('.transport input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,String(e.max*\(part)));e.dispatchEvent(new Event('input',{bubbles:true}))")
            try await audit("video-\(Int(part * 100))")
        }
        try await press("Show controls"); try await audit("video-controls"); try await press("Hide controls")
        try await press("Export video"); try await audit("export"); try await press("Not now")
        for shape in ["Story", "Square"] { try await photo(shape); try await audit("photo-\(shape)") }
    }

    func testSideways() async throws {
        try XCTSkipIf(UIDevice.current.userInterfaceIdiom == .pad, "An iPad on its side gets the laptop layout")
        let scene = try XCTUnwrap(web.window?.windowScene)
        scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscapeRight))
        try await wait("innerWidth > innerHeight")
        try await audit("side-empty")
        try await press("Try the sample"); try await Task.sleep(for: .seconds(2)); try await audit("side-map")
        try await tapMap(); try await audit("side-map-offer"); try await press("Not now")
        try await press("Cities"); try await audit("side-cities")
        try await press("Share"); try await Task.sleep(for: .seconds(3)); try await audit("side-video")
        try await press("Export video"); try await audit("side-export"); try await press("Not now")
        try await photo("Story"); try await audit("side-photo")
        scene.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait))
        try await wait("innerWidth < innerHeight")
    }

    func testLaptopLayout() async throws {
        try XCTSkipUnless(web.bounds.width > 900 && web.bounds.height > 500, "Needs a 13 inch iPad")
        try await audit("wide-empty")
        try await press("Try the sample"); try await Task.sleep(for: .seconds(3)); try await audit("wide-trip")
        try await js("[...document.querySelectorAll('.station-button')].at(-1).click()"); try await audit("wide-last-stop")
        try await press("Export video"); try await audit("wide-export"); try await press("Not now")
        try await press("Export photo"); try await wait("document.querySelector('.photo img')"); try await audit("wide-photo"); try await press("Not now")
    }

    private func audit(_ name: String) async throws {
        try await Task.sleep(for: .milliseconds(700))
        attach(shot(), name)
        let source = try String(contentsOf: XCTUnwrap(Bundle(for: Self.self).url(forResource: "measure", withExtension: "js")), encoding: .utf8)
        let raw = try await web.callAsyncJavaScript(source, contentWorld: .page)
        let measured = try JSONDecoder().decode(Measured.self, from: Data(XCTUnwrap(raw as? String).utf8))
        for problem in measured.problems { XCTFail("\(name): \(problem)") }
        let extra = Set(measured.sizes).subtracting(["14px", "16px", "20px", "32px"])
        XCTAssert(extra.isEmpty, "\(name): type sizes off the scale \(extra)")

        // Contrast is read from the pixels behind the words, with the words taken away and their shadows left.
        try await js("const s=document.createElement('style');s.id='audit';s.textContent='*,::placeholder{color:transparent!important;caret-color:transparent!important;transition:none!important}svg,::placeholder{opacity:0!important}';document.head.append(s)")
        try await Task.sleep(for: .milliseconds(UIDevice.current.userInterfaceIdiom == .pad ? 1500 : 400))
        let pixels = try Pixels(shot())
        try await js("document.getElementById('audit').remove()")
        XCTAssertGreaterThan(pixels.shades, 40, "\(name): the picture behind the panels is blank")
        var worst = (ratio: 99.0, text: "")
        for w in measured.words {
            let ratio = pixels.contrast(of: w.color, x: w.x, y: w.y, w: w.w, h: w.h)
            if ratio < worst.ratio { worst = (ratio, w.text) }
            // WCAG counts 24 px, or bold from 18.66 px, as large.
            let floor = w.size >= 24 || (w.bold && w.size >= 18.66) ? 3.0 : 4.5
            if ratio < floor { XCTFail("\(name): \"\(w.text)\" contrast \(String(format: "%.1f", ratio)), needs \(floor)") }
        }
        print("AUDIT \(name): \(measured.words.count) texts, sizes \(measured.sizes), lowest contrast \(String(format: "%.1f", worst.ratio)) \"\(worst.text)\"")
    }

    private func js(_ source: String) async throws { _ = try await web.callAsyncJavaScript(source, contentWorld: .page) }
    private func press(_ label: String) async throws {
        let found = try await web.callAsyncJavaScript("const r=document.querySelector('dialog[open]')||document;const b=[...r.querySelectorAll('button')].find(b=>b.checkVisibility({visibilityProperty:true})&&(b.ariaLabel||b.textContent.trim()).startsWith(l));b?.click();return !!b", arguments: ["l": label], contentWorld: .page)
        XCTAssertEqual(found as? Bool, true, "No button \(label)")
        try await Task.sleep(for: .milliseconds(300))
    }
    /// On Share, changes to the photo and one of its shapes, and waits for it to be made.
    private func photo(_ shape: String) async throws {
        for label in ["Photo", shape] {
            try await js("[...document.querySelectorAll('.segment')].find(s=>s.textContent.trim()==='\(label)').click()")
            try await Task.sleep(for: .milliseconds(300))
        }
        try await wait("document.querySelector('.photo img')")
    }
    /// Taps about on the map until a city that can be added is offered.
    private func tapMap() async throws {
        try await js("""
        Element.prototype.setPointerCapture = () => {}
        const el = document.querySelector('.preview-frame')
        for (const [x, y] of [[.5,.4],[.6,.35],[.45,.46],[.65,.45],[.75,.3],[.35,.3],[.8,.4],[.7,.6]]) {
          for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, { pointerId: 7, clientX: x * innerWidth, clientY: y * innerHeight, bubbles: true }))
          el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
          await new Promise(r => setTimeout(r, 400))
          if (document.querySelector('.map-actions .button-primary')) return
        }
        """)
        try await wait("document.querySelector('.map-actions .button-primary')")
    }
    private func wait(_ expression: String) async throws {
        for _ in 0..<60 {
            if try await web.evaluateJavaScript("!!(\(expression))") as? Bool == true { return }
            try await Task.sleep(for: .milliseconds(250))
        }
        XCTFail("Never appeared: \(expression)")
    }
    private func shot() -> UIImage {
        let format = UIGraphicsImageRendererFormat(); format.scale = 2
        return UIGraphicsImageRenderer(bounds: web.bounds, format: format).image { _ in web.drawHierarchy(in: web.bounds, afterScreenUpdates: true) }
    }
    private func attach(_ image: UIImage, _ name: String) {
        let a = XCTAttachment(image: image); a.name = name; a.lifetime = .keepAlways; add(a)
    }
}

private struct Pixels {
    let width, height: Int, scale: Double
    var bytes: [UInt8]
    init(_ image: UIImage) throws {
        let cg = try XCTUnwrap(image.cgImage)
        width = cg.width; height = cg.height; scale = image.scale
        bytes = [UInt8](repeating: 0, count: width * height * 4)
        let context = try XCTUnwrap(CGContext(data: &bytes, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        context.draw(cg, in: CGRect(x: 0, y: 0, width: width, height: height))
    }
    /// How many different colours show, sampled across the screen. A blank map leaves only the panels.
    var shades: Int { Set(stride(from: 0, to: width * height, by: 397).map { Int(bytes[$0 * 4]) << 16 | Int(bytes[$0 * 4 + 1]) << 8 | Int(bytes[$0 * 4 + 2]) }).count }
    private func light(_ r: Double, _ g: Double, _ b: Double) -> Double {
        func f(_ v: Double) -> Double { let c = v / 255; return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    /// The contrast that all but the worst hundredth of the pixels behind the words reach. One town light behind a letter does not hide it.
    func contrast(of color: [Double], x: Double, y: Double, w: Double, h: Double) -> Double {
        let ink = light(color[0], color[1], color[2])
        var ratios: [Double] = []
        for py in max(0, Int(y * scale))..<max(max(0, Int(y * scale)), min(height, Int((y + h) * scale))) {
            for px in max(0, Int(x * scale))..<max(max(0, Int(x * scale)), min(width, Int((x + w) * scale))) {
                let i = (py * width + px) * 4
                let back = light(Double(bytes[i]), Double(bytes[i + 1]), Double(bytes[i + 2]))
                ratios.append((max(ink, back) + 0.05) / (min(ink, back) + 0.05))
            }
        }
        guard !ratios.isEmpty else { return 99 }
        ratios.sort()
        return ratios[ratios.count / 100]
    }
}
