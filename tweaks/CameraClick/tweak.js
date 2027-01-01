// CameraClick - one, two and three clicks of Camera Control, and a hold.
// The hook sits on the action of the button's own gesture recognizer, so a click is seen on the Lock Screen and with
// the display off too. iOS handles every press first, except while a camera app is in front and a two- or three-click
// slot can switch or close that camera: then the press is held back so the first click is not a shutter.
const app = cls("UIApplication").sharedApplication();
const SLOTS = ["one", "two", "three"];
const APPLE = "com.apple.camera", HALIDE = "com.chromanoir.Zeit";
// Used only when Match Action Button cannot read SpringBoard's timeout. This is the one-second hold the original
// CameraClick already used when it showed the Action Button; SpringBoard's own default longPressTime was not recovered
// from the iOS 26.1 decompile (SBActionButtonParameters copies an unnamed constant).
const HOLD_FALLBACK = 1;
// A click is shorter than this. A longer press while a camera app is in front is handed back, so click-and-hold can
// still start a video. This is not the Action Button hold.
const PASS_HOLD = 0.22;
const APPS = {
  "Apple Camera": APPLE, Halide: HALIDE, "Blackmagic Camera": "com.blackmagic-design.DaVinciCamera",
  Kino: "camera.lux.kino", ProCamera: "com.cocologics.ProCamera", Obscura: "com.benricemccarthy.obscura-3"
};
const BUILTIN = [APPLE, HALIDE, APPS["Blackmagic Camera"], APPS.Kino, APPS.ProCamera, APPS.Obscura];
let clicks = 0, turn = 0, held = false, waiting = null, shown = 0, holdSeq = 0, heldLong = false, loggedHold = false, ours = false;
let passing = false, intercept = false, passHold = false, passSeq = 0, cameFrom = "", cameLocked = false, pending = [];
const ivar = (obj, key) => obj.call("valueForKey:", key);
const on = key => { const v = pref(key); return v === true || Number(v) === 1; };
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
function bundleFor(what, slot) {
  if (what === "Camera") return APPLE;
  if (what === "Halide") return HALIDE;
  if (what !== "Open app") return null;
  const choice = pref(slot + "App") || "Halide";
  if (choice === "Custom") {
    const id = String(pref(slot + "Bundle") || "").trim();
    return id || null;
  }
  return APPS[choice] || null;
}
function markedCamera(bundle) {
  if (!bundle) return false;
  for (const slot of ["one", "two", "three", "hold"]) {
    if (pref(slot) !== "Open app" || pref(slot + "App") !== "Custom" || !on(slot + "Camera")) continue;
    const id = String(pref(slot + "Bundle") || "").trim();
    if (id && (bundle === id || bundle.indexOf(id + ".") === 0)) return true;
  }
  return false;
}
// A camera app is one of the built-in camera bundle ids, a Lock Screen capture extension of one of those ids, or a
// custom bundle id whose slot has Treat as camera app turned on. Other Open app targets are ordinary apps.
function isCameraApp(bundle) {
  if (!bundle) return false;
  for (const id of BUILTIN) if (bundle === id || bundle.indexOf(id + ".") === 0) return true;
  return markedCamera(bundle);
}
function sameApp(a, b) { return !!a && !!b && (a === b || a.indexOf(b + ".") === 0 || b.indexOf(a + ".") === 0); }
function slotCamera(slot) {
  const bundle = bundleFor(pref(slot), slot);
  return bundle && isCameraApp(bundle) ? bundle : null;
}
function canCameraCombo() { return !!(slotCamera("two") || slotCamera("three")); }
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
function uiLocked() {
  try {
    const mgr = cls("SBLockScreenManager"), shared = mgr && mgr.call("sharedInstance");
    return !!(shared && Number(shared.call("isUILocked")));
  } catch (e) { return false; }
}
function quitApp(bundle) {
  if (!bundle) return false;
  try {
    const FBS = cls("FBSSystemService"), svc = FBS && FBS.call("sharedService");
    if (svc) { svc.call("terminateApplication:forReason:andReport:withDescription:", bundle, 1, false, "CameraClick"); return true; }
  } catch (e) { log("quit " + bundle + ": " + e); }
  return false;
}
function goHome() {
  try { app.call("_simulateHomeButtonPress"); }
  catch (e) {
    try { app.call("_simulateHomeButtonPressWithCompletion:", null); }
    catch (e2) { log("Home Screen: " + e2); }
  }
}
function stamp() {
  try {
    const info = cls("NSProcessInfo"), proc = info && info.call("processInfo");
    if (proc) return Math.round(Number(proc.call("systemUptime")) * 24e6);
  } catch (e) {}
  return Date.now();
}
// orig() cannot be called after the hook returns, so a held-back click is replayed by asking the button to handle a
// fresh down and up. Whether that path is the one that delivers the shutter is not tested on a phone.
function replayClick(button) {
  const down = stamp();
  passing = true;
  try {
    button.call("_handleButtonDownAtTimestamp:isAccessibilityEvent:", down, true);
    button.call("_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", stamp(), down, true);
  } catch (e) { log("could not replay Camera Control click: " + e); }
  passing = false;
}
function replayPending(button) {
  const n = pending.length; pending = [];
  for (let i = 0; i < n; i++) replayClick(button);
}
function rememberOrigin() {
  const front = frontBundle();
  if (isCameraApp(front)) return;
  cameFrom = front;
  cameLocked = uiLocked();
}
function leaveCamera(bundle) {
  quitApp(bundle);                                         // closing ends the camera app; Quit applies to a switch
  if (cameLocked || uiLocked()) { cameFrom = ""; cameLocked = false; return; }
  if (cameFrom && !isCameraApp(cameFrom)) launchNormally(cameFrom);
  else goHome();
  cameFrom = "";
}
function runShortcut(slot) {
  const name = String(pref(slot + "Shortcut") || "").trim();
  if (!name) return log("no shortcut name for " + slot);
  try {
    const url = cls("NSURL").call("URLWithString:", "shortcuts://run-shortcut?name=" + encodeURIComponent(name));
    app.call("openURL:options:completionHandler:", url, {}, null);
  } catch (e) { log("shortcut: " + e); }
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
    const before = frontBundle();
    try { button.call("simulateClickActivationLaunchForBundleIdentifier:completion:", bundle, null); }
    catch (e) { log("Camera Control launch of " + bundle + ": " + e); launchNormally(bundle); return; }
    if (bundle !== APPLE) after(0.4, () => {
      const nowFront = frontBundle();
      if (sameApp(nowFront, bundle)) return;
      if (nowFront && nowFront !== before) return;          // another app came forward; do not steal it back
      launchNormally(bundle);
    });
  };
  const scene = button.call("_captureButtonWindowScene"), light = scene && scene.call("backlightController");
  const dark = light && !Number(light.call("screenIsOn"));
  open();
  if (dark) after(0.5, open);
}
function switchCamera(button, from, to) {
  if (on("quitCamera")) quitApp(from);
  openCamera(button, to);
}
function performAction(what, button, slot) {
  if (what === "Action Button") actionButton();
  else if (what === "Flashlight") flashlight();
  else if (what === "Silent Mode") silentMode();
  else if (what === "Shortcut") runShortcut(slot);
  else if (what === "ClipLog") clipLog();
  else {
    const bundle = bundleFor(what, slot);
    if (what === "Open app" && !bundle) return log("no bundle id for Open app");
    if (!bundle) return;
    const front = frontBundle();
    // Switch and same-combo close apply only when the app in front is a camera app and this slot opens a camera app.
    if (isCameraApp(front) && isCameraApp(bundle)) {
      if (sameApp(front, bundle)) leaveCamera(front);
      else switchCamera(button, front, bundle);
      return;
    }
    if (isCameraApp(bundle)) rememberOrigin();
    if (held) waiting = () => openCamera(button, bundle); else openCamera(button, bundle);
  }
}
function perform(count, button) { performAction(pref(SLOTS[count - 1]), button, SLOTS[count - 1]); }
function settleCamera(count, button) {
  const slot = SLOTS[count - 1], target = slotCamera(slot), front = frontBundle();
  if (count >= 2 && target && isCameraApp(front)) {
    pending = [];
    if (sameApp(front, target)) leaveCamera(front);
    else switchCamera(button, front, target);
    intercept = false;
    return;
  }
  // One click, or a combo that is not a camera switch or close: give the clicks back to the camera app.
  replayPending(button);
  intercept = false;
}
function clicked(button) {
  const mine = ++turn, count = ++clicks;
  const act = () => {
    if (mine !== turn) return;
    clicks = 0;
    if (intercept) settleCamera(count, button);
    else perform(count, button);
  };
  if (count >= last()) act(); else after(Number(pref("wait")) / 1000, act);
}

