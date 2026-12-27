import XCTest

/// Taps through every feature the way a person would, on the real app.
final class InteractionAudit: XCTestCase {
    private var app: XCUIApplication!
    private var page: XCUIElement { app.webViews.firstMatch }

    override func setUp() {
        continueAfterFailure = false
        app = XCUIApplication()
        app.launchArguments = ["-fresh"]
        app.launch()
        XCTAssert(page.buttons["Try the sample"].waitForExistence(timeout: 20), "The first screen never appeared")
    }

    override func tearDown() { XCUIDevice.shared.orientation = .portrait }

    private func text(_ part: String) -> XCUIElement { page.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    private func button(_ part: String) -> XCUIElement { page.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", part)).firstMatch }
    /// The tabs say which one is chosen, so iOS treats them as toggles rather than plain buttons.
    private func tab(_ name: String) -> XCUIElement { page.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType IN %@", name, [XCUIElement.ElementType.button, .switch, .toggle].map(\.rawValue))).firstMatch }
    private func see(_ e: XCUIElement, _ what: String, _ seconds: Double = 5) { XCTAssert(e.waitForExistence(timeout: seconds), what) }
    private func drag(_ slider: XCUIElement, to end: Double, from start: Double = 0.05) {
        func at(_ x: Double) -> XCUICoordinate { slider.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.5)) }
        at(start).press(forDuration: 0.1, thenDragTo: at(end))
    }
    private func keep(_ name: String) { let a = XCTAttachment(screenshot: app.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func sample() { page.buttons["Try the sample"].tap(); see(text("5 stops"), "The sample trip did not load") }

    func testSearchAddsStopsInOrder() {
        let fields = page.descendants(matching: .any).matching(NSPredicate(format: "elementType IN %@", [XCUIElement.ElementType.textField, .searchField, .comboBox].map(\.rawValue)))
        let search = fields.firstMatch
        see(search, "No search field")
        for (i, city) in ["Lisbon", "Porto"].enumerated() {
            search.tap(); search.typeText(city)
            let hit = page.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS 'Portugal'", city)).firstMatch
            see(hit, "No match listed for \(city)")
            keep("search-\(city)")
            hit.tap()
            see(text("Added \(city) as stop \(i + 1)"), "\(city) was not added")
        }
        see(text("2 stops"), "The route does not say 2 stops")
        keep("search-done")
    }

    func testOpenReorderChangeAndRemoveStops() {
        sample()
        tab("Cities").tap()
        button("Porto, stop 2").tap()
        see(page.buttons["Later"], "Porto did not open")
        page.buttons["Later"].tap()
        see(button("Porto, stop 3"), "Later did not move Porto to stop 3")
        page.buttons["Earlier"].tap()
        see(button("Porto, stop 2"), "Earlier did not move Porto back")
        for way in ["Car", "Train", "Boat", "Plane"] {
            let choice = page.descendants(matching: .any).matching(NSPredicate(format: "label == %@", way)).firstMatch
            choice.tap()
        }
        keep("stop-open")
        button("Remove Porto").tap()
        see(button("Seville, stop 2"), "Removing Porto did not close the gap")
        tab("Route").tap()
        see(text("4 stops"), "The route still counts Porto")
    }

    func testClearAsksFirst() {
        sample()
        tab("Cities").tap()
        page.buttons["Clear the trip"].tap()
        page.buttons["Keep the trip"].tap()
        see(button("Seville, stop 3"), "Keep the trip lost the trip")
        page.buttons["Clear the trip"].tap()
        page.buttons["Remove every stop"].tap()
        see(page.buttons["Try the sample"], "Clearing did not return to the first screen")
    }

    func testTitleCanBeChanged() {
        sample()
        let title = page.textViews["Trip title"].firstMatch
        see(title, "No trip title field")
        title.tap(); title.typeText(" again\n")
        XCTAssert((title.value as? String ?? "").contains("again"), "The title did not change: \(String(describing: title.value))")
        keep("title")
    }

    func testTypedRouteBecomesStops() {
        button("Say your route").tap()
        see(text("Name the cities"), "The voice sheet did not open")
        keep("voice")
        let type = page.buttons["Type it instead"]
        if type.exists { type.tap() }
        let box = page.textViews.firstMatch
        box.tap(); box.typeText("Started in Lisbon, took the train to Porto, then flew to Barcelona")
        keep("voice-typing")
        button("Read").tap()
        see(text("Heard 3 stops"), "Three stops were not understood")
        keep("voice-review")
        button("Add 3 stops").tap()
        see(text("3 stops"), "The three stops were not added")
    }

    func testVideoPlaysPausesAndScrubs() {
        sample()
        tab("Video").tap()
        see(button("Pause"), "The video did not start by itself", 10)
        button("Pause").tap()
        see(button("Play"), "Pause did not pause")
        let clock = text(" / 0:35")
        let before = clock.label
        drag(page.sliders.element(boundBy: 0), to: 0.7)
        XCTAssertNotEqual(clock.label, before, "Dragging the film's slider did not move the film")
        keep("video-scrubbed")
        drag(page.sliders.element(boundBy: 1), to: 0.1, from: 0.5)
        XCTAssertFalse(clock.exists, "Dragging Clip length did not change the length")
        keep("video-length")
        page.buttons["Play from the start"].tap()
        see(button("Pause"), "Play from the start did not play")
    }

    func testExportMakesAVideo() {
        sample()
        tab("Video").tap()
        button("Export").tap()
        see(text("long, about"), "The export sheet did not open")
        page.descendants(matching: .any).matching(NSPredicate(format: "label == '720p'")).firstMatch.tap()
        page.descendants(matching: .any).matching(NSPredicate(format: "label == '24'")).firstMatch.tap()
        keep("export-settings")
        page.buttons.matching(NSPredicate(format: "label == 'Export'")).allElementsBoundByIndex.last!.tap()
        see(text("Your video is ready"), "The video never finished", 240)
        keep("export-done")
        see(page.buttons["Share video"], "Share is not offered")
        page.buttons["Share video"].tap()
        XCTAssert(app.otherElements["ActivityListView"].waitForExistence(timeout: 10) || app.navigationBars["UIActivityContentView"].exists, "The share sheet did not open")
        keep("export-share")
    }

    /// A trip made only of flights, from the first search to a saved file.
    func testFlightPathFromSearchToSavedVideo() {
        let search = page.descendants(matching: .any).matching(NSPredicate(format: "elementType IN %@", [XCUIElement.ElementType.textField, .searchField, .comboBox].map(\.rawValue))).firstMatch
        see(search, "No search field")
        for (city, land) in [("New York", "United States"), ("Reykjav", "Iceland"), ("Paris", "France"), ("Cairo", "Egypt")] {
            search.tap(); search.typeText(city)
            let hit = page.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", city, land)).firstMatch
            see(hit, "No match listed for \(city)")
            hit.tap()
            see(text("Added \(city)"), "\(city) was not added")
        }
        see(text("4 stops"), "The route does not say 4 stops")
        // iOS explains its keyboard once on a new phone. Then a tap on the map puts the keyboard away.
        let tip = app.buttons["Continue"]
        if tip.exists { tip.tap() }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.25)).tap()
        XCTAssert(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "Tapping the map did not put the keyboard away")
        sleep(3); keep("flight-route")
        tab("Cities").tap(); sleep(1); keep("flight-cities")
        tab("Video").tap()
        see(button("Pause"), "The video did not start by itself", 10)
        for i in 1...4 { sleep(5); keep("flight-film-\(i)") }
        button("Export").tap()
        see(text("long, about"), "The export sheet did not open")
        sleep(1); keep("flight-export")
        page.buttons.matching(NSPredicate(format: "label == 'Export'")).allElementsBoundByIndex.last!.tap()
        see(text("Your video is ready"), "The video never finished", 300)
        sleep(1); keep("flight-done")
        page.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Download video'")).firstMatch.tap()
        XCTAssert(app.navigationBars["FullDocumentManagerViewControllerNavigationBar"].waitForExistence(timeout: 15) || app.buttons["Save"].waitForExistence(timeout: 5), "The place to save the video did not open")
        keep("flight-save")
    }

    func testTurningThePhoneKeepsThePlace() {
        sample()
        tab("Cities").tap()
        button("Seville, stop 3").tap()
        XCUIDevice.shared.orientation = .landscapeLeft
        see(page.buttons["Later"], "Turning the phone closed the open stop")
        sleep(1); keep("landscape-cities")
        tab("Route").tap(); sleep(1); keep("landscape-route")
        tab("Video").tap(); sleep(1); keep("landscape-video")
        XCUIDevice.shared.orientation = .portrait
        see(tab("Route"), "The tabs are gone after turning back")
    }

    /// Apple's own audit: names for screen readers, touch areas, cut off text and traits.
    func testAppleAccessibilityAudit() throws {
        continueAfterFailure = true
        let kinds: XCUIAccessibilityAuditType = [.hitRegion, .sufficientElementDescription, .textClipped, .trait]
        func check(_ screen: String) throws {
            try app.performAccessibilityAudit(for: kinds) { issue in
                // Plain words are read, not pressed, so their size as a target does not matter.
                if issue.auditType == .hitRegion, issue.element?.elementType == .staticText { return true }
                XCTFail("\(screen): \(issue.compactDescription) \(issue.element?.debugDescription.split(separator: "\n").first(where: { $0.contains("0x") }) ?? "")")
                return true
            }
        }
        try check("empty")
        sample(); try check("route")
        tab("Cities").tap(); try check("cities")
        tab("Video").tap(); try check("video")
    }

    /// What was planned is still there the next time the app opens.
    func testTripIsKept() {
        app.terminate(); app.launchArguments = []; app.launch()
        if page.buttons["Try the sample"].waitForExistence(timeout: 8) { sample() }
        sleep(1)
        app.terminate(); app.launch()
        see(tab("Cities"), "The app did not reopen", 15)
        XCTAssertFalse(page.buttons["Try the sample"].exists, "The trip was lost")
    }
}
