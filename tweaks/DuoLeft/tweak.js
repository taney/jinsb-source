// DuoLeft - the closed two-display iPhone (iOS 27.2.1) for the left hand: dock, status cluster, Dynamic Island and the
// layout of the apps on the left side. The app of the same name (https://github.com/elixss/DuoLeft) as a script; both
// are based on DuoMirror of jinsb. The wide display is left alone, and nothing is changed while it is in use.
//   dock      SpringBoard can put it on any edge itself; it asks one method for the edge.
//   cluster   (clock, status icons) has no setting. The bounds origin of the view around it is moved: SpringBoard sets
//             frames again and again, never that origin, and touches follow by themselves.
//   island    the same, on the view around that of its controller. Its centre is mirrored.
//   icons     take the column that gets free on the right, below the camera.
//   apps      SpringBoard tells every app where its bars belong and which corners are taken; the app lays itself out.
const LEFT = 2, RIGHT = 8;             // UIRectEdge; 2 is also the bar position "leading"
const TRAILING = 3, HIDDEN = 2;        // bar position; iconManagerContentVisibility: an app is in front
const CLUSTER = 88, AXIS = 7.7;        // the cluster's width; brings what is seen of it onto the axis of island and dock
const EDGE = 16;                       // width of the window that takes the taps

const on = key => !!Number(pref(key)), now = () => Date.now() / 1000;
const near = (a, b, d = 0.5) => Math.abs(a - b) < d;
const path = (obj, ...names) => { for (const n of names) { if (!obj) return null; obj = obj.call(n); } return obj; };
const same = (a, b) => !!a && !!b && !!Number(a.call("isEqual:", b));
const said = {};
function safe(what, fn) {              // a view may be gone at any time: that must not stop the rest
  try { return fn(); } catch (e) { said[what] = (said[what] || 0) + 1; if (said[what] < 4) log(what + ": " + e); }
}
let running = true, side = on("left");
let docks = [], roots = [], bars = [], islands = [], library = [], today = [], searched = 0;
let cover = null, coverScene = null, stock = [], cameras = {};
const left = () => running && side;
const apps = () => left() && on("apps");

// The camera's place on that scene's display, null for every display but the cover.
function camera(scene) {
  if (!scene) return null;
  const key = String(scene.call("hash")); if (key in cameras) return cameras[key];
  let found = null;
  safe("camera", () => {
    const b = scene.call("screen").call("bounds"), w = Math.min(b[2], b[3]), h = Math.max(b[2], b[3]);
    if (w > 300 && w < 500) {
      const f = cls("SBSystemApertureLayoutMetrics").call("metricsForWindowScene:", scene).call("frameForSensorRegionInBounds:orientation:prefersHorizontalStatusBar:", [0, 0, w, h], 1, false);
      if (f[2] > 0 && f[0] + f[2] / 2 > w * 0.6) { found = f; cover = [w, h]; coverScene = scene; }
    }
    cameras[key] = found;
    log("display " + w + " x " + h + (found ? ": camera at " + found.join(", ") : ": left alone"));
  });
  return found;
}
const sceneOf = view => path(view, "window", "windowScene");
let looked = 0, closedNow = false;
function closed() {                    // SpringBoard's scene of the cover display is the one in front
  if (!coverScene) return false;
  if (now() - looked < 0.5) return closedNow;
  looked = now(); safe("closed", () => { const s = coverScene.call("activationState"); closedNow = s === 0 || s === 1; });
  return closedNow;
}
const upright = (w, h) => w > 0 && w < h;
// Without "apps" cluster and island are on the left only while the home screen shows.
function leftNow(scene) {
  if (!left() || !camera(scene)) return false;
  if (apps()) return true;
  const home = scene.call("homeScreenController"); return !!home && home.call("iconManagerContentVisibility") !== HIDDEN;
}

