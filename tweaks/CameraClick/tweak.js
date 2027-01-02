// CameraClick - one, two and three clicks of Camera Control, and a hold.
// The hook sits on the action of the button's own gesture recognizer, so a click is seen on the Lock Screen and with
// the display off too. iOS handles every press first; an open camera app keeps its button.
const app = cls("UIApplication").sharedApplication();
const SLOTS = ["one", "two", "three"];
const APPLE = "com.apple.camera", HALIDE = "com.chromanoir.Zeit";
// Used only when Match Action Button cannot read SpringBoard's timeout. This is the one-second hold the original
// CameraClick already used when it showed the Action Button; SpringBoard's own default longPressTime was not recovered
// from the iOS 26.1 decompile (SBActionButtonParameters copies an unnamed constant).
const HOLD_FALLBACK = 1;
const APPS = {
  "Apple Camera": APPLE, Halide: HALIDE, "Blackmagic Camera": "com.blackmagic-design.DaVinciCamera",
  Kino: "camera.lux.kino", ProCamera: "com.cocologics.ProCamera", Obscura: "com.benricemccarthy.obscura-3"
};
let clicks = 0, turn = 0, held = false, waiting = null, shown = 0, holdSeq = 0, heldLong = false, loggedHold = false, ours = false, enabled = true;
const shortcutRuns = {};
const ivar = (obj, key) => obj.call("valueForKey:", key);
const last = () => pref("three") !== "Nothing" ? 3 : pref("two") !== "Nothing" ? 2 : 1;     // the longest click that means something
const keyOf = obj => { try { return obj ? ivar(obj, "_buttonArbiter") || ivar(obj, "buttonArbiter") : null; } catch (e) { try { return ivar(obj, "buttonArbiter"); } catch (e2) { return null; } } };
function readHold(obj, sel) { try { const t = Number(obj.call(sel)); return t > 0 && t <= 10 ? t : 0; } catch (e) { return 0; } }
function actionHold() {
  try {
    const b = app.call("actionHardwareButton");
    if (b) {
      const arbiter = keyOf(b), t = arbiter && readHold(arbiter, "longPressTimeout");
      if (t) return t;
      let params = null;
      try { params = ivar(b, "_parameters") || ivar(b, "parameters"); } catch (e) { try { params = ivar(b, "parameters"); } catch (e2) {} }
      const p = params && readHold(params, "longPressTime");
      if (p) return p;
      let settings = null;
      try { settings = ivar(b, "_settings") || ivar(b, "settings"); } catch (e) { try { settings = ivar(b, "settings"); } catch (e2) {} }
      const s = settings && readHold(settings, "longPressTime");
      if (s) return s;
    }
  } catch (e) { log("Action Button hold: " + e); }
  try {
    const Domain = cls("SBActionHardwareButtonDomain");
    const root = Domain && Domain.call("rootSettings");
    const s = root && readHold(root, "longPressTime");
    if (s) return s;
  } catch (e) { log("Action Button settings: " + e); }
  if (!loggedHold) { loggedHold = true; log("Action Button hold time unavailable, using " + HOLD_FALLBACK + " s"); }
  return HOLD_FALLBACK;
}
const holdFor = () => {
  if (pref("holdTiming") === "Manual") { const s = Number(pref("holdFor")); return s >= 0.3 && s <= 3 ? s : HOLD_FALLBACK; }
  return actionHold();
};

// iPhone Duo: iOS marks a previewed action as "prominent", and that pill is too narrow for the camera of the closed
// phone and beside it. Without the mark iOS draws it around the camera, as for everything else.
if (device.duo) always("SBSystemActionPreviewAssertion", "isProminent", 0);

