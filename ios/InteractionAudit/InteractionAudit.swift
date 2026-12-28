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
        see(button("Porto, stop 2"), "Porto is not in the list")
        search.typeText("\n")
        XCTAssert(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "Return did not put the keyboard away")
        tab("Map").tap()
        see(text("2 stops"), "The route does not say 2 stops")
        XCTAssertFalse(search.isHittable, "Map still has a search field")
        keep("search-done")
    }

    /// With nothing on the map, its one button leads to the search field with the keyboard up.
    func testEmptyRouteLeadsToCities() {
        tab("Map").tap()
        see(text("No route yet"), "Map has nothing to say when it is empty")
        keep("route-empty")
        button("Search for a city").tap()
        see(page.buttons["Try the sample"], "Search for a city did not open Cities")
        XCTAssert(app.keyboards.firstMatch.waitForExistence(timeout: 5), "The search field is not ready to type in")
        keep("add-cities")
    }

    /// Taps about on the map until a city that can be added is offered. Where one lies depends on the phone.
    private func tapACity() -> String {
        for (x, y) in [(0.5, 0.4), (0.6, 0.35), (0.45, 0.46), (0.65, 0.45), (0.75, 0.3), (0.35, 0.3), (0.8, 0.4), (0.55, 0.25)] {
            app.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)).tap()
            if button("Add as stop").waitForExistence(timeout: 1.5) { return page.otherElements.matching(NSPredicate(format: "label != ''")).containing(.button, identifier: button("Add as stop").label).allElementsBoundByIndex.last?.label ?? "" }
        }
        XCTFail("Tapping the map never offered a city")
        return ""
    }

    func testTappingTheMapAddsACity() {
        sample()
        let city = tapACity()
        XCTAssertFalse(city.isEmpty, "The city that was tapped has no name")
        sleep(1); keep("map-offer")
        button("Not now").tap()
        XCTAssert(button("Add as stop").waitForNonExistence(timeout: 3), "Not now did not put the city away")
        see(text("5 stops"), "Looking at a city added it")
        let again = tapACity()
        button("Add as stop 6").tap()
        see(text("added to Cities"), "Nothing said that the city was added")
        see(text("6 stops"), "The city was not added")
        sleep(2); keep("map-added")
        button("Open Cities").tap()
        see(button("\(again), stop 6"), "\(again) is not the last stop in Cities")
        see(text("From Lisbon"), "The new stop is not open")
        page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Boat'")).firstMatch.tap()
        sleep(1); keep("map-cities")
        page.buttons["Earlier"].tap()
        see(button("\(again), stop 5"), "The new stop did not move earlier")
    }

    /// The panel opens where a finger may still be. The tap that opened it must not also press one of its buttons.
    func testATapOnTheMapPressesNothingElse() {
        sample()
        XCUIDevice.shared.orientation = .landscapeLeft
        defer { XCUIDevice.shared.orientation = .portrait }
        sleep(2)
        _ = tapACity()
        for name in ["Not now", "Add as stop"] {
            if !button("Add as stop").exists { _ = tapACity() }
            let spot = button(name).frame
            button("Not now").tap()
            XCTAssert(button("Add as stop").waitForNonExistence(timeout: 3), "Not now did not put the city away")
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: spot.midX, dy: spot.midY)).tap()
            sleep(1)
            XCTAssert(button("Not now").exists || text("No city there").exists, "A tap where \(name) would open also pressed it")
            XCTAssertFalse(text("added to Cities").exists, "A single tap added a city")
        }
        keep("map-side-tap")
    }

    func testTripCanStartFromTheMap() {
        tab("Map").tap(); sleep(1)
        for stop in 1...2 {
            _ = tapACity()
            button("Add as stop \(stop)").tap()
            see(text("added to Cities"), "Stop \(stop) was not added")
            sleep(2); keep("map-start-\(stop)")
            button("Keep adding").tap(); sleep(1)
        }
        tab("Share").tap()
        see(button("Export video"), "Two cities from the map did not make a trip")
        XCTAssert(button("Export video").isEnabled, "Two cities from the map cannot be exported")
    }

    func testMapMovesUnderTheFingers() {
        sample(); sleep(2)
        XCTAssertFalse(button("Whole trip").exists, "The map says it was moved before it was")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.3)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.6)))
        see(button("Whole trip"), "Dragging did not move the map")
        XCTAssertFalse(button("Add as stop").exists, "A drag was taken for a tap")
        sleep(1); keep("map-dragged")
        page.pinch(withScale: 2, velocity: 2)
        sleep(1); keep("map-pinched")
        button("Whole trip").tap()
        XCTAssert(button("Whole trip").waitForNonExistence(timeout: 3), "Whole trip did not frame the route")
        sleep(1); keep("map-home")
    }

    func testExportMakesAPhoto() {
        sample()
        XCTAssertFalse(button("Export photo").exists, "Map still offers an export")
        tab("Share").tap()
        page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Photo'")).firstMatch.tap()
        see(page.images.matching(NSPredicate(format: "label BEGINSWITH 'Map of Around Iberia'")).firstMatch, "The photo was never made", 20)
        keep("photo-story")
        page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Square'")).firstMatch.tap()
        see(page.images.matching(NSPredicate(format: "label BEGINSWITH 'Map of Around Iberia'")).firstMatch, "The square photo was never made", 20)
        sleep(1); keep("photo-square")
        button("Export photo").tap()
        XCTAssert(app.otherElements["ActivityListView"].waitForExistence(timeout: 10) || app.navigationBars["UIActivityContentView"].exists, "The share sheet did not open")
        keep("photo-share")
        XCTAssert(app.cells["Save Image"].waitForExistence(timeout: 5) || app.buttons["Save Image"].exists, "Photos is not offered as a place to save")
    }

    /// The film waits while the photo is looked at, and is there again after.
    func testShareChangesBetweenVideoAndPhoto() {
        sample()
        tab("Share").tap()
        see(button("Show controls"), "Share did not open on the video", 10)
        let choice = { (name: String) in self.page.descendants(matching: .any).matching(NSPredicate(format: "label == %@", name)).firstMatch }
        choice("Photo").tap()
        see(button("Export photo"), "Photo does not offer Export photo")
        XCTAssertFalse(button("Show controls").exists, "The film's controls are still there with the photo")
        choice("Video").tap()
        see(button("Show controls"), "The film did not come back", 10)
        see(button("Export video"), "Video does not offer Export video")
        choice("Photo").tap()
        tab("Map").tap(); tab("Share").tap()
        see(button("Export photo"), "Share forgot that the photo was chosen")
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
        tab("Map").tap()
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
        tab("Cities").tap()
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
        tab("Share").tap()
        see(button("Show controls"), "The film did not open", 10)
        sleep(3); keep("video-full")
        XCTAssertFalse(button("Pause").exists, "The controls are up before anyone asked for them")
        button("Show controls").tap()
        see(button("Pause"), "The video did not start by itself, or a tap did not bring its controls")
        sleep(1); keep("video-controls")
        button("Pause").tap()
        see(button("Play"), "Pause did not pause")
        let clock = page.staticTexts.matching(NSPredicate(format: "label MATCHES '\\s*0:[0-9]{2}\\s*'")).firstMatch
        let length = text("0:35")
        let before = clock.label
        // A drag has to start on the thumb, which has moved on with the film.
        let played = Double(before.trimmingCharacters(in: .whitespaces).split(separator: ":").last ?? "") ?? 0
        drag(page.sliders.element(boundBy: 0), to: 0.7, from: 0.03 + played / 35 * 0.94)
        XCTAssertNotEqual(clock.label, before, "Dragging the film's slider did not move the film")
        keep("video-scrubbed")
        drag(page.sliders.element(boundBy: 1), to: 0.1, from: 0.5)
        XCTAssertFalse(length.exists, "Dragging Length did not change the length")
        keep("video-length")
        drag(page.sliders.element(boundBy: 0), to: 1, from: 0.7)
        button("Play").tap()
        see(button("Pause"), "Play did nothing once the film had ended")
        XCTAssert(["0:00", "0:01", "0:02", "0:03"].contains(clock.label.trimmingCharacters(in: .whitespaces)), "Play did not go back to the start: \(clock.label)")
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.35)).tap()
        XCTAssert(button("Pause").waitForNonExistence(timeout: 5), "A tap on the film did not put the controls away")
        see(button("Show controls"), "The controls cannot be brought back")
    }

    /// The title is chosen where the video is made: any words, or none.
    func testShareTitleCanBeChangedOrLeftOff() {
        sample()
        tab("Share").tap()
        see(button("Show controls"), "The film did not open", 10)
        button("Show controls").tap()
        let title = page.textFields["Title"].firstMatch
        see(title, "Share has no title field")
        XCTAssertEqual(title.value as? String, "Around Iberia")
        // After the last word, where a finger goes to add to a title.
        title.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap(); title.typeText(" again"); sleep(2)
        XCTAssertLessThan(title.frame.maxY, app.keyboards.firstMatch.frame.minY, "The keyboard covers the title")
        see(button("Play"), "The film did not hold still for its title")
        keep("title-typing")
        title.typeText("\n"); sleep(2); keep("title-typed")
        XCTAssertEqual(title.value as? String, "Around Iberia again")
        let show = page.switches["Show title"].firstMatch
        show.tap(); sleep(2); keep("title-off")
        XCTAssertFalse(title.isEnabled, "A title that is off can still be typed in")
        page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Photo'")).firstMatch.tap()
        see(page.images.matching(NSPredicate(format: "label BEGINSWITH 'Map of'")).firstMatch, "The photo was never made", 20)
        sleep(1); keep("title-off-photo")
        page.switches["Show title"].firstMatch.tap(); sleep(3); keep("title-on-photo")
        XCTAssertEqual(page.textFields["Title"].firstMatch.value as? String, "Around Iberia again", "Turning the title off lost its words")
    }

    func testExportMakesAVideo() {
        sample()
        tab("Share").tap()
        button("Export video").tap()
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
        see(button("Cairo, stop 4"), "Cairo is not in the list")
        // iOS explains its keyboard once on a new phone. Then a tap on the map puts the keyboard away.
        let tip = app.buttons["Continue"]
        if tip.exists { tip.tap() }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.7, dy: 0.08)).tap()
        XCTAssert(app.keyboards.firstMatch.waitForNonExistence(timeout: 5), "Tapping the map did not put the keyboard away")
        keep("flight-cities")
        tab("Map").tap()
        see(text("4 stops"), "The route does not say 4 stops")
        sleep(3); keep("flight-route")
        tab("Share").tap()
        see(button("Show controls"), "The film did not open", 10)
        for i in 1...4 { sleep(5); keep("flight-film-\(i)") }
        button("Export video").tap()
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
        tab("Map").tap(); sleep(1); keep("landscape-route")
        tab("Share").tap(); sleep(1); keep("landscape-video")
        XCUIDevice.shared.orientation = .portrait
        see(tab("Map"), "The tabs are gone after turning back")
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
        sample(); try check("map")
        _ = tapACity(); try check("map-offer")
        button("Add as stop").tap(); see(text("added to Cities"), "Not added"); try check("map-added")
        tab("Cities").tap(); try check("cities")
        tab("Share").tap(); try check("video")
        button("Show controls").tap(); sleep(1); try check("video-controls")
        page.descendants(matching: .any).matching(NSPredicate(format: "label == 'Photo'")).firstMatch.tap()
        see(page.images.matching(NSPredicate(format: "label BEGINSWITH 'Map of'")).firstMatch, "The photo was never made", 20); try check("photo")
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