// What SpringBoard does by itself when this app goes away. whenGone() has no room for a rectangle, an undo manager has.
function putBackLater(view, rect) {
  safe("undo", () => {
    const undo = cls("NSUndoManager").call("alloc").call("init"); undo.call("setGroupsByEvent:", false); undo.call("beginUndoGrouping");
    undo.call("registerUndoWithTarget:selector:object:", view, "setValuesForKeysWithDictionary:", { bounds: cls("NSValue").call("valueWithCGRect:", rect) });
    undo.call("endUndoGrouping"); undos.push(undo); whenGone(undo, "undo", 0);
  });
}
const undos = [];
const kept = [];
// Everything inside the view is drawn dx points further to the right (0 = as SpringBoard has it).
function shift(view, dx, animated, keep = true) {
  if (!view) return false;
  const b = view.call("bounds"); if (near(b[0] + dx, 0)) return false;
  if (keep && dx && !kept.some(v => same(v, view))) { kept.push(view); putBackLater(view, [0, b[1], b[2], b[3]]); }
  if (animated) {
    const a = cls("CABasicAnimation").call("animationWithKeyPath:", "bounds.origin.x");
    a.call("setFromValue:", b[0]); a.call("setToValue:", -dx); a.call("setDuration:", 0.35);
    a.call("setTimingFunction:", cls("CAMediaTimingFunction").call("functionWithName:", "easeInEaseOut"));
    view.call("layer").call("addAnimation:forKey:", a, "DuoLeft");
  }
  view.call("setBounds:", [-dx, b[1], b[2], b[3]]); return true;
}
function moveIsland(island, animated) {
  const view = island.call("view"), b = view.call("bounds"), around = view.call("superview"); if (!around) return;
  let dx = 0;
  if (upright(b[2], b[3]) && leftNow(island.call("_associatedWindowScene"))) {
    const pill = island.call("_primaryContainerView"); if (pill) dx = b[2] - 2 * pill.call("center")[0] + Number(pref("islandX"));
  }
  const was = around.call("bounds")[0] !== 0;
  // SpringBoard's disc (below) gets its place with the next layout: only needed when the side changes.
  if (shift(around, dx, animated) && was !== (dx !== 0)) { view.call("setNeedsLayout"); whenGone(view, "setNeedsLayout", 0); }
  safe("dot", () => showDot(island, view));
}
// The black dot of an island that shows nothing is not the island: it is a disc SpringBoard lays over the camera, in front of
// everything. On the left it would be a hole in what an open island shows, so it is taken away there (_magiciansCurtainFrame).
// A dot of our own takes its place, in a window behind the island: whatever the island shows covers it.
let dot = null;
function showDot(island, view) {
  const scene = island.call("_associatedWindowScene"), cam = camera(scene); if (!cam || !cover) return;
  const b = view.call("bounds"), want = upright(b[2], b[3]) && leftNow(scene);
  if (!dot) {
    const root = want && roots.find(r => camera(sceneOf(r))); if (!root) return;
    dot = cls("UIWindow").call("alloc").call("initWithWindowScene:", sceneOf(root));
    dot.call("setWindowLevel:", 1098); dot.call("setUserInteractionEnabled:", false); dot.call("setBackgroundColor:", cls("UIColor").call("blackColor"));
    dot.call("layer").call("setCornerRadius:", cam[2] / 2); whenGone(dot, "setHidden:", 1);
  }
  if (want) dot.call("setFrame:", [cover[0] - cam[0] - cam[2] + Number(pref("islandX")), cam[1], cam[2], cam[3]]);
  if (!!Number(dot.call("isHidden")) === want) dot.call("setHidden:", !want);
}
// How far a status bar's cluster has to go inside the view around it.
const inside = (bar, sel) => Number(bar.call("respondsToSelector:", sel)) ? bar : bar.call("subviews")[0];
function clusterShift(bar, around) {
  const W = around.call("bounds")[2], inner = inside(bar, "foregroundView"), cluster = inner && inner.call("foregroundView");
  const f = cluster ? cluster.call("convertRect:toView:", cluster.call("bounds"), around) : [0, 0, 0, 0], mid = f[0] + f[2] / 2, axis = AXIS + Number(pref("clusterX"));
  if (f[2] <= 0) return CLUSTER - W + axis;                             // not laid out yet
  return f[2] < 140 && mid > W / 2 ? W - 2 * mid + axis : 0;            // 0: a status bar across the screen
}
function moveCluster(window, animated) {
  const bar = window.call("statusBar"), around = bar && bar.call("superview"); if (!around) return;
  const b = around.call("bounds"); shift(around, upright(b[2], b[3]) && leftNow(window.call("windowScene")) ? clusterShift(bar, around) : 0, animated);
}
function place(animated) {
  for (const w of bars) safe("cluster", () => moveCluster(w, animated));
  for (const i of islands) safe("island", () => moveIsland(i, animated));
}