// iOS shows the action, in the Dynamic Island or as a banner, from Down to Up: hold the button for a second. On iPhone
// Duo the picture stays for two seconds by itself.
function actionButton() {
  const b = app.call("actionHardwareButton");
  if (!b) return log("SpringBoard has no Action Button");
  const mine = ++shown;
  if (ivar(b, "buttonActiveAssertion")) b.call("performActionsForButtonUp:", null);
  b.call("performActionsForButtonDown:", null);
  try { b.call("performActionsForButtonLongPress:", null); }
  finally {
    if (device.duo) b.call("performActionsForButtonUp:", null);
    else after(1, () => { if (mine === shown) b.call("performActionsForButtonUp:", null); });
  }
}
function flashlight() {
  ivar(app.call("appIntentsCoordinator"), "flashlightActivityManager").call("flashlightActivityElementRequestsTogglingFlashlight:", null);
}
function silentMode() {
  const ringer = ivar(app.call("appIntentsCoordinator"), "ringerControl");
  const muted = !Number(ivar(ringer, "ringerMuted"));
  // iOS's own picture in the Dynamic Island. The ringer control takes it back; while one is there it is only updated.
  const Picture = cls("SBRingerAlertElement");
  try {
    if (Picture && !ivar(ringer, "ringerAlertElement")) {
      const p = Picture.call("alloc").call("initWithSource:ringerSilent:forPreviewing:", 0, muted, false);
      p.call("setDelegate:", ringer);
      ringer.call("setValue:forKey:", p, "ringerAlertElement");
      p.call("presentForMuteChange:", true);
    }
  } catch (e) { log("no picture for Silent Mode: " + e); }
  ringer.call("setRingerMuted:withFeedback:reason:clientType:", muted, true, "CameraClick", 1);
}
function haptic() {
  try {
    const G = cls("UIImpactFeedbackGenerator");
    if (!G) return;
    const g = G.call("alloc").call("initWithStyle:", 1);
    g.call("prepare");
    g.call("impactOccurred");
  } catch (e) { log("no haptic: " + e); }
}
function asList(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const n = Number(raw.call("count")), out = [];
    for (let i = 0; i < n; i++) out.push(raw.call("objectAtIndex:", i));
    return out;
  } catch (e) { return []; }
}
function looksLikeBundle(text) { return /^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(text); }
function bundleNamed(name) {
  const C = cls("SBApplicationController");
  if (!C) { log("no app named " + name); return null; }
  let list = [];
  try {
    const ctl = C.call("sharedInstance");
    list = asList(ctl.call("allInstalledApplications"));
    if (!list.length) list = asList(ctl.call("allApplications"));
  } catch (e) { log("could not look up " + name + ": " + e); return null; }
  const want = name.toLowerCase(), hits = [];
  for (const item of list) {
    let display = "", id = "";
    try { display = String(item.call("displayName") || "").trim(); id = String(item.call("bundleIdentifier") || "").trim(); } catch (e) {}
    if (display && id && display.toLowerCase() === want && hits.indexOf(id) < 0) hits.push(id);
  }
  if (hits.length === 1) return hits[0];
  if (!hits.length) log("no app named " + name);
  else log("more than one app is named " + name);
  return null;
}
function bundleFor(what, slot) {
  if (what === "Camera") return APPLE;
  if (what === "Halide") return HALIDE;
  if (what !== "Open app") return null;
  const choice = pref(slot + "App") || "Halide";
  if (choice === "Custom") {
    const id = String(pref(slot + "Bundle") || "").trim();
    if (!id) return null;
    if (looksLikeBundle(id)) return id;
    return bundleNamed(id);
  }
  return APPS[choice] || null;
}
function launchNormally(bundle) {
  try { app.call("launchApplicationWithIdentifier:suspended:", bundle, false); }
  catch (e) { log("could not open " + bundle + ": " + e); }
}
function frontBundle() {
  try {
    const front = app.call("_accessibilityFrontMostApplication");
    return front ? String(front.call("bundleIdentifier") || "") : "";
  } catch (e) { return ""; }
}
const on = key => { const v = pref(key); return v === true || Number(v) === 1; };
function isCameraApp(bundle) {
  if (!bundle) return false;
  for (const id of [APPLE, HALIDE, APPS["Blackmagic Camera"], APPS.Kino, APPS.ProCamera, APPS.Obscura]) {
    if (bundle === id || bundle.indexOf(id + ".") === 0) return true;
  }
  for (const slot of ["one", "two", "three", "hold"]) {
    if (pref(slot) !== "Open app" || pref(slot + "App") !== "Custom" || !on(slot + "Camera")) continue;
    const id = String(pref(slot + "Bundle") || "").trim();
    if (id && (bundle === id || bundle.indexOf(id + ".") === 0)) return true;
  }
  return false;
}
function uiLocked() {
  try {
    const mgr = cls("SBLockScreenManager"), shared = mgr && mgr.call("sharedInstance");
    return !!(shared && Number(shared.call("isUILocked")));
  } catch (e) { return false; }
}
function quitApp(bundle) {
  try {
    const FBS = cls("FBSSystemService"), svc = FBS && FBS.call("sharedService");
    if (!svc) return log("FBSSystemService is missing");
    svc.call("terminateApplication:forReason:andReport:withDescription:", bundle, 1, false, "CameraClick");
    log("quit " + bundle + " after the lock button");
  } catch (e) { log("quit " + bundle + ": " + e); }
}
// Side button only. iOS 16 lock flow: SBLockHardwareButton singlePress: -> SBLockHardwareButtonActions
// performSinglePressAction -> SBSleepWakeHardwareButtonInteraction consumeSinglePressUp -> _performSleep ->
// SBScreenSleepCoordinator sleepAndLockUIFromSource:lockOptions:completion:. Auto-lock does not go through the
// button press. lockUIFromSource:withOptions: is shared by the button and auto-lock, and the source numbers were
// not recovered for iOS 27.1, so that method is not used. A press while already locked is a wake, including a
// camera opened from the Lock Screen, and is left alone.
function quitCameraAfterLockPress(orig) {
  const wasLocked = uiLocked(), front = frontBundle();
  orig();
  if (!on("quitCameraOnLock") || wasLocked || !isCameraApp(front)) return;
  after(0.3, () => { if (uiLocked()) quitApp(front); });
}
let lockHooked = hook("SBLockHardwareButton", "singlePress:", (self, orig, sender) => quitCameraAfterLockPress(orig));
if (!lockHooked) lockHooked = hook("SBLockHardwareButton", "singlePress", (self, orig) => quitCameraAfterLockPress(orig));
if (!lockHooked) lockHooked = hook("SBLockHardwareButtonActions", "performSinglePressAction", (self, orig) => quitCameraAfterLockPress(orig));
if (!lockHooked) log("no lock-button method to watch");
function shortcutRunning(name) {
  const run = shortcutRuns[name];
  if (!run) return false;
  try { return !!Number(run.call("isRunning")); } catch (e) { return false; }
}
function runShortcutInBackground(name) {
  const Runner = cls("WFWorkflowRunnerClient"), Request = cls("WFWorkflowRunRequest"), Descriptor = cls("WFWorkflowDatabaseRunDescriptor"), Queue = cls("NSOperationQueue");
  if (!Runner || !Request || !Descriptor || !Queue) return false;
  const request = Request.call("alloc").call("initWithInput:presentationMode:", null, 1);
  request.call("setRunSource:", "action-button");
  const queue = Queue.call("mainQueue").call("underlyingQueue");
  const descriptor = Descriptor.call("alloc").call("initWithName:", name);
  const runner = Runner.call("alloc").call("initWithDescriptor:runRequest:delegateQueue:", descriptor, request, queue);
  runner.call("start");
  shortcutRuns[name] = runner;
  return true;
}
function runShortcut(slot) {
  const name = String(pref(slot + "Shortcut") || "").trim();
  if (!name) return log("no shortcut name for " + slot);
  if (shortcutRunning(name)) return log("shortcut " + name + " is still running");
  try { if (runShortcutInBackground(name)) return; }
  catch (e) { log("background shortcut: " + e); }
  try {
    const url = cls("NSURL").call("URLWithString:", "shortcuts://run-shortcut?name=" + encodeURIComponent(name));
    app.call("openURL:options:completionHandler:", url, {}, null);
  } catch (e) { log("shortcut: " + e); }
}
function screenshot() { app.call("takeScreenshot"); }
function lockPhone() { app.call("_simulateLockButtonPress"); }
function playPause() {
  const media = cls("SBMediaController");
  if (!media) return log("Play/Pause is not available");
  media.call("sharedInstance").call("togglePlayPauseForEventSource:", 0);
}
function lastApp() {
  const C = cls("SBMainSwitcherControllerCoordinator");
  if (!C) return log("Last app is not available");
  const front = frontBundle();
  const layouts = asList(C.call("sharedInstance").call("recentAppLayouts"));
  for (const layout of layouts) {
    const items = asList(layout.call("allItems"));
    for (const item of items) {
      const id = String(item.call("bundleIdentifier") || "");
      if (id && id !== front) { launchNormally(id); return; }
    }
  }
  log("no last app");
}
function controlCenter() {
  const scene = app.call("activeDisplayWindowScene") || app.call("embeddedDisplayWindowScene");
  if (!scene) return log("Control Center is not available");
  const cc = scene.call("controlCenterController");
  if (!cc) return log("Control Center is not available");
  if (Number(cc.call("isPresented"))) cc.call("dismissAnimated:", true);
  else cc.call("presentAnimated:", true);
}
// ClipLog listens for com.34306.cliplog.toggle (notify_post). jinsb's post() is that call. The built-in tweak
// registers CLPanel; the resident script registers JinsbClipLogPanel. Both show() methods close the panel when it
// is already open, so posting the notification toggles it.
function clipLog() {
  if (!cls("CLPanel") && !cls("JinsbClipLogPanel")) return log("ClipLog is not running");
  try { post("com.34306.cliplog.toggle"); }
  catch (e) { log("ClipLog: " + e); }
}
// Goes the way of a real click, so also on the Lock Screen. Two rules of iOS: the button must be released, and with the
// display off one click only turns the display on - then a second one opens the camera.
// simulateClickActivationLaunchForBundleIdentifier: takes a bundle id, so Halide or another camera app can be named.
// jinsb cannot pass the completion block, so a failed third-party launch is silent: if that app is not in front shortly
// after, SpringBoard opens it the ordinary way. That ordinary launch may ask to unlock on the Lock Screen.
function openCamera(button, bundle) {
  const open = () => {
    try { button.call("simulateClickActivationLaunchForBundleIdentifier:completion:", bundle, null); }
    catch (e) { log("Camera Control launch of " + bundle + ": " + e); launchNormally(bundle); return; }
    if (bundle !== APPLE) after(0.4, () => { if (frontBundle() !== bundle) launchNormally(bundle); });
  };
  const scene = button.call("_captureButtonWindowScene"), light = scene && scene.call("backlightController");
  const dark = light && !Number(light.call("screenIsOn"));
  open();
  if (dark) after(0.5, open);
}
function performAction(what, button, slot) {
  if (!enabled || what === "Nothing") return;
  try {
    if (what === "Action Button") actionButton();
    else if (what === "Flashlight") flashlight();
    else if (what === "Silent Mode") silentMode();
    else if (what === "Shortcut") runShortcut(slot);
    else if (what === "ClipLog") clipLog();
    else if (what === "Screenshot") screenshot();
    else if (what === "Lock") lockPhone();
    else if (what === "Play/Pause") playPause();
    else if (what === "Last app") lastApp();
    else if (what === "Control Center") controlCenter();
    else {
      const bundle = bundleFor(what, slot);
      if (what === "Open app" && !bundle) {
        if (!String(pref(slot + "Bundle") || "").trim()) log("no bundle id for Open app");
        return;
      }
      if (bundle) { if (held) waiting = () => openCamera(button, bundle); else openCamera(button, bundle); }
    }
  } catch (e) { log(what + " failed: " + e); }
}
function perform(count, button) { performAction(pref(SLOTS[count - 1]), button, SLOTS[count - 1]); }
function clicked(button) {
  const mine = ++turn, count = ++clicks;
  const act = () => { if (mine !== turn) return; clicks = 0; perform(count, button); };
  if (count >= last()) act(); else after(Number(pref("wait")) / 1000, act);
}

