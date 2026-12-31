// node tests/cameraclick.test.js - runs the tweak against stand-ins for jinsb's functions and SpringBoard's objects.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let now = 0, timers = [], out = "", hookFn;
const step = s => { const end = now + s; for (;;) { const t = timers.filter(t => t.at <= end + 1e-9).sort((a, b) => a.at - b.at)[0]; if (!t) break; timers.splice(timers.indexOf(t), 1); now = t.at; t.fn(); } now = end; };
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => sel === "valueForKey:" ? (assert(a[0] in vars, "no key " + a[0]), vars[a[0]]) : (assert(sel in methods, "no method " + sel), methods[sel](...a)) });
// iOS's picture for Silent Mode: E for muted, e for not
const Picture = obj({ alloc: () => { let muted, delegate; const p = obj({ "initWithSource:ringerSilent:forPreviewing:": (s, m, f) => { assert(s === 0 && f === false); muted = m; return p; },
  "setDelegate:": d => { delegate = d; }, "presentForMuteChange:": m => { assert(m && delegate === ringer && ringer.vars.ringerAlertElement === p); out += muted ? "E" : "e"; } }); return p; } });
const fixed = [], device = { duo: false };
const prefs = { one: "Action Button", two: "Flashlight", three: "Silent Mode", wait: 350 };
let shownFrom = 0, shownFor = 0;
const action = obj({ "performActionsForButtonDown:": e => { assert(e === null && !action.vars.buttonActiveAssertion); action.vars.buttonActiveAssertion = {}; shownFrom = now; },
  "performActionsForButtonLongPress:": () => { out += "B"; }, "performActionsForButtonUp:": () => { assert(action.vars.buttonActiveAssertion); action.vars.buttonActiveAssertion = null; shownFor = now - shownFrom; } }, { buttonActiveAssertion: null });
const torch = obj({ "flashlightActivityElementRequestsTogglingFlashlight:": () => { out += "F"; } });
const ringer = obj({ "setRingerMuted:withFeedback:reason:clientType:": (m, f, r, c) => { assert(m === !ringer.vars.ringerMuted && f && c === 1); ringer.vars.ringerMuted = m; out += m ? "M" : "U"; }, "setValue:forKey:": (v, k) => { assert(k === "ringerAlertElement"); ringer.vars[k] = v; } }, { ringerMuted: false, ringerAlertElement: null });
let lit = true, pressed = false, cameraOpen = false, hasAction = true;
const light = obj({ screenIsOn: () => lit });
const button = obj({ "_captureButtonWindowScene": () => obj({ backlightController: () => light }),
  "simulateClickActivationLaunchForBundleIdentifier:completion:": (b, c) => { assert(b === "com.apple.camera" && c === null && !pressed, "opened while held"); if (lit) out += "C"; else { out += "w"; timers.push({ at: now + 0.1, fn: () => { lit = true; } }); } } },
  { remainingClicksDownToActivateApp: 1, clickCountToActivateApp: 1 });
const app = obj({ actionHardwareButton: () => hasAction ? action : null, appIntentsCoordinator: () => obj({}, { flashlightActivityManager: torch, ringerControl: ringer }) });
const ctx = { cls: n => n === "SBRingerAlertElement" ? Picture : (assert(n === "UIApplication"), { sharedApplication: () => app }), device, always: (...a) => fixed.push(a), pref: k => prefs[k], log: () => { out += "l"; }, after: (s, fn) => timers.push({ at: now + s, fn }),
  hook: (c, s, fn) => { assert(c === "SBCaptureHardwareButton" && s === "_captureButtonGestureRecognizerAction:"); hookFn = fn; return true; }, Number, Object };
const source = fs.readFileSync(__dirname + "/../tweaks/CameraClick/tweak.js", "utf8"); const globals = { ...ctx }; vm.runInNewContext(source, ctx);
const send = state => hookFn(button, () => { if (state === 1) { pressed = true; if (!cameraOpen) button.vars.remainingClicksDownToActivateApp--; } else { pressed = false; button.vars.remainingClicksDownToActivateApp = button.vars.clickCountToActivateApp; } }, obj({ state: () => state }));
const click = (n, hold = 0.08) => { for (let i = 0; i < n; i++) { send(1); step(hold); send(3); step(0.06); } };
const expect = (name, want) => { assert.strictEqual(out, want, name); out = ""; console.log("ok   " + name); };
click(1); expect("one click waits", ""); step(0.4); expect("one click", "B"); step(1.2); assert(!action.vars.buttonActiveAssertion && Math.abs(shownFor - 1) < 0.01); console.log("ok   shown for a second");
click(2); step(0.5); expect("two clicks", "F"); click(3); expect("three clicks act at once", "EM"); ringer.vars.ringerAlertElement = null; step(1); click(3); step(1); expect("three again", "eU"); click(3); step(1); expect("while the picture is there", "M"); ringer.vars.ringerAlertElement = null; ringer.vars.ringerMuted = false;
click(1); step(0.4); click(1); step(0.4); expect("two actions within a second", "BB"); step(2); assert(!action.vars.buttonActiveAssertion);
prefs.two = prefs.three = "Nothing"; prefs.one = "Flashlight"; send(1); expect("only one click assigned: on press", "F"); step(0.1); send(3); step(1);
prefs.one = "Camera"; send(1); step(0.1); expect("camera: not while held", ""); send(3); step(0.1); expect("camera: on release", "C"); step(1); expect("only once", "");
prefs.three = "Camera"; lit = false; click(3); step(1); expect("three clicks with the display off", "wC"); click(3); step(1); expect("and with the display on", "C");
cameraOpen = true; click(3); step(1); expect("an open camera app keeps the button", ""); cameraOpen = false;
send(1); step(0.05); send(4); step(1); expect("cancelled press still counts as one click", "C");
prefs.one = "Action Button"; hasAction = false; click(1); step(1); expect("no Action Button: a line in the log", "l");
assert.strictEqual(fixed.length, 0); hasAction = true; device.duo = true; vm.runInNewContext(source, { ...globals }); prefs.one = "Action Button"; prefs.two = prefs.three = "Nothing";
assert.deepStrictEqual(fixed, [["SBSystemActionPreviewAssertion", "isProminent", 0]]); click(1); step(0.05); expect("iPhone Duo: the action", "B"); assert(!action.vars.buttonActiveAssertion); console.log("ok   iPhone Duo: released at once, no prominent pill");
console.log("all checks passed");