// The home screen's pages and the App Library keep a column free on the right for cluster and dock: on the left instead.
// Insets are [top, left, bottom, right]. `under`: the pages start below that line (the camera).
function swapInsets(config, top, under) {
  const is = config.call("portraitLayoutInsets"); let own = stock.find(s => same(s.config, config));
  if (!own) {
    let i = is.slice(); if (near(i[1], 100) && i[3] < 100) i = [top, 27, i[2], 115];      // set by an earlier run: what this phone ships with
    if (i[3] - i[1] < 40) return false;                                  // no column kept free: not this kind of page
    stock.push(own = { config, insets: i });
  }
  const want = own.insets.slice(); if (left()) { want[1] = own.insets[3] - 15; want[3] = own.insets[1]; want[0] = Math.max(want[0], under); }
  if (want.every((v, k) => near(v, is[k]))) return false;
  config.call("setPortraitLayoutInsets:", want); return true;
}
function grid(lists, top, under) {
  let changed = false; const seen = [];
  for (const list of lists) safe("grid", () => {
    const config = path(list, "layout", "layoutConfiguration"); if (!config || seen.some(c => same(c, config))) return;      // (pages share one)
    seen.push(config); if (swapInsets(config, top, under)) changed = true;
  });
  if (changed) for (const list of lists) safe("grid", () => { list.call("setIconsNeedLayout"); list.call("layoutIconsNow"); });
}
const below = cam => on("camera") ? cam[1] + cam[3] + 6 : 0;

// ---- SpringBoard's questions ----
hook("SBHSearchBar", "_contentBoundsForBounds:", (self, orig, b) => {     // the App Library's search field
  const r = orig(), W = b[2];
  return safe("search field", () => {
    if (left() && cover && near(W, cover[0], 1) && r[2] > 0 && W - (r[0] + r[2]) - r[0] > 40 && camera(sceneOf(self))) return [W - (r[0] + r[2]), r[1], r[2], r[3]];
  });
});
// asked with every app that opens or closes
hook("SBHomeScreenController", "_verticalDockEdgeForScreenRegion:", (self, orig, region) => {
  const edge = orig();
  return safe("dock edge", () => edge === RIGHT && region < 2 && left() && camera(sceneOf(path(self, "_rootFolderController", "viewIfLoaded"))) ? LEFT : undefined);
});
hook("SBHomeScreenController", "_updateStatusBarModeAssertionForContentVisibility:", (self, orig) => { orig(); if (!apps()) place(true); });
// The island got another shape or place: mirrored anew, inside the animation SpringBoard is running.
hook("SBSystemApertureContainerView", "_notifyGeometryObserversCenterDidChange:", (self, orig) => {
  orig(); for (const i of islands) safe("island", () => { if (camera(i.call("_associatedWindowScene"))) moveIsland(i, false); });
});
// the disc's place, asked with every layout
hook("SBSystemApertureViewController", "_magiciansCurtainFrame", (self, orig) => {
  const f = orig(); return safe("disc", () => leftNow(self.call("_associatedWindowScene")) ? [f[0], -200 - f[3], f[2], f[3]] : undefined);
});
// Pulling down from the cluster opens Control Center: "no" makes it the left edge.
hook("SBControlCenterController", "_trailingStatusBarRegionAnchorsToRightEdge", (self, orig) => {
  const right = orig(); return safe("control center", () => right && leftNow(self.call("_windowScene")) ? false : undefined);
});

