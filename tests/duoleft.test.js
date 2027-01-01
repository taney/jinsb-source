// node tests/duoleft.test.js - runs the tweak against stand-ins for jinsb's functions and SpringBoard's objects.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let ids = 1, calls = 0; const gone = [];
// An object: a method per selector, `kinds` for isKindOfClass:. Unknown selectors are an error, as in jinsb.
const O = (kind, methods = {}) => { const o = { __h: {}, kind, id: ids++, m: methods };
  o.call = (sel, ...a) => { calls++; if (sel in methods) return typeof methods[sel] === "function" ? methods[sel](...a) : methods[sel];
    if (sel === "hash") return o.id * 1024; if (sel === "isEqual:") return a[0] === o; if (sel === "isKindOfClass:") return !!a[0] && a[0].name === kind; if (sel === "respondsToSelector:") return a[0] in methods;
    throw Error(kind + " has no method " + sel); };
  return o; };
const view = (kind, bounds, more = {}) => { const v = O(kind, { bounds: () => bounds, "setBounds:": b => { bounds = b; }, superview: null, window: null, layer: () => O("CALayer", { "addAnimation:forKey:": a => { v.animated = a.m; } }), setNeedsLayout: () => { v.laidOut = true; }, subviews: () => [], nextResponder: null, ...more }); return v; };