const ok = hook("SBCaptureHardwareButton", "_captureButtonGestureRecognizerAction:", (self, orig, recognizer) => {
  const state = Number(recognizer.call("state"));       // 1 pressed, 3 released, 4 cancelled
  orig();
  if (!enabled) return;
  if (state === 1) {
    held = true;
    heldLong = false;
    // iOS counts a press down, except when an open camera app takes it
    ours = Number(ivar(self, "remainingClicksDownToActivateApp")) !== Number(ivar(self, "clickCountToActivateApp"));
    if (ours) {
      turn++;                                          // a new press cancels a click that was still waiting
      const mine = ++holdSeq;
      after(holdFor(), () => {
        if (mine !== holdSeq || !held || heldLong) return;
        heldLong = true;
        clicks = 0;
        turn++;
        haptic();
        performAction(pref("hold"), self, "hold");
      });
    }
  } else if (state === 4) {
    held = false;
    holdSeq++;
    waiting = null;
    ours = false;
    heldLong = false;
  } else if (state === 3) {
    held = false;
    holdSeq++;
    const go = waiting; waiting = null;
    if (!ours) { if (go) after(0.05, go); return; }
    ours = false;
    if (heldLong) { heldLong = false; if (go) after(0.05, go); return; }   // a hold is not a click
    clicked(self);
    if (go) after(0.05, go);
  }
});
onSwitch(on => {
  enabled = !!on;
  if (enabled) return;
  clicks = 0;
  turn++;
  holdSeq++;
  waiting = null;
  held = false;
  heldLong = false;
  ours = false;
});
if (!ok) log("no Camera Control on this iPhone");
