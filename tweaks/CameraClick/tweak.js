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
let clicks = 0, turn = 0, held = false, waiting = null, shown = 0, holdSeq = 0, heldLong = false, loggedHold = false, ours = false;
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
function runShortcut(slot) {
  const name = String(pref(slot + "Shortcut") || "").trim();
  if (!name) return log("no shortcut name for " + slot);
  try {
    const url = cls("NSURL").call("URLWithString:", "shortcuts://run-shortcut?name=" + encodeURIComponent(name));
    app.call("openURL:options:completionHandler:", url, {}, null);
  } catch (e) { log("shortcut: " + e); }
}
// ClipLog listens for com.34306.cliplog.toggle (notify_post). jinsb's post() is that call. The built-in tweak
// registers CLPanel; the resident script registers JinsbClipLogPanel. The notification toggles, so an already
// open panel is left alone.
function clipLogShown() {
  try {
    const found = [].concat(views("CLPanel") || [], views("JinsbClipLogPanel") || []);
    for (const p of found) {
      const w = p.call("window");
      if (w && !Number(w.call("isHidden"))) return true;
    }
  } catch (e) {}
  return false;
}
function clipLog() {
  if (!cls("CLPanel") && !cls("JinsbClipLogPanel")) return log("ClipLog is not running");
  if (clipLogShown()) return;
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
  if (what === "Action Button") actionButton();
  else if (what === "Flashlight") flashlight();
  else if (what === "Silent Mode") silentMode();
  else if (what === "Shortcut") runShortcut(slot);
  else if (what === "ClipLog") clipLog();
  else {
    const bundle = bundleFor(what, slot);
    if (what === "Open app" && !bundle) return log("no bundle id for Open app");
    if (bundle) { if (held) waiting = () => openCamera(button, bundle); else openCamera(button, bundle); }
  }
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
  } else if (state === 3 || state === 4) {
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
if (!ok) log("no Camera Control on this iPhone");