// ---- apps ----
// The island pushes a cluster down (its "avoidance frame"). SpringBoard works that out once, for the island's place on the
// left; it is mirrored back once, where it is set.
const mirrored = f => f[2] > 0 && cover && f[0] + f[2] <= cover[0] / 2 ? [cover[0] - (f[0] + f[2]), f[1], f[2], f[3]] : null;
function onCover(view, w, h) {        // no scene yet: the page of an app that is about to open; its size tells the display
  const scene = sceneOf(view); return scene ? !!camera(scene) : !!cover && near(w, cover[0]) && near(h, cover[1]);
}
let appBars = 0;
function moveAppCluster(bar) {
  const around = bar && bar.call("superview"); if (!around) return;
  const b = around.call("bounds"), dx = apps() && upright(b[2], b[3]) && onCover(bar, b[2], b[3]) ? clusterShift(bar, around) : 0;
  if (!shift(around, dx, false, appBars < 60)) return;
  appBars++;
  const inner = inside(bar, "avoidanceFrame"); if (!dx || !inner || !Number(inner.call("respondsToSelector:", "avoidanceFrame"))) return;
  const f = mirrored(inner.call("avoidanceFrame")); if (f) inner.call("setAvoidanceFrame:", f);
}
hook("SBDeviceApplicationSceneViewController", "_layoutStatusBar", (self, orig) => { orig(); safe("app cluster", () => moveAppCluster(self.call("valueForKey:", "_statusBar"))); });
hook("SBWindowSceneStatusBarManager", "setAvoidanceFrame:reason:statusBar:animationSettings:options:", (self, orig, f, reason, bar, settings, options) => {
  const g = safe("avoidance", () => left() && f[2] > 0 && f[0] + f[2] < 300 && camera(path(self, "statusBarWindow", "windowScene")) ? mirrored(f) : null);
  orig(g || f, reason, bar, settings, options);
});
// The home screen's cluster gets that frame converted into its own coordinates, and those are moved: the screen's instead.
hook("SBStatusBarReusePool", "coordinateSpaceForHostedStatusBar:", (self, orig, bar) => {
  const space = orig(); if (space || !left() || !bar) return;
  return safe("avoidance", () => {
    const window = bar.call("window"), around = bar.call("superview");
    if (window && around && around.call("bounds")[0] > 0 && camera(window.call("windowScene"))) return window.call("screen").call("coordinateSpace");
  });
});
const resolvers = {};                 // SpringBoard compares the resolver with the one the scene has: always the same object
hook("SBDeviceApplicationSceneHandle", "_barPositionResolverForVerticallyCompact:isContinuityDisplay:", (self, orig) => {
  const r = orig(); if (!r || !apps()) return;
  return safe("bar position", () => {
    const turned = self.call("currentInterfaceOrientation"), at = o => r.call("preferredBarPositionForOrientation:", o);
    if (turned === 3 || turned === 4 || !camera(self.call("_windowScene")) || at(1) !== TRAILING) return;
    const landscape = at(3) === at(4) ? at(3) : 1;
    return resolvers[landscape] = resolvers[landscape] || cls("_UISceneBarPositionResolver").call("alloc").call("initWithPreferredBarPositionForPortrait:landscape:", LEFT, landscape);
  });
});
// Which corners are taken: this moves an app's buttons below cluster and camera. SpringBoard has one maker for the cluster's
// corner and one for the camera's, used for the cover display only. Corner insets are {top left, bottom left, bottom right,
// top right}, a width and a height each, for portrait, landscape left, upside down and landscape right. (The general init
// method behind both cannot be hooked from a script: the list of its argument types is too long for jinsb.)
const corners = {};                   // the same object for the same numbers: SpringBoard compares it with the one the scene has
function cornerResolver(cluster, w, h) {
  const key = [cluster, w, h, on("cameraApps")].join(); if (corners[key]) return corners[key];
  const cam = cluster ? [84, 82] : [w, h], free = on("cameraApps") ? cam : [0, 0], none = [0, 0, 0, 0, 0, 0, 0, 0];
  const sideways = cluster ? [none, none, none] : [[0, 0, 0, 0, w, h, 0, 0], [0, 0, w, h, 0, 0, 0, 0], [w, h, 0, 0, 0, 0, 0, 0]];      // as SpringBoard has them
  return corners[key] = cls("_UISceneSafeAreaCornerInsetConcreteResolver").call("alloc").call("initWithSafeAreaCornerInsetsForPortrait:landscapeLeft:portaitUpsideDown:landscapeRight:", [w, h, 0, 0, 0, 0, ...free], ...sideways);
}
for (const [maker, cluster] of [["initForSpringBoardWithCoverDisplayStatusBarCornerOfSize:", true], ["initForSpringBoardWithCoverDisplayCutoutCornerOfSize:", false]])
  hook("_UISceneSafeAreaCornerInsetConcreteResolver", maker, (self, orig, size) => {
    const own = safe("corners", () => size[0] > 20 && size[0] < 140 && apps() && closed() ? cornerResolver(cluster, size[0], size[1]) : null);
    if (own) return own;
    orig();
  });
