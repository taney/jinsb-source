// node tests/cameraclick.test.js - runs the tweak against stand-ins for jinsb's functions and SpringBoard's objects.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let now = 0, timers = [], out = "", hookFn;
const step = s => { const end = now + s; for (;;) { const t = timers.filter(t => t.at <= end + 1e-9).sort((a, b) => a.at - b.at)[0]; if (!t) break; timers.splice(timers.indexOf(t), 1); now = t.at; t.fn(); } now = end; };
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => sel === "valueForKey:" ? (assert(a[0] in vars, "no key " + a[0]), vars[a[0]]) : (assert(sel in methods, "no method " + sel), methods[sel](...a)) });
const Picture = obj({ alloc: () => { let muted, delegate; const p = obj({ "initWithSource:ringerSilent:forPreviewing:": (s, m, f) => { assert(s === 0 && f === false); muted = m; return p; },
  "setDelegate:": d => { delegate = d; }, "presentForMuteChange:": m => { assert(m && delegate === ringer && ringer.vars.ringerAlertElement === p); out += muted ? "E" : "e"; } }); return p; } });
const hapticInst = { call: (sel, a) => { if (sel === "initWithStyle:") { assert(a === 1); return hapticInst; } if (sel === "prepare") return; if (sel === "impactOccurred") { out += "h"; return; } assert(false, "no method " + sel); } };
const Haptic = { call: sel => { assert(sel === "alloc"); return hapticInst; } };
const NSURL = { call: (sel, s) => { assert(sel === "URLWithString:"); return { url: s }; } };
const fixed = [], device = { duo: false };
const prefs = {
  one: "ClipLog", two: "Halide", three: "Camera", hold: "Flashlight",
  oneApp: "Halide", twoApp: "Halide", threeApp: "Apple Camera", holdApp: "Halide",
  oneBundle: "", twoBundle: "", threeBundle: "", holdBundle: "",
  oneCamera: false, twoCamera: false, threeCamera: false, holdCamera: false,
  oneShortcut: "", twoShortcut: "", threeShortcut: "", holdShortcut: "",
  holdTiming: "Match Action Button", holdFor: 1.0, wait: 275, quitCamera: true
};
let clipLogRunning = true, clipLogOpen = false;
let shownFrom = 0, shownFor = 0, holdTimeout = 0.75, front = "";
const arbiter = obj({ longPressTimeout: () => holdTimeout });
const action = obj({
  "performActionsForButtonDown:": e => { assert(e === null && !action.vars.buttonActiveAssertion); action.vars.buttonActiveAssertion = {}; shownFrom = now; },
  "performActionsForButtonLongPress:": () => { out += "B"; },
  "performActionsForButtonUp:": () => { assert(action.vars.buttonActiveAssertion); action.vars.buttonActiveAssertion = null; shownFor = now - shownFrom; },
  longPressTimeout: () => holdTimeout
}, { buttonActiveAssertion: null, _buttonArbiter: arbiter, _parameters: null, _settings: null });
const torch = obj({ "flashlightActivityElementRequestsTogglingFlashlight:": () => { out += "F"; } });
const ringer = obj({ "setRingerMuted:withFeedback:reason:clientType:": (m, f, r, c) => { assert(m === !ringer.vars.ringerMuted && f && c === 1); ringer.vars.ringerMuted = m; out += m ? "M" : "U"; }, "setValue:forKey:": (v, k) => { assert(k === "ringerAlertElement"); ringer.vars[k] = v; } }, { ringerMuted: false, ringerAlertElement: null });
let lit = true, pressed = false, cameraOpen = false, hasAction = true, halideOpens = true, locked = false;
const light = obj({ screenIsOn: () => lit });
const launched = [];
const button = obj({
  "_captureButtonWindowScene": () => obj({ backlightController: () => light }),
  "simulateClickActivationLaunchForBundleIdentifier:completion:": (b, c) => {
    assert(c === null && !pressed, "opened while held");
    launched.push(b);
    if (!lit) { out += "w"; timers.push({ at: now + 0.1, fn: () => { lit = true; } }); return; }
    if (b === "com.apple.camera") { out += "C"; front = b; cameraOpen = true; }
    else if (b === "com.chromanoir.Zeit") { out += "H"; if (halideOpens) { front = b; cameraOpen = true; } }
    else { out += "O"; front = b; }
  },
  "_handleButtonDownAtTimestamp:isAccessibilityEvent:": () => { hookFn(button, () => { out += "d"; }, obj({ state: () => 1 })); },
  "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:": () => { hookFn(button, () => { out += "u"; }, obj({ state: () => 3 })); }
}, { remainingClicksDownToActivateApp: 1, clickCountToActivateApp: 1 });
const killer = obj({ "terminateApplication:forReason:andReport:withDescription:": (b, r, report, d) => { assert(r === 1 && report === false && d === "CameraClick"); out += "Q"; if (front === b) { front = ""; cameraOpen = false; } } });
const FBS = { call: sel => { assert(sel === "sharedService"); return killer; } };
const lockMgr = obj({ isUILocked: () => locked });
const Lock = { call: sel => { assert(sel === "sharedInstance"); return lockMgr; } };
const app = obj({
  actionHardwareButton: () => hasAction ? action : null,
  appIntentsCoordinator: () => obj({}, { flashlightActivityManager: torch, ringerControl: ringer }),
  "launchApplicationWithIdentifier:suspended:": (b, s) => { assert(s === false); out += "L"; front = b; launched.push("L:" + b); },
  "_accessibilityFrontMostApplication": () => front ? obj({ bundleIdentifier: () => front }) : null,
  "_simulateHomeButtonPress": () => { out += "G"; front = ""; cameraOpen = false; },
  "openURL:options:completionHandler:": (u, o, c) => { assert(c === null); out += "S"; launched.push(u.url); }
});
const ctx = {
  cls: n => n === "SBRingerAlertElement" ? Picture : n === "UIImpactFeedbackGenerator" ? Haptic : n === "NSURL" ? NSURL : n === "SBActionHardwareButtonDomain" ? null : n === "CLPanel" ? (clipLogRunning ? { name: "CLPanel" } : null) : n === "JinsbClipLogPanel" ? null : n === "FBSSystemService" ? FBS : n === "SBLockScreenManager" ? Lock : n === "NSProcessInfo" ? null : (assert(n === "UIApplication"), { sharedApplication: () => app }),
  post: name => { assert(name === "com.34306.cliplog.toggle"); out += clipLogOpen ? "p" : "P"; clipLogOpen = !clipLogOpen; },
  device, always: (...a) => fixed.push(a), pref: k => prefs[k], log: m => { out += "l"; if (m) launched.push("log:" + m); }, after: (s, fn) => timers.push({ at: now + s, fn }),
  hook: (c, s, fn) => { assert(c === "SBCaptureHardwareButton" && s === "_captureButtonGestureRecognizerAction:"); hookFn = fn; return true; },
  Number, Object, String, encodeURIComponent
};
const source = fs.readFileSync(__dirname + "/../tweaks/CameraClick/tweak.js", "utf8");
const globals = { ...ctx };
vm.runInNewContext(source, ctx);
const send = state => hookFn(button, () => { if (state === 1) { pressed = true; if (!cameraOpen) button.vars.remainingClicksDownToActivateApp--; } else { pressed = false; button.vars.remainingClicksDownToActivateApp = button.vars.clickCountToActivateApp; } }, obj({ state: () => state }));
const click = (n, hold = 0.08) => { for (let i = 0; i < n; i++) { send(1); step(hold); send(3); step(0.06); } };
const expect = (name, want) => { assert.strictEqual(out, want, name + " got " + JSON.stringify(out)); out = ""; console.log("ok   " + name); };
const resetLaunch = () => { launched.length = 0; front = ""; cameraOpen = false; locked = false; };
const away = () => { front = ""; cameraOpen = false; locked = false; };