const prefs = { left: true, gesture: true, apps: true, cameraApps: true, camera: true, clusterX: 0, islandX: 0 };
const world = (W, H, camX) => {        // one display
  const w = { visibility: 1, edge: 8, appTold: 0 };
  w.home = O("SBHomeScreenController", { iconManagerContentVisibility: () => w.visibility, _rootFolderController: () => O("c", { viewIfLoaded: () => w.root }) });
  w.scene = O("SBWindowScene", { screen: () => w.screen, activationState: () => w.state ?? 0, homeScreenController: () => w.home, floatingDockController: () => O("dock", { dockEdge: () => w.edge, "setDockEdge:animated:": e => { w.edge = e; } }) });
  w.screen = O("UIScreen", { bounds: [0, 0, W, H], coordinateSpace: O("space") }); w.camera = [camX, 28, 37, 37];
  w.window = O("UIWindow", { windowScene: w.scene, bounds: [0, 0, W, H] }); w.dock = view("SBFloatingDockView", [0, 0, 84, 300], { window: () => w.window });
  w.insets = [54, 27, 70, 115]; w.config = O("config", { portraitLayoutInsets: () => w.insets, "setPortraitLayoutInsets:": i => { w.insets = i; } });
  const list = O("SBIconListView", { layout: O("layout", { layoutConfiguration: w.config }), setIconsNeedLayout: null, layoutIconsNow: () => { w.icons = (w.icons || 0) + 1; }, window: () => w.window });
  w.rootEdge = 8; w.page = 2; w.scroll = O("UIScrollView", { isTracking: false, isDragging: false, isDecelerating: false });
  w.root = view("SBRootFolderView", [0, 0, W, H], { window: () => w.window, dockEdge: () => w.rootEdge, "setDockEdge:": e => { w.rootEdge = e; }, iconListViews: () => [list, list], currentPageIndex: () => w.page, scrollView: () => w.scroll });
  // cluster: 88 pt wide at the right edge
  const cluster = O("fg", { bounds: [0, 0, 88, 100], "convertRect:toView:": () => [W - 88, 20, 88, 100] });
  w.around = view("around", [0, 0, W, H]); w.bar = view("STUIStatusBar", [0, 0, W, H], { superview: () => w.around, foregroundView: cluster, window: () => w.window, avoidanceFrame: () => w.avoid || [40, 20, 37, 62], "setAvoidanceFrame:": f => { w.avoid = f; } });
  w.barWindow = O("SBStatusBarWindow", { statusBar: () => w.bar, windowScene: w.scene, window: () => w.window });
  w.islandAround = view("around", [0, 0, W, H]); w.pillX = camX + 18.5; const iv = view("islandView", [0, 0, W, H], { superview: () => w.islandAround });
  w.size = [37, 37]; w.discs = {}; for (const k of ["_magiciansCurtainView", "_highLevelMagiciansCurtainView"]) { let f = [400, 28, 37, 37]; w.discs[k] = O("disc", { frame: () => f, "setFrame:": x => { f = x; } }); }
  w.dots = () => Object.values(w.discs).map(d => d.call("frame")[1]); w.islandView = iv;
  w.island = O("SBSystemApertureViewController", { "valueForKey:": k => w.discs[k], view: iv, _associatedWindowScene: w.scene, _primaryContainerView: () => O("pill", { center: () => [w.pillX, 46], bounds: () => [0, 0, ...w.size] }), nextResponder: null }); w.pill = view("SBSystemApertureContainerView", [0, 0, 37, 37], { nextResponder: () => w.island });
  w.handle = O("SBDeviceApplicationSceneHandle", { "reevaluateSafeAreaSettingsUsingAnimationSettings:": () => { w.appTold++; }, _windowScene: w.scene, currentInterfaceOrientation: () => 1 });
  w.app = view("SBDeviceApplicationSceneView", [0, 0, W, H], { window: () => w.window, sceneHandle: w.handle });
  return w;
};
const cover = world(466, 678, 400), wide = world(626, 890, 300); wide.camera = [0, 0, 0, 0];
const both = k => [cover[k], wide[k]]; let current = both;
const found = { SBFloatingDockView: "dock", SBRootFolderView: "root", SBStatusBarWindow: "barWindow", SBSystemApertureContainerView: "pill", SBDeviceApplicationSceneView: "app" };
const make = { NSUndoManager: () => { const u = O("NSUndoManager", { "setGroupsByEvent:": null, beginUndoGrouping: () => { u.level = 1; }, endUndoGrouping: () => { u.level = 0; }, "registerUndoWithTarget:selector:object:": (t, s, o) => { assert.strictEqual(s, "setValuesForKeysWithDictionary:"); u.list.push(() => t.call("setBounds:", o.bounds)); }, undo: () => { assert.strictEqual(u.level, 0, "undo in an open group is an exception"); u.list.forEach(f => f()); }, removeAllActions: () => hooks["NSUndoManager removeAllActions"](u, () => {}) }); u.list = []; return u; },
  UIWindow: () => O("UIWindow", { "initWithWindowScene:": s => { strip = O("UIWindow", { "setWindowLevel:": null, "setBackgroundColor:": null, "addGestureRecognizer:": g => { strip.tap = g; }, "setFrame:": f => { strip.frame = f; }, isHidden: () => strip.hidden, "setHidden:": h => { strip.hidden = !!h; } }); strip.hidden = true; assert.strictEqual(s, cover.scene); return strip; } }),
  UITapGestureRecognizer: () => O("tap", { "initWithTarget:action:": (t, s) => O("tap", { "setNumberOfTapsRequired:": n => assert.strictEqual(n, 2), fire: () => t.call(s) }) }), UIImpactFeedbackGenerator: () => O("f", { "initWithStyle:": () => O("f", { impactOccurred: null }) }),
  _UISceneBarPositionResolver: () => O("r", { "initWithPreferredBarPositionForPortrait:landscape:": (p, l) => { const r = O("made"); r.p = [p, l]; return r; } }) };