const ok = hook("SBCaptureHardwareButton", "_captureButtonGestureRecognizerAction:", (self, orig, recognizer) => {
  const state = Number(recognizer.call("state"));       // 1 pressed, 3 released, 4 cancelled
  if (passing) return orig();
  const front = frontBundle();
  const watch = isCameraApp(front) && canCameraCombo() && last() >= 2;
  if (state === 1) {
    held = true;
    heldLong = false;
    passHold = false;
    if (watch) {
      intercept = true;
      turn++;
      const mine = ++passSeq;
      after(PASS_HOLD, () => {
        if (mine !== passSeq || !held || passHold) return;
        passHold = true;
        clicks = 0;
        turn++;
        pending = [];
        passing = true;
        try { self.call("_handleButtonDownAtTimestamp:isAccessibilityEvent:", stamp(), true); }
        catch (e) { log("could not pass Camera Control hold: " + e); }
        passing = false;
      });
      return;                                          // hold the press back: a second click may still come
    }
    orig();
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
  } else if (state === 3 || state === 4) {
    held = false;
    passSeq++;
    holdSeq++;
    const go = waiting; waiting = null;
    if (passHold) {
      passHold = false;
      intercept = false;
      passing = true;
      try { self.call("_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:", stamp(), stamp(), true); }
      catch (e) { log("could not finish Camera Control hold: " + e); }
      passing = false;
      if (go) after(0.05, go);
      return;
    }
    if (watch || intercept) {
      if (state === 3) { pending.push(1); clicked(self); }
      else { pending = []; clicks = 0; intercept = false; }
      if (go) after(0.05, go);
      return;
    }
    orig();
    if (!ours) { if (go) after(0.05, go); return; }
    ours = false;
    if (heldLong) { heldLong = false; if (go) after(0.05, go); return; }   // a hold is not a click
    clicked(self);
    if (go) after(0.05, go);
  } else orig();
});
if (!ok) log("no Camera Control on this iPhone");
