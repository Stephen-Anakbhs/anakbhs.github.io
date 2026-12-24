import UIKit
import XCTest

// Real touches on the site in Mobile Safari, photographed as the whole screen. Pages after the first are opened by the page
// itself (probe/beacon.js asks the log server where to go), so everything happens in one tab; what the page has on it is in
// the same log.
final class Drive: XCTestCase {
    var safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    let log = "http://127.0.0.1:8123"
    var started = false
    var web: XCUIElement { safari.webViews.firstMatch }

    @discardableResult
    func get(_ path: String) -> Data? {
        guard let url = URL(string: log + path) else { return nil }
        return try? Data(contentsOf: url)
    }
    func encoded(_ text: String) -> String { text.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? text }
    func note(_ text: String) { print("STEP", text); get("/log?" + encoded("STEP " + text)) }
    func run(_ js: String, wait seconds: UInt32 = 3) { get("/run?" + encoded(js)); sleep(seconds) }

    func shot(_ name: String) {
        let picture = XCUIScreen.main.screenshot()
        let data = picture.image.jpegData(compressionQuality: 0.85) ?? picture.pngRepresentation
        if let url = URL(string: "\(log)/shot?\(encoded(name))") {
            var request = URLRequest(url: url)
            request.httpMethod = "POST"
            request.httpBody = data
            let done = expectation(description: "upload \(name)")
            URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
            wait(for: [done], timeout: 20)
        }
        note("shot \(name)")
    }

    func open(_ full: String) {
        note("open \(full)")
        if started { get("/go?" + encoded(full)); return }
        if #available(iOS 16.4, *) { XCUIDevice.shared.system.open(URL(string: full)!) } else { get("/openurl?" + encoded(full)); sleep(6); safari.activate() }
        started = true
    }

    func drag(_ from: CGFloat, _ to: CGFloat, speed: CGFloat = 1500, at x: CGFloat = 0.5) {
        let start = safari.coordinate(withNormalizedOffset: CGVector(dx: x, dy: from))
        let end = safari.coordinate(withNormalizedOffset: CGVector(dx: x, dy: to))
        start.press(forDuration: 0.02, thenDragTo: end, withVelocity: XCUIGestureVelocity(rawValue: speed), thenHoldForDuration: 0)
    }

    /// Taps the first element whose label starts with `prefix`, first scrolling it clear of the bars.
    @discardableResult
    func tap(_ prefix: String, wait seconds: UInt32 = 5, scrollTries: Int = 3) -> Bool {
        let element = web.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        guard element.waitForExistence(timeout: 8) else { note("missing \(prefix)"); return false }
        let window = safari.windows.firstMatch.frame
        let band = window.insetBy(dx: 0, dy: min(110, window.height / 4))
        var tries = 0
        while tries < scrollTries && !band.contains(CGPoint(x: element.frame.midX, y: element.frame.midY)) {
            let below = element.frame.midY > band.maxY
            drag(below ? 0.7 : 0.35, below ? 0.45 : 0.6, speed: 500)
            sleep(2)
            tries += 1
        }
        note("tap \(element.label.prefix(70)) at \(element.frame)")
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        sleep(seconds)
        return true
    }

    struct Case: Decodable { let name: String; let url: String; let ms: Int }