let strip = null;
const statics = { SBSystemApertureLayoutMetrics: { "metricsForWindowScene:": s => O("metrics", { "frameForSensorRegionInBounds:orientation:prefersHorizontalStatusBar:": () => s === cover.scene ? cover.camera : wide.camera }) }, NSValue: { "valueWithCGRect:": r => r }, CABasicAnimation: { "animationWithKeyPath:": k => { const a = O("a", { "setFromValue:": v => { a.from = v; }, "setToValue:": v => { a.to = v; }, "setDuration:": null, "setTimingFunction:": null }); return a; } }, CAMediaTimingFunction: { "functionWithName:": null }, UIColor: { clearColor: null } };
const hooks = {}, timers = []; let clock = 1000, prefFn, switchFn, tickFn; const lines = [];
const cls = name => { const c = O("class", { ...(statics[name] || {}), alloc: () => { const o = make[name](); if (!("init" in o.m)) o.m.init = o; return o; } }); c.name = name; c.m["isEqual:"] = o => o === c; return c; };
const ctx = { cls, pref: k => prefs[k], log: (...a) => lines.push(a.join(" ")), device: { duo: true }, views: n => found[n] ? both(found[n]) : [], whenGone: (o, s, a) => gone.push([o, s, a]), after: (s, fn) => timers.push(fn), every: (s, fn) => { tickFn = fn; },
  onPrefs: f => { prefFn = f; }, onSwitch: f => { switchFn = f; }, hook: (c, s, fn) => { hooks[c + " " + s] = fn; return true; }, Date: { now: () => clock * 1000 }, Math, Number, String, JSON, Array };
vm.runInNewContext(fs.readFileSync(__dirname + "/../tweaks/DuoLeft/tweak.js", "utf8"), ctx);
const run = () => { while (timers.length) timers.shift()(); }, H = (name, self, orig, ...a) => { let got, n = 0; const r = hooks[name](self, (...x) => { n++; got = x; return typeof orig === "function" ? orig(...x) : orig; }, ...a); return { r, got, n, end: r === undefined ? orig : r }; };
const ok = (name, a, b) => { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, name); console.log("ok   " + name); };
const round = b => b.map(v => Math.round(v * 10) / 10), origin = v => round(v.call("bounds"))[0];

run(); assert(!lines.some(l => /Error|no method/.test(l)), lines.join("\n"));
ok("dock and home screen on the left", [cover.edge, cover.rootEdge], [2, 2]);
ok("icons take the right column, below the camera", cover.insets, [71, 100, 70, 27]);
ok("cluster on the left, its box mirrored plus 7.7 pt", origin(cover.around), round([-(466 - 2 * 422 + 7.7)])[0]);
ok("island mirrored", origin(cover.islandAround), round([-(466 - 2 * 418.5)])[0]);
ok("the wide display is left alone", [wide.edge, wide.rootEdge, wide.insets, origin(wide.around), origin(wide.islandAround)], [8, 8, [54, 27, 70, 115], 0, 0]);
ok("apps are told once", [cover.appTold, wide.appTold], [1, 0]);
clock += 4; calls = 0; tickFn(); ok("a second round changes nothing", [cover.insets, cover.appTold], [[71, 100, 70, 27], 1]); console.log("     (" + calls + " messages)"); assert(calls < 160);
ok("strip at the right edge", [strip.frame, strip.hidden], [[450, 120, 16, 280], false]);