// the cluster's column
hook("_UISceneSafeAreaEdgeInsetConcreteResolver", "initWithRotatingSafeAreaEdgeInsetsForPortrait:landscapeLeft:", (self, orig, p, l) => {
  if (safe("edges", () => p[3] > 60 && p[3] < 120 && !p[1] && !p[0] && !p[2] && apps() && closed())) p = [p[0], p[3], p[2], 0];
  orig(p, l);
});
hook("SBSceneRegionsUpdater", "_statusBarOcclusionFrame", (self, orig) => {
  const f = orig();
  return safe("occlusion", () => apps() && cover && f[2] > 0 && f[2] < 140 && f[0] > cover[0] / 2 && near(f[0] + f[2], cover[0], 1) && camera(self.call("windowScene")) ? [cover[0] - (f[0] + f[2]), f[1], f[2], f[3]] : undefined);
});
const known = [];
function tellApps() {                 // every app that has a page gets its values again
  for (const view of views("SBDeviceApplicationSceneView")) safe("app", () => {
    if (!camera(sceneOf(view))) return;
    const handle = view.call("sceneHandle"); if (!handle) return;
    if (known.length < 40 && !known.some(h => same(h, handle))) { known.push(handle); whenGone(handle, "reevaluateSafeAreaSettingsUsingAnimationSettings:", 0); }
    handle.call("reevaluateSafeAreaSettingsUsingAnimationSettings:", null);
  });
  const Switcher = cls("SBMainSwitcherWindow");
  for (const bar of views("STUIStatusBar_Wrapper")) safe("app cluster", () => { const w = bar.call("window"); if (w && Switcher && Number(w.call("isKindOfClass:", Switcher))) moveAppCluster(bar); });
}

// ---- the gesture: two taps on the edge everything should go to ----
// A script cannot add a method for the recognizer to call. So it calls one of an object that is there for nothing else.
let strip = null, bell = null;
hook("NSUndoManager", "removeAllActions", (self, orig) => {
  orig(); if (!bell || !same(self, bell)) return;
  side = !side; log("two taps: to the " + (side ? "left" : "right"));
  safe("feedback", () => cls("UIImpactFeedbackGenerator").call("alloc").call("initWithStyle:", 1).call("impactOccurred"));
  // jinsb versions that know setPref() keep the side as the setting too; its onPrefs() then finds nothing to change
  if (typeof setPref === "function") setPref("left", side); else sideAsked = on("left");
  after(0.02, () => apply(true));
});
function gesture() {
  const want = running && on("gesture") && !!cover;
  if (!strip) {
    const root = want && roots.find(r => camera(sceneOf(r))); if (!root) return;
    strip = cls("UIWindow").call("alloc").call("initWithWindowScene:", sceneOf(root));
    strip.call("setWindowLevel:", 1099); strip.call("setBackgroundColor:", cls("UIColor").call("clearColor"));
    bell = cls("NSUndoManager").call("alloc").call("init");
    const tap = cls("UITapGestureRecognizer").call("alloc").call("initWithTarget:action:", bell, "removeAllActions");
    tap.call("setNumberOfTapsRequired:", 2); strip.call("addGestureRecognizer:", tap); whenGone(strip, "setHidden:", 1);
  }
  strip.call("setFrame:", [side && cover ? cover[0] - EDGE : 0, 120, EDGE, 280]);        // above a keyboard's keys
  if (!!Number(strip.call("isHidden")) === want) strip.call("setHidden:", !want);
}