    /// The same site in an app's own browser: one that plays films only over the whole screen, one that wants a touch first, one
    /// that plays them as Safari does. A film must never take the screen, and every press must do what it does in Safari.
    func inApp(_ page: String) {
        for (name, inline, asks) in [("fills", "0", "0"), ("fills-asks", "0", "1"), ("asks", "1", "1"), ("plain", "1", "0")] {
            safari = XCUIApplication()
            safari.launchEnvironment = ["PAGE": page + "?scene=glacier", "INLINE": inline, "ASKS": asks]
            note("APP \(name)"); safari.launch(); started = true
            for _ in 0..<5 { safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).tap(); usleep(300_000) } // while it loads
            shot("a-\(name)-1-early"); sleep(6); shot("a-\(name)-2-cover")
            safari.coordinate(withNormalizedOffset: CGVector(dx: 0.4, dy: 0.45)).tap(); sleep(3); shot("a-\(name)-3-cover-touched")
            run("'plays in the page: ' + document.createElement('video').webkitSupportsPresentationMode('inline') + ', given up: ' + rgCover.fallback + ', drawn by hand: ' + Boolean(document.querySelector('.hero-fallback[data-media-ready=\"true\"]')) + ', full screen: ' + [...document.querySelectorAll('video')].some((v) => v.webkitDisplayingFullscreen)", wait: 1)
            drag(0.78, 0.3); sleep(5); shot("a-\(name)-4-about")
            run("location.hash = '#projects'", wait: 5); safari.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)).tap(); sleep(4); shot("a-\(name)-5-projects")
            run("location.hash = '#publications'", wait: 5); if tap("Enlarge image: ", wait: 4) { shot("a-\(name)-6-lightbox"); run("document.querySelector('dialog[open] button[aria-label^=Close]')?.click()") }
            run("location.hash = '#home'", wait: 6); shot("a-\(name)-7-cover-again")
            run("'full screen: ' + [...document.querySelectorAll('video')].some((v) => v.webkitDisplayingFullscreen) + ', view ' + document.documentElement.dataset.view", wait: 1)
            safari.terminate(); sleep(2)
        }
    }

    /// This site slow and the second server quick: everything comes from there. Do the films play?
    /// Figures are on their way when Projects is opened. When does each film move, and from which server?
    func busy(_ one: Case) {
        let films = "'FILMS server ' + window.rgServer + ' better ' + window.rgBetter + ' ' + [...document.querySelectorAll('.showcase-card .transparent-video')].map((e) => { const v = e.querySelector('video'); return (v.currentSrc.match(/:([0-9]+)[/]/) || [])[1] + ' ' + v.currentSrc.split('/').pop().slice(0, 10) + ' playing ' + e.dataset.playing + ' t ' + v.currentTime.toFixed(1) + ' r' + v.readyState; }).join(' | ')"
        note("CASE \(one.name)")
        open(one.url); sleep(12); shot("\(one.name)-1-cover")
        run("location.hash = '#publications'", wait: 5); shot("\(one.name)-2-publications")
        run("location.hash = '#projects'", wait: 2)
        for index in 0..<3 {
            for _ in 0..<4 { run(films, wait: 2) }
            shot("\(one.name)-3-film-\(index)")
            if index < 2 { run("document.querySelectorAll('.showcase-card .transparent-video')[\(index + 1)].scrollIntoView({ block: 'center', behavior: 'instant' })", wait: 1) }
        }
        run(films, wait: 1)
    }

    /// The cover and the content drawn larger with two fingers, and small again: what does the page hear, and is it as before?
    func pinch(_ url: String, _ name: String, _ small: Double) {
        let state = "'scale ' + visualViewport.scale.toFixed(2) + ' window ' + innerWidth + 'x' + innerHeight + ' of ' + document.documentElement.clientWidth + ' vv ' + Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height) + ' visible ' + document.documentElement.style.getPropertyValue('--visible-height') + ' view ' + document.documentElement.dataset.view + ' y ' + Math.round(scrollY) + ' title ' + Math.round(document.querySelector('.hero h1').getBoundingClientRect().top) + ' arrow ' + Math.round(document.querySelector('.scroll-cue').getBoundingClientRect().top)"
        note("PINCH \(name)"); open(url); sleep(10)
        run("(() => { let last = 0; const say = (what) => { const now = performance.now(); if (/scroll|move/.test(what) && now - last < 200) return; last = now; fetch('http://127.0.0.1:8123/log?' + encodeURIComponent('HEARD ' + Math.round(now) + ' ' + what + ' scale ' + visualViewport.scale.toFixed(2) + ' window ' + innerWidth + 'x' + innerHeight), { mode: 'no-cors' }).catch(() => {}); }; addEventListener('resize', () => say('resize')); visualViewport.addEventListener('resize', () => say('vv-resize')); visualViewport.addEventListener('scroll', () => say('vv-scroll')); for (const type of ['touchstart', 'touchend', 'touchcancel', 'gesturestart', 'gestureend', 'scrollend']) addEventListener(type, () => say(type), { passive: true, capture: true }); return 'listening'; })()", wait: 1)
        run(state, wait: 1)
        for place in ["cover", "content"] {
            if place == "content" { run("location.hash = '#about'", wait: 5); run(state, wait: 1) }
            // (Safari's own view of all tabs, which two fingers together open on newer iPhones once the page is whole, has no page in it.)
            note("two fingers apart"); (web.exists ? web : safari).pinch(withScale: 2, velocity: 2); sleep(2); run(state, wait: 1)
            note("one finger moves"); drag(0.6, 0.45, speed: 400); sleep(2); run(state, wait: 1); shot("p-\(name)-\(place)-1-large")
            if small > 0 { note("two fingers together"); (web.exists ? web : safari).pinch(withScale: small, velocity: -2) } else { note("two taps"); (web.exists ? web : safari).doubleTap() }
            for _ in 0..<4 { sleep(1); run(state, wait: 0) }
            shot("p-\(name)-\(place)-2-small")
            if place == "cover" { note("one finger up"); drag(0.78, 0.3) } else { note("one finger down"); drag(0.35, 0.85, speed: 1200) }
            sleep(5); run(state, wait: 1); shot("p-\(name)-\(place)-3-after")
        }
    }

    /// The site drawn larger by Safari's own page menu, as its settings can ask for on every site. Does one finger still lift the cover?
    func menuZoom(_ url: String) {
        let state = "'scale ' + visualViewport.scale.toFixed(2) + ' window ' + innerWidth + 'x' + innerHeight + ' of ' + document.documentElement.clientWidth + ' vv ' + Math.round(visualViewport.width) + 'x' + Math.round(visualViewport.height) + ' visible ' + document.documentElement.style.getPropertyValue('--visible-height') + ' view ' + document.documentElement.dataset.view + ' y ' + Math.round(scrollY) + ' enlarged ' + document.querySelector('.hero').hasAttribute('data-enlarged')"
        let buttons = { () -> String in self.safari.buttons.allElementsBoundByIndex.prefix(40).map { "\($0.identifier)|\($0.label)" }.joined(separator: "; ") }
        note("MENU ZOOM"); open(url); sleep(10); run(state, wait: 1); shot("z-1-usual")
        for round in 1...2 {
            guard let menu = ["PageFormatMenuButton", "MoreOptionsButton", "MoreMenuButton", "PageMenuButton"].map({ self.safari.buttons[$0].firstMatch }).first(where: { $0.exists }) else { note("no page menu; there are \(buttons())"); break }
            menu.tap(); sleep(3); shot("z-2-menu-\(round)")
            let larger = safari.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'zoom in' OR identifier CONTAINS[c] 'zoomin' OR label CONTAINS[c] 'increase' OR label CONTAINS[c] 'larger'")).firstMatch
            guard larger.exists else { note("nothing to zoom with; there are \(buttons())"); break }
            for _ in 0..<2 { larger.tap(); sleep(1) }
            safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap(); sleep(3); run(state, wait: 1); shot("z-3-larger-\(round)")
            note("one finger up"); drag(0.75, 0.3); sleep(5); run(state, wait: 1); shot("z-4-lifted-\(round)")
            note("one finger down"); drag(0.3, 0.85, speed: 1200); sleep(5); run(state, wait: 1); shot("z-5-back-\(round)")
            run("location.hash = '#home'", wait: 5)
        }
    }

    /// A new simulator stands still for up to a minute and a half when a page first draws through WebGL: not in one of the cases.
    func settle(_ name: String) {
        for _ in 0..<40 { if let said = get("/steady"), let seconds = Int(String(decoding: said, as: UTF8.self)), seconds >= 12 { note("steady before \(name)"); return }; sleep(5) }
        note("NOT steady before \(name)")
    }

    /// Behind a proxy with deep buffers (net.mjs, deep-…): the cover is left soon, when does each film move?
    func deep(_ one: Case) {
        let films = "'FILMS aside ' + Boolean(window.rgAside) + ' ' + [...document.querySelectorAll('.showcase-card .transparent-video')].map((e) => { const v = e.querySelector('video'); return (v.currentSrc.match(/:([0-9]+)[/]/) || [])[1] + ' ' + v.currentSrc.split('/').pop().replace('-film-card', '').slice(0, 14) + ' playing ' + e.dataset.playing + ' t ' + v.currentTime.toFixed(1) + ' r' + v.readyState; }).join(' | ')"
        note("CASE \(one.name)")
        open(one.url); sleep(9); shot("\(one.name)-1-cover")
        run("location.hash = '#projects'", wait: 1)
        for index in 0..<3 {
            for _ in 0..<7 { run(films, wait: 1) }
            shot("\(one.name)-2-film-\(index)")
            if index < 2 { run("document.querySelectorAll('.showcase-card .transparent-video')[\(index + 1)].scrollIntoView({ block: 'center', behavior: 'instant' })", wait: 1) }
        }
        run(films, wait: 1)
        run("location.hash = '#publications'", wait: 8); shot("\(one.name)-3-publications")
        run("location.hash = '#home'", wait: 6); shot("\(one.name)-4-cover-again")
    }

    /// The connection to the second server dies under the films (net.mjs, cable-…). Do they come, or come back, and on which connection?
    func cable(_ one: Case) {
        let films = "'FILMS aside ' + Boolean(window.rgAside) + ' server ' + window.rgServer + ' better ' + window.rgBetter + ' ' + [...document.querySelectorAll('.showcase-card .transparent-video')].map((e) => { const v = e.querySelector('video'); return (v.currentSrc.match(/:([0-9]+)[/]/) || [])[1] + ' ' + v.crossOrigin + ' ' + v.currentSrc.split('/').pop().slice(0, 10) + ' playing ' + e.dataset.playing + ' t ' + v.currentTime.toFixed(1) + ' r' + v.readyState; }).join(' | ')"
        note("CASE \(one.name)")
        open(one.url); sleep(12)
        run("location.hash = '#projects'", wait: 1)
        let after = UInt32(one.name.split(separator: "-").last ?? "0") ?? 0
        if after > 0 { sleep(after) }
        get("/deaden?\(one.name)")
        if one.name.contains("twice") { for _ in 0..<3 { run(films, wait: 2) }; get("/deaden?\(one.name)") }
        for _ in 0..<(one.name.contains("live") ? 20 : 10) { run(films, wait: 2) }
        shot("\(one.name)-film-0")
        for index in 1..<3 {
            run("document.querySelectorAll('.showcase-card .transparent-video')[\(index)].scrollIntoView({ block: 'center', behavior: 'instant' })", wait: 1)
            for _ in 0..<5 { run(films, wait: 2) }
            shot("\(one.name)-film-\(index)")
        }
        run(films, wait: 1)
    }

    func second(_ page: String, _ kind: String = "") {
        let films = "'FILMS server ' + window.rgServer + ' better ' + window.rgBetter + ' ' + [...document.querySelectorAll('.showcase-card .transparent-video, dialog[open] .transparent-video')].map((e) => { const v = e.querySelector('video'); return (v.currentSrc.match(/:([0-9]+)[/]/) || v.currentSrc.match(/^https:[/][/]([^.]+)/) || [])[1] + ' ' + v.currentSrc.split('/').pop().replace('-film-card', '').split('?')[0] + ' playing ' + e.dataset.playing + ' t ' + v.currentTime.toFixed(1) + ' r' + v.readyState + (e.querySelector('canvas') ? ' canvas' : ''); }).join(' | ')"
        open(page); sleep(12); shot("s\(kind)1-cover"); run(films, wait: 1)
        run("location.hash = '#projects'", wait: 1); for _ in 0..<5 { run(films, wait: 1) }; shot("s\(kind)2-projects")
        for index in 0..<3 {
            run("document.querySelectorAll('.showcase-card .transparent-video')[\(index)].scrollIntoView({ block: 'center', behavior: 'instant' })", wait: 7)
            run(films, wait: 1); shot("s\(kind)3-film-\(index)-a"); sleep(1); shot("s\(kind)3-film-\(index)-b")
        }
        if tap("Open project", wait: 7) { run(films, wait: 1); shot("s\(kind)4-project"); run("document.querySelector('dialog[open] button[aria-label^=Close]')?.click()") }
        run("location.hash = '#home'", wait: 8); shot("s\(kind)5-cover-again"); run(films, wait: 1)
    }

    /// The same page four times in turn, with another one between (net.mjs, again-…): when does the cover move, from which server, and what is kept for the next time?
    func again(_ one: Case) {
        let kept = "'KEPT server ' + window.rgServer + ' better ' + window.rgBetter + ' second first ' + Boolean(localStorage.getItem('rg-second-first')) + ' film ' + (localStorage.getItem('rg-cover') || 'none').slice(-60)"
        note("CASE \(one.name)")
        for visit in 1...4 {
            note("VISIT \(visit) \(one.name)")
            if visit == 1 { open(one.url) } else { run("location.href = '\(log)/then?' + encodeURIComponent('\(one.url)')", wait: 3) }
            sleep(14); run(kept, wait: 1); shot("\(one.name)-\(visit)")
        }
    }

    /// Projects opened twelve seconds after the page (net.mjs, cards-…): when does each film move, in which version and from which server?
    func cards(_ one: Case) {
        let films = "'FILMS server ' + window.rgServer + ' better ' + window.rgBetter + ' pace ' + JSON.stringify(window.rgPace) + ' ' + [...document.querySelectorAll('.showcase-card .transparent-video')].map((e) => { const v = e.querySelector('video'); return (v.currentSrc.match(/:([0-9]+)[/]/) || [])[1] + ' ' + v.currentSrc.split('/').pop().replace('-film-card', '').split('?')[0] + ' playing ' + e.dataset.playing + ' t ' + v.currentTime.toFixed(1) + ' r' + v.readyState; }).join(' | ')"
        note("CASE \(one.name)")
        open(one.url); sleep(12)
        run("location.hash = '#projects'", wait: 1)
        for index in 0..<3 {
            for _ in 0..<(index == 0 ? 6 : 4) { run(films, wait: 2) }
            shot("\(one.name)-film-\(index)")
            if index < 2 { run("document.querySelectorAll('.showcase-card .transparent-video')[\(index + 1)].scrollIntoView({ block: 'center', behavior: 'instant' })", wait: 1) }
        }
        run(films, wait: 1)
    }

    /// The page's own connection dies half way (net.mjs, dies-…): does it come to life by itself, and is it whole then?
    func dies(_ cases: [Case]) {
        let look = "'PAGE ' + document.readyState + ' completed ' + Boolean(window.rgWhole) + ' view ' + document.documentElement.dataset.view + ' scenes ' + document.documentElement.dataset.scene + ' text ' + document.getElementById('root').innerText.length + ' plain ' + (document.getElementById('plain')?.textContent.length ?? 'none') + ' cover ' + (document.querySelector('.hero-video')?.currentTime ?? -1).toFixed(1) + ' playing ' + [...document.querySelectorAll('.showcase-card .transparent-video')].map((e) => e.dataset.playing + ' ' + e.querySelector('video').currentTime.toFixed(1)).join(', ')"
        for item in cases where item.name.hasPrefix("dies") {
            open(item.url); sleep(5); shot("d-\(item.name)-1-after-5-s"); sleep(7); shot("d-\(item.name)-2-after-12-s"); run(look, wait: 1)
            if item.url.contains("#about") { sleep(3); shot("d-\(item.name)-3-later"); run(look, wait: 1); continue }
            drag(0.78, 0.3); sleep(4); shot("d-\(item.name)-3-lifted")
            run("location.hash = '#projects'", wait: 9); shot("d-\(item.name)-4-projects"); run(look, wait: 2)
            run("location.hash = '#publications'", wait: 4); shot("d-\(item.name)-5-publications")
            run("location.hash = '#home'", wait: 5); shot("d-\(item.name)-6-cover-again"); run(look, wait: 1)
        }
    }

    /// Out of Safari for twenty seconds and back to the cover: the site as it is live and as it will be, by turns.
    func away() {
        guard let data = get("/stalls"), let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { note("no cases"); return }
        let url = Dictionary(uniqueKeysWithValues: list.compactMap { one in (one["name"] as? String).flatMap { name in (one["url"] as? String).map { (name, $0) } } })
        for turn in [1, 2, 4, 5] { for kind in turn % 2 == 1 ? ["old", "new"] : ["new", "old"] {
            guard let page = url["cold-\(kind)-\(turn)"] else { note("no page"); continue }
            open(page); sleep(started ? 14 : 20); shot("x\(turn)-\(kind)-0-before")
            note("home button"); XCUIDevice.shared.press(.home); sleep(20); safari.activate()
            var past = 0
            for second in [3, 8, 15, 25] { sleep(UInt32(second - past)); past = second; shot("x\(turn)-\(kind)-\(second)-s") }
        } }
    }

    /// The cover opened for the first time, again and again, as the site is live and as it will be, by turns: the page's own
    /// recorder says when the film plays and how it goes on.
    func cold() {
        guard let data = get("/stalls"), let list = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { note("no cases"); return }
        for one in list { if let name = one["name"] as? String, let page = one["url"] as? String { note("COLD \(name)"); open(page); sleep(11) } }
    }

    func testWalk() {
        continueAfterFailure = true
        XCUIDevice.shared.orientation = .portrait
        let part = ProcessInfo.processInfo.environment["PART"] ?? "all"
        if part == "app" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            inApp(first.url); note("end"); return
        }
        if part == "away" { away(); note("end"); return }
        if part == "real" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let one = cases.first(where: { $0.name == "real" }) else { note("no cases"); return }
            open(cases[0].url); sleep(12); safari.activate(); sleep(2)
            second(one.url); get("/requests"); note("end"); return
        }
        if part == "busy" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data) else { note("no cases"); return }
            // The first picture a new simulator draws through WebGL takes it half a minute: before the cases, not in one of them.
            open(cases[0].url); sleep(12); safari.activate(); sleep(2)
            open(cases[0].url + "?scene=glacier#projects"); sleep(45); run("location.hash = '#publications'", wait: 8)
            for one in cases where one.name.hasPrefix("busy") { busy(one) }
            get("/requests"); note("end"); return
        }
        if part == "cable" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data) else { note("no cases"); return }
            open(cases[0].url); sleep(12); safari.activate(); sleep(2)
            open(cases[0].url + "?scene=glacier#projects"); sleep(45); settle("the first case"); run("location.hash = '#publications'", wait: 8); settle("the first case")
            run("location.hash = '#projects'", wait: 8); settle("the first case")
            for one in cases where one.name.hasPrefix("deep") { deep(one); settle("the next") }
            for one in cases where one.name.hasPrefix("cable") { cable(one); settle("the next") }
            for one in cases where one.name.hasPrefix("program-dies") {
                note("CASE \(one.name)"); open(one.url); sleep(16)
                run("'PROGRAM server ' + window.rgServer + ' aside ' + Boolean(window.rgAside) + ' app ' + Boolean(window.rgApp)", wait: 1); shot(one.name)
            }
            get("/requests"); note("end"); return
        }
        if part == "pinch" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            let newest = ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 26, ways: [(String, Double)] = newest ? [("just", 0.55), ("less", 0.7), ("tap", 0)] : [("over", 0.3), ("just", 0.5), ("tap", 0)]
            for (name, small) in ways { pinch(first.url + "?scene=stone&\(name)", name, small) }
            get("/requests"); note("end"); return
        }
        if part == "turns" { // the visits in turn alone
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            open(first.url + "?scene=glacier#projects"); sleep(45); run("location.hash = '#publications'", wait: 8) // the first picture through WebGL
            for one in cases where one.name.hasPrefix("again") { again(one) }
            get("/requests"); note("end"); return
        }
        if part == "cards" { // the three films alone, two builds by turns
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            open(first.url + "?scene=glacier#projects"); sleep(45); run("location.hash = '#publications'", wait: 8) // the first picture through WebGL
            settle("the first case")
            for one in cases where one.name.hasPrefix("cards") { cards(one); settle("the next") }
            get("/requests"); note("end"); return
        }
        if part == "first" { // the first card alone, many times over, two builds by turns
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            open(first.url + "?scene=glacier#projects"); sleep(45); run("location.hash = '#publications'", wait: 8) // the first picture through WebGL
            settle("the first case")
            for one in cases where one.name.hasPrefix("cards-warm") { cards(one); settle("the next") }
            for one in cases where one.name.hasPrefix("first") {
                note("CASE \(one.name)")
                open(one.url); sleep(12)
                run("location.hash = '#projects'", wait: 11)
                if one.name.hasSuffix("-1") || one.name.hasSuffix("-2") { shot(one.name) }
                settle("the next")
            }
            get("/requests"); note("end"); return
        }
        if part == "fourth" { // the films with their lighter versions, over a narrow line and a good one; then the walk, and two fingers
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            open(first.url + "?scene=glacier#projects"); sleep(45); run("location.hash = '#publications'", wait: 8) // the first picture through WebGL
            for one in cases where one.name.hasPrefix("second") { note("CASE \(one.name)"); second(one.url, one.name == "second" ? "" : "-650-") }
            for one in cases where one.name.hasPrefix("again") { again(one) }
            walk(first); pinch(first.url + "?scene=stone&tap", "tap", 0); get("/requests"); note("end"); return
        }
        if part == "zoom" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2); menuZoom(first.url + "?scene=stone"); get("/requests"); note("end"); return
        }
        if part == "dies" {
            guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data), let first = cases.first else { note("no cases"); return }
            open(first.url); sleep(12); safari.activate(); sleep(2)
            dies(cases); get("/requests"); note("end"); return
        }
        guard let data = get("/cases"), let cases = try? JSONDecoder().decode([Case].self, from: data) else { note("no cases"); return }
        // Past Safari's first-run screens: the walk's page once, unphotographed.
        if let first = cases.first { open(first.url); sleep(12); safari.activate(); sleep(2) }
        if part.hasSuffix("second"), let item = cases.first(where: { $0.name == "second" }) { second(item.url) }
        if part != "faults" && part != "second" { walk(cases[0]) }
        if part.hasSuffix("second") { get("/requests"); note("end"); return }
        if part == "start" { cold(); note("end"); return }
        if part != "walk" {
            for item in cases where item.name != "walk" {
                open(item.url)
                sleep(UInt32(item.ms / 1000))
                shot("f-\(item.name)")
            }
        }
        get("/requests")
        // The film lab goes from case to case by itself.
        if part != "walk", let data = get("/lab?after="), let first = String(data: data, encoding: .utf8), !first.isEmpty { open(first); sleep(245) }
        note("end")
    }

    func walk(_ first: Case) {
        open(first.url + "?scene=stone")
        sleep(2); shot("w01-cover-early")
        sleep(6); shot("w02-cover")
        drag(0.78, 0.3); sleep(1); shot("w03-lifting"); sleep(5); shot("w04-about")
        for index in 0..<16 { drag(0.8, 0.28, speed: 900); sleep(2); if index % 2 == 1 { shot("w05-down-\(index)") } }
        note("status bar"); safari.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.012)).tap(); sleep(4); shot("w06-top")
        run("location.hash = '#publications'", wait: 5); shot("w07-publications")
        if tap("Enlarge image: ", wait: 5) {
            shot("w08-lightbox")
            if !tap("Close image preview", wait: 3, scrollTries: 0) { run("document.querySelector('dialog[open] button[aria-label^=Close]')?.click()") }
        }
        run("location.hash = '#projects'", wait: 5); shot("w09-projects")
        if tap("Open project", wait: 5) {
            shot("w10-project"); sleep(4); shot("w11-project-later")
            drag(0.75, 0.4, speed: 700); sleep(2); shot("w12-project-scrolled")
            if !tap("Close project", wait: 3, scrollTries: 0) { run("document.querySelector('dialog[open] button[aria-label^=Close]')?.click()") }
        }
        run("location.hash = '#awards'", wait: 5); shot("w13-awards")
        note("home button"); XCUIDevice.shared.press(.home); sleep(8); safari.activate(); sleep(3); shot("w14-back-from-home-screen")
        run("location.hash = '#home'", wait: 6); shot("w15-cover-again")
        // Out of Safari and back to the cover, as often as it takes to see its film stand still.
        for index in 0..<3 {
            run("location.hash = '#about'", wait: 3)
            note("home button"); XCUIDevice.shared.press(.home); sleep(6); safari.activate(); sleep(2)
            run("location.hash = '#home'", wait: 9); shot("w15-cover-again-\(index)")
        }
        note("home button"); XCUIDevice.shared.press(.home); sleep(20); safari.activate(); sleep(4); shot("w16-cover-after-20-s-away"); sleep(8); shot("w16-later")
        run("location.href = 'http://127.0.0.1:8123/other'", wait: 16); shot("w17-back-from-another-page") // it goes back by itself
        run("location.href = '/publications?scene=stone'", wait: 7); shot("w18-publication-list")
        run("history.back()", wait: 6); shot("w19-back-again")
        run("location.hash = '#about'", wait: 5)
        for index in 0..<6 { if tap("Domain randomization", wait: 3, scrollTries: 0) { shot("w20-scene-\(index)") } }
        XCUIDevice.shared.orientation = .landscapeLeft; sleep(5); shot("w21-landscape"); sleep(4); shot("w21-landscape-later")
        run("location.hash = '#publications'", wait: 5); shot("w22-landscape-publications")
        run("location.hash = '#home'", wait: 6); shot("w23-landscape-cover")
        XCUIDevice.shared.orientation = .portrait; sleep(5); shot("w24-portrait-cover")
        drag(0.78, 0.3); sleep(5); shot("w25-lifted-again")
        // Enlarged with two fingers, the cover is moved about by one finger instead of being lifted; small again it lifts.
        let where_ = "visualViewport.scale.toFixed(2) + ' at ' + Math.round(visualViewport.offsetLeft) + ',' + Math.round(visualViewport.offsetTop) + ' ' + document.documentElement.dataset.view + ' y ' + Math.round(scrollY) + ' ' + innerWidth + 'x' + innerHeight"
        run("location.hash = '#home'", wait: 6); run(where_, wait: 1)
        note("two fingers apart"); web.pinch(withScale: 2, velocity: 2); sleep(2); run(where_, wait: 1); shot("w26-cover-enlarged")
        note("one finger up"); drag(0.7, 0.35, speed: 500); sleep(3); run(where_, wait: 1); shot("w27-cover-enlarged-moved")
        note("two fingers together"); web.pinch(withScale: 0.3, velocity: -2); sleep(3); run(where_, wait: 1); shot("w28-cover-whole-again")
        note("one finger up"); drag(0.78, 0.3); sleep(5); run(where_, wait: 1); shot("w29-lifted-after-enlarging")
        // The background changed and the cover pulled down before it has faded in.
        run("window.scrollTo({ top: 0, behavior: 'instant' }); location.hash = '#about'", wait: 4)
        run("document.querySelector('.scene-control button').click()", wait: 0); drag(0.3, 0.85, speed: 1200); sleep(4); run(where_, wait: 1); shot("w30-pulled-down-with-a-new-background")
    }
}