ok("dock edge", H("SBHomeScreenController _verticalDockEdgeForScreenRegion:", cover.home, 8, 0).end, 2);
ok("dock edge, wide display", H("SBHomeScreenController _verticalDockEdgeForScreenRegion:", wide.home, 8, 0).end, 8);
ok("Control Center from the left", [H("SBControlCenterController _trailingStatusBarRegionAnchorsToRightEdge", O("cc", { _windowScene: cover.scene }), true).end, H("SBControlCenterController _trailingStatusBarRegionAnchorsToRightEdge", O("cc", { _windowScene: wide.scene }), true).end], [false, true]);
const corners = hooks["_UISceneSafeAreaCornerInsetConcreteResolver initWithSafeAreaCornerInsetsForPortrait:landscapeLeft:portaitUpsideDown:landscapeRight:"], zero = [0, 0, 0, 0, 0, 0, 0, 0];
const corner = (p, l, r) => { let got; const ret = corners(O("r"), (...x) => { got = x; }, p, l, zero, r); assert.strictEqual(ret, undefined, "a value was returned: one retain too many"); return got[0]; };
ok("corners of the cluster", corner([0, 0, 0, 0, 0, 0, 88, 190], zero, zero), [88, 190, 0, 0, 0, 0, 84, 82]);
ok("corners of the camera", corner([0, 0, 0, 0, 0, 0, 84, 82], [0, 0, 0, 0, 82, 84, 0, 0], [82, 84, 0, 0, 0, 0, 0, 0]), [84, 82, 0, 0, 0, 0, 84, 82]);
let got; hooks["_UISceneSafeAreaEdgeInsetConcreteResolver initWithRotatingSafeAreaEdgeInsetsForPortrait:landscapeLeft:"](O("r"), (...x) => { got = x; }, [0, 0, 0, 84], [0, 0, 0, 0]); ok("column of the cluster", got[0], [0, 84, 0, 0]);
const resolver = O("r", { "preferredBarPositionForOrientation:": o => o === 1 ? 3 : 1 }), bar1 = H("SBDeviceApplicationSceneHandle _barPositionResolverForVerticallyCompact:isContinuityDisplay:", cover.handle, resolver, false, false).end, bar2 = H("SBDeviceApplicationSceneHandle _barPositionResolverForVerticallyCompact:isContinuityDisplay:", cover.handle, resolver, false, false).end;
assert(bar1 === bar2); ok("bars of apps leading, always the same object", bar1.p, [2, 1]); assert(H("SBDeviceApplicationSceneHandle _barPositionResolverForVerticallyCompact:isContinuityDisplay:", wide.handle, resolver, false, false).end === resolver);
ok("avoidance frame mirrored back", H("SBWindowSceneStatusBarManager setAvoidanceFrame:reason:statusBar:animationSettings:options:", O("m", { statusBarWindow: cover.barWindow }), undefined, [40, 20, 37, 62], "r", null, null, 0).got[0], [389, 20, 37, 62]);
ok("occlusion", H("SBSceneRegionsUpdater _statusBarOcclusionFrame", O("u", { windowScene: cover.scene }), [378, 0, 88, 190]).end, [0, 0, 88, 190]);
const dot = w => H("SBSystemApertureViewController _magiciansCurtainFrame", w.island, [400, 28, 37, 37]).end, layout = w => { if (w.islandView.laidOut) { w.islandView.laidOut = false; const f = dot(w); Object.values(w.discs).forEach(d => d.call("setFrame:", f)); } };
const moved = w => { H("SBSystemApertureContainerView _notifyGeometryObserversCenterDidChange:", w.pill); };
layout(cover); ok("the dot stays while the island shows nothing", cover.dots(), [28, 28]);
cover.size = [37, 62]; cover.pillX = 418.5; moved(cover); ok("gone as soon as it shows something", cover.dots(), [-972, -972]); ok("also when it is laid out then", dot(cover), [400, -972, 37, 37]);
cover.size = [300, 160]; moved(cover); ok("only once", cover.dots(), [-972, -972]); cover.size = [37, 37]; moved(cover); ok("not back during the animation", cover.dots(), [-972, -972]);
cover.size = [37, 62]; run(); layout(cover); ok("nor when the island opens again", cover.dots(), [-972, -972]); cover.size = [37, 37]; moved(cover); run(); layout(cover); ok("back afterwards", cover.dots(), [28, 28]);
moved(wide); wide.size = [200, 37]; moved(wide); layout(wide); ok("the wide display keeps its own", wide.dots(), [28, 28]); wide.size = [37, 37];
const a = view("around", [0, 0, 466, 678]), appBar = view("STUIStatusBar", [0, 0, 466, 678], { superview: a, foregroundView: cover.bar.m.foregroundView, avoidanceFrame: [40, 20, 37, 62], "setAvoidanceFrame:": () => {} });
H("SBDeviceApplicationSceneViewController _layoutStatusBar", O("vc", { "valueForKey:": k => (assert.strictEqual(k, "_statusBar"), appBar) })); ok("cluster of an app that is about to open", origin(a), round([-(466 - 844 + 7.7)])[0]);
cover.pillX = 300; H("SBSystemApertureContainerView _notifyGeometryObserversCenterDidChange:", cover.pill); ok("island in another shape", origin(cover.islandAround), 134); cover.pillX = 418.5;