click(1); expect("one click waits for the next click", ""); step(0.3); expect("one click default opens ClipLog", "P");
click(1); step(0.3); expect("one click while ClipLog is open closes it", "p");
click(1); step(0.3); expect("one click after close opens ClipLog again", "P");
clipLogOpen = false; clipLogRunning = false; click(1); step(0.3); expect("ClipLog not running: a line in the log", "l"); clipLogRunning = true;
click(2); step(0.5); expect("two clicks open Halide", "H"); step(0.5); expect("Halide already in front, no fallback", "");
click(3); step(1); expect("three clicks switch from Halide to Apple Camera", "QC");
click(2); step(0.5); expect("two clicks switch from Apple Camera back to Halide", "QH");
click(1); step(0.3); expect("one click in Halide is replayed as the shutter", "du");
click(2); step(0.5); expect("two clicks again close Halide and go Home", "QG");
away(); click(2); step(0.5); expect("two clicks open Halide from Home", "H");
click(1); step(0.2); click(1); step(0.5); expect("two clicks still wait after a first click, and close Halide", "QG");

away(); prefs.one = "Action Button"; prefs.two = "Flashlight"; prefs.three = "Silent Mode";
click(1); expect("one click waits", ""); step(0.4); expect("one click Action Button", "B"); step(1.2); assert(!action.vars.buttonActiveAssertion && Math.abs(shownFor - 1) < 0.01); console.log("ok   shown for a second");
click(2); step(0.5); expect("two clicks flashlight", "F"); click(3); step(1); expect("three clicks Silent Mode", "EM"); ringer.vars.ringerAlertElement = null; step(1); click(3); step(1); expect("three again", "eU"); click(3); step(1); expect("while the picture is there", "M"); ringer.vars.ringerAlertElement = null; ringer.vars.ringerMuted = false;
click(1); step(0.4); click(1); step(0.4); expect("two actions within a second", "BB"); step(2); assert(!action.vars.buttonActiveAssertion);