// When the dock changes its edge SpringBoard can move the home screen by the dock's width for a moment and round the page
// down. So the page is kept for a moment after the side has changed, unless a finger moves it.
let held = null, heldPage = 0, heldUntil = 0;
function holdPage() {
  const root = roots.find(r => safe("page", () => camera(sceneOf(r)))); if (!root) return;
  safe("page", () => { heldPage = root.call("currentPageIndex"); held = root; heldUntil = now() + 3; });
}
hook("SBFolderView", "_setCurrentPageIndex:deferringPageControlUpdate:", (self, orig, page, deferring) => {
  if (held && page !== heldPage && now() < heldUntil) safe("page", () => {
    if (!same(self, held)) return;
    const s = self.call("scrollView");
    if (["isTracking", "isDragging", "isDecelerating"].some(k => Number(s.call(k)))) heldUntil = 0; else page = heldPage;
  });
  orig(page, deferring);
});

// The search is thousands of calls: the views are kept, and looked for again when one has left its window.
function search() {
  docks = views("SBFloatingDockView"); roots = views("SBRootFolderView"); bars = views("SBStatusBarWindow"); library = views("_SBHLibraryPodIconListView"); today = []; islands = [];
  const List = cls("SBIconListView"), Island = cls("SBSystemApertureViewController");
  for (const content of views("_SBHTodayContentView")) safe("widgets", () => { for (const v of content.call("subviews")) if (Number(v.call("isKindOfClass:", List))) today.push(v); });
  for (const pill of views("SBSystemApertureContainerView")) safe("island", () => {
    let r = pill; for (let i = 0; r && i < 12 && !Number(r.call("isKindOfClass:", Island)); i++) r = r.call("nextResponder");
    if (r && Number(r.call("isKindOfClass:", Island)) && !islands.some(i => same(i, r))) islands.push(r);
  });
  searched = now(); log("found " + docks.length + " dock(s), " + roots.length + " home screen(s), " + bars.length + " status bar(s), " + islands.length + " island(s)");
}
let last = null;
function apply(tell) {
  if (!docks.length || !roots.length || now() - searched > 300 || docks.some(d => { try { return !d.call("window"); } catch (e) { return true; } })) search();
  for (const r of roots) camera(sceneOf(r));
  const is = left(), turned = last !== null && last !== is, want = is ? LEFT : RIGHT; last = is;
  if (turned) { holdPage(); place(true); }
  for (const dock of docks) safe("dock", () => {
    const scene = sceneOf(dock); if (!camera(scene)) return;
    const c = scene.call("floatingDockController"), edge = c ? c.call("dockEdge") : 0; if (edge !== want && (edge === LEFT || edge === RIGHT)) c.call("setDockEdge:animated:", want, true);
  });
  for (const root of roots) safe("home screen", () => {
    const window = root.call("window"), cam = camera(path(window, "windowScene")), b = window && window.call("bounds"); if (!cam || !upright(b[2], b[3])) return;
    const edge = root.call("dockEdge"); if (edge !== want && (edge === LEFT || edge === RIGHT)) { root.call("setDockEdge:", want); root.call("setNeedsLayout"); }
    grid(root.call("iconListViews"), 54, below(cam));
  });
  for (const list of library) safe("library", () => { if (camera(sceneOf(list))) grid([list], 20, 0); });
  for (const list of today) safe("widgets", () => { const cam = camera(sceneOf(list)); if (cam) grid([list], 54, below(cam)); });
  if (!turned) place(false);
  safe("gesture", gesture);
  if (turned) for (const bar of views("SBHSearchBar")) safe("search field", () => bar.call("setNeedsLayout"));
  if (tell) tellApps();
}

let first = true, wasClosed = false;
function tick() {
  apply(first && apps());
  const is = closed(); if (!first && is && !wasClosed && apps()) tellApps();
  wasClosed = is; first = false;
}
after(0.5, tick); every(4, tick);
// Without setPref() setting and side can differ after two taps: then only a change of the setting itself counts.
let sideAsked = null;
onPrefs(() => {
  const p = on("left"); if (sideAsked !== p) { sideAsked = null; side = p; }
  apply(true);
});
onSwitch(is => { running = is; apply(true); });