clock += 4; const told = cover.appTold; strip.tap.call("fire"); run();
ok("two taps: everything to the right", [cover.edge, cover.rootEdge, cover.insets, origin(cover.around), origin(cover.islandAround), strip.frame, cover.appTold - told], [8, 8, [54, 27, 70, 115], 0, 0, [0, 120, 16, 280], 1]);
ok("animated", [Math.round(cover.around.animated ? 1 : 0)], [1]);
ok("the page is kept", [H("SBFolderView _setCurrentPageIndex:deferringPageControlUpdate:", cover.root, undefined, 1, false).got[0], H("SBFolderView _setCurrentPageIndex:deferringPageControlUpdate:", wide.root, undefined, 1, false).got[0]], [2, 1]);
clock += 4; ok("but not for long", H("SBFolderView _setCurrentPageIndex:deferringPageControlUpdate:", cover.root, undefined, 1, false).got[0], 1);
ok("on the right SpringBoard's answers stay", [H("SBHomeScreenController _verticalDockEdgeForScreenRegion:", cover.home, 8, 0).end, corner([0, 0, 0, 0, 0, 0, 88, 190], zero, zero)], [8, [0, 0, 0, 0, 0, 0, 88, 190]]);
strip.tap.call("fire"); run(); ok("two taps: back to the left", [cover.edge, origin(cover.around)], [2, 370.3]);
clock += 4; prefs.apps = false; prefFn(); cover.visibility = 2; H("SBHomeScreenController _updateStatusBarModeAssertionForContentVisibility:", cover.home); ok("without apps: stock while an app is in front", [origin(cover.around), origin(cover.islandAround)], [0, 0]);
cover.visibility = 1; H("SBHomeScreenController _updateStatusBarModeAssertionForContentVisibility:", cover.home); ok("and left at home", origin(cover.around), 370.3); prefs.apps = true; prefFn();
switchFn(false); ok("switched off: all as before", [cover.edge, cover.rootEdge, cover.insets, origin(cover.around), origin(cover.islandAround), strip.hidden], [8, 8, [54, 27, 70, 115], 0, 0, true]);
switchFn(true); ok("and on again", [cover.edge, origin(cover.around), strip.hidden], [2, 370.3, false]);
for (const [o, s, x] of gone) o.call(s, x); ok("jinsb went away: the moves are undone, the strip is hidden", [origin(cover.around), origin(cover.islandAround), strip.hidden], [0, 0, true]);
cover.state = 2; clock += 4; ok("open phone: nothing for apps", corner([0, 0, 0, 0, 0, 0, 88, 190], zero, zero), [0, 0, 0, 0, 0, 0, 88, 190]);
// after two taps the setting still says "left": a change of another setting must not move anything back, a change of this one does
cover.state = 0; clock += 4; strip.tap.call("fire"); run(); ok("taps again", cover.edge, 8); prefFn(); ok("another setting: the side stays", cover.edge, 8);
prefs.left = false; prefFn(); ok("the setting to right: right", cover.edge, 8); prefs.left = true; prefFn(); ok("the setting to left: left", cover.edge, 2);
ctx.setPref = (k, v) => { assert.strictEqual(k, "left"); prefs.left = v; prefFn(); }; clock += 4; strip.tap.call("fire"); run(); ok("with setPref the setting follows the taps", [prefs.left, cover.edge], [false, 8]);
prefs.left = true; prefFn(); ok("and the Shortcuts action works from there", cover.edge, 2);
assert(!lines.some(l => /Error|no method/.test(l)), lines.join("\n")); console.log("all checks passed");