away(); prefs.one = "ClipLog"; prefs.two = "Halide"; prefs.three = "Camera"; prefs.hold = "Flashlight"; clipLogOpen = false;
send(1); step(0.7); expect("hold not yet at Action Button time", ""); step(0.05); expect("hold matches Action Button timeout", "hF"); send(3); step(0.5); expect("hold release is not a click", "");
send(1); step(0.2); send(3); step(0.3); expect("short press is a click, default one click ClipLog", "P"); click(1); step(0.3); expect("second click closes ClipLog", "p");
prefs.holdTiming = "Manual"; prefs.holdFor = 1.5;
send(1); step(1.4); expect("manual hold not yet", ""); step(0.1); expect("manual hold fires", "hF"); send(3); step(0.2);
prefs.holdTiming = "Match Action Button";
hasAction = false; send(1); expect("fallback logs when Action Button time cannot be read", "l"); step(0.95); expect("fallback hold not yet", ""); step(0.05); expect("fallback hold uses 1 s", "hF"); send(3); step(0.2); hasAction = true;

prefs.two = prefs.three = "Nothing"; prefs.one = "Flashlight";
click(1); step(0.5); expect("only one click assigned: fires after release", "F");
prefs.one = "Camera"; click(1); step(0.5); expect("camera: on release", "C"); step(1); expect("only once", "");
prefs.one = "ClipLog"; prefs.three = "Camera"; lit = false; away(); click(3); step(1); expect("three clicks with the display off", "wC"); click(3); step(1); expect("three clicks again close Apple Camera", "QG");
away(); lit = true; click(3); step(1); expect("and with the display on", "C");
click(1); step(0.3); expect("one click while Apple Camera is open is the shutter", "du");
away();
prefs.one = "Camera"; prefs.two = prefs.three = "Nothing";
send(1); step(0.05); send(4); step(1); expect("cancelled press still counts as one click", "C");

prefs.one = "Open app"; prefs.oneApp = "Custom"; prefs.oneBundle = "com.example.cam";
resetLaunch(); click(1); step(0.5); expect("custom app click-launch", "O"); assert.strictEqual(launched[0], "com.example.cam");
prefs.oneApp = "Blackmagic Camera"; resetLaunch(); click(1); step(0.5); expect("Blackmagic Camera", "O"); assert.strictEqual(launched[0], "com.blackmagic-design.DaVinciCamera");
prefs.one = "Shortcut"; prefs.oneShortcut = "Night Shot"; resetLaunch(); click(1); step(0.5); expect("shortcut", "S"); assert.ok(String(launched[0]).indexOf("Night%20Shot") >= 0);

prefs.one = "Halide"; halideOpens = false; front = ""; resetLaunch(); click(1); expect("Halide click-launch", "H"); step(0.5); expect("Halide fallback opens the app", "L");
halideOpens = true;

away(); prefs.one = "ClipLog"; prefs.two = "Halide"; prefs.three = "Camera"; prefs.quitCamera = true;
front = "com.apple.mobilesafari"; click(2); step(0.5); expect("Halide from Safari", "H");
click(2); step(0.5); expect("same combo closes Halide and returns to Safari", "QL");
assert.strictEqual(front, "com.apple.mobilesafari");

away(); locked = true; click(2); step(0.5); expect("Halide from the Lock Screen", "H");
click(2); step(0.5); expect("closing Halide on the Lock Screen does not launch another app", "Q");
assert.strictEqual(front, ""); locked = false;

away(); prefs.quitCamera = false; click(2); step(0.5); expect("Halide before a switch without quit", "H");
click(3); step(1); expect("switch without quitting leaves Halide running", "C");
prefs.quitCamera = true;

away(); prefs.two = "Open app"; prefs.twoApp = "Custom"; prefs.twoBundle = "com.example.notes"; prefs.twoCamera = false;
click(2); step(1); expect("non-camera Open app", "O");
click(2); step(1); expect("repeating a non-camera combo opens it again", "O");
prefs.two = "Halide"; prefs.twoApp = "Halide"; prefs.twoBundle = "";

away(); prefs.two = "Open app"; prefs.twoApp = "Custom"; prefs.twoBundle = "com.example.cam"; prefs.twoCamera = true;
click(2); step(1); expect("custom camera app", "O");
click(2); step(0.5); expect("same combo closes a custom camera app", "QG");
prefs.two = "Halide"; prefs.twoApp = "Halide"; prefs.twoBundle = ""; prefs.twoCamera = false;

away(); click(2); step(0.5); expect("Halide for hold pass-through", "H");
send(1); step(0.22); expect("hold in a camera app is handed back", "d"); send(3); expect("release finishes the handed-back hold", "u");
away();

prefs.one = "Action Button"; hasAction = false; click(1); step(1); expect("no Action Button: a line in the log", "l");
assert.strictEqual(fixed.length, 0); hasAction = true; device.duo = true; vm.runInNewContext(source, { ...globals });
prefs.one = "Action Button"; prefs.two = prefs.three = "Nothing"; prefs.holdTiming = "Match Action Button"; prefs.wait = 275;
assert.deepStrictEqual(fixed, [["SBSystemActionPreviewAssertion", "isProminent", 0]]); click(1); step(0.5); expect("iPhone Duo: the action", "B"); assert(!action.vars.buttonActiveAssertion); console.log("ok   iPhone Duo: released at once, no prominent pill");
console.log("all checks passed");
