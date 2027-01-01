// node tests/dock5keeper.test.js - Dock5 Keeper against stand-ins for SpringBoard's icon model.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let timers = [], out = "", switchFn, prefsFn;
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => sel === "valueForKey:" ? vars[a[0]] : (assert(sel in methods, "no method " + sel), methods[sel](...a)) });
const icon = (id, bundle = id) => obj({ nodeIdentifier: () => id, applicationBundleID: () => bundle, leafIdentifier: () => bundle, folder: () => null });
const phone = icon("com.apple.mobilephone"), safari = icon("com.apple.mobilesafari"), music = icon("com.apple.Music"), mail = icon("com.apple.mobilemail"), camera = icon("com.apple.camera");
let dockIcons = [phone, safari, music, mail, camera], homeIcons = [], maxDock = 5;
const dock = obj({
  icons: () => dockIcons.slice(),
  numberOfIcons: () => dockIcons.length,
  maxNumberOfIcons: () => maxDock,
  isFull: () => dockIcons.length >= maxDock,
  "iconAtIndex:": i => dockIcons[i],
  "directlyContainsIcon:": ic => dockIcons.includes(ic),
  "insertIcon:atIndex:": (ic, i) => { assert(!dockIcons.includes(ic), "duplicate dock icon"); dockIcons.splice(i, 0, ic); out += "I"; },
  "addIcon:": ic => { dockIcons.push(ic); }
});
const home = obj({
  icons: () => homeIcons.slice(),
  numberOfIcons: () => homeIcons.length,
  "directlyContainsIcon:": ic => homeIcons.includes(ic),
  "removeIcon:": ic => { homeIcons = homeIcons.filter(x => x !== ic); out += "R"; },
  "addIcon:": ic => { homeIcons.push(ic); }
});
const root = obj({
  lists: () => [home],
  "listContainingIcon:": ic => homeIcons.includes(ic) ? home : dockIcons.includes(ic) ? dock : null,
  "iconWithIdentifier:": id => [...dockIcons, ...homeIcons].find(ic => ic.call("nodeIdentifier") === id || ic.call("applicationBundleID") === id) || null
});
const model = obj({
  rootFolder: () => root,
  "leafIconForIdentifier:": id => [...dockIcons, ...homeIcons].find(ic => ic.call("applicationBundleID") === id || ic.call("nodeIdentifier") === id) || null,
  "expectedIconForDisplayIdentifier:": id => model.call("leafIconForIdentifier:", id),
  markIconStateDirty: () => { out += "D"; },
  saveIconStateIfNeeded: () => { out += "S"; return true; },
  layout: () => { out += "L"; }
});
const listView = obj({ window: () => ({}), model: () => dock, setIconsNeedLayout: () => {}, layoutIconsNow: () => { out += "V"; } });
const manager = obj({ iconModel: () => model, floatingDockListView: () => listView, dockListView: () => listView });
const controller = obj({ iconManager: () => manager, dockListView: () => listView, model: () => model });
const IconController = { call: sel => { assert(sel === "sharedInstance"); return controller; } };
const prefs = { fifthBundle: "", fifthId: "", fifthSavedBundle: "" };
const ctx = {
  cls: n => n === "SBIconController" ? IconController : null,
  views: () => { out += "Q"; return [listView]; },
  pref: k => prefs[k],
  setPref: (k, v) => { prefs[k] = v; if (prefsFn) prefsFn(); },
  log: m => { out += "l"; logs.push(String(m)); },
  every: (s, fn) => { assert(s === 4); timers.push(fn); return () => { timers = timers.filter(t => t !== fn); }; },
  onSwitch: fn => { switchFn = fn; },
  onPrefs: fn => { prefsFn = fn; },
  device: { duo: true },
  Number, Object, String, Array
};
const logs = [];
vm.runInNewContext(fs.readFileSync(__dirname + "/../tweaks/Dock5Keeper/tweak.js", "utf8"), ctx);
const tick = () => timers.slice().forEach(fn => fn());
const expect = (name, want) => { assert.strictEqual(out, want, name + " got " + JSON.stringify(out) + " logs " + JSON.stringify(logs)); out = ""; logs.length = 0; console.log("ok   " + name); };

assert.strictEqual(prefs.fifthId, "com.apple.camera");
assert.strictEqual(prefs.fifthSavedBundle, "com.apple.camera");
expect("five dock icons save the fifth", "l");

tick(); expect("a full five-icon dock is left alone", "");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 5;
tick();
assert.deepStrictEqual(dockIcons.map(ic => ic.call("nodeIdentifier")), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail", "com.apple.camera"]);
assert.deepStrictEqual(homeIcons, []);
expect("four icons and room for five puts the fifth back", "RIDSLVl");

tick(); expect("the restored dock is not changed again", "");

dockIcons = [phone, safari, music, mail, camera]; homeIcons = [];
maxDock = 4; dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
tick();
assert.strictEqual(dockIcons.length, 4); assert.strictEqual(homeIcons.length, 1);
expect("a four-slot dock is left alone", "");

maxDock = 5; prefs.fifthBundle = "com.apple.camera"; prefs.fifthId = "com.apple.mobilesafari";
homeIcons = [camera]; dockIcons = [phone, safari, music, mail];
tick();
assert.strictEqual(dockIcons[4].call("nodeIdentifier"), "com.apple.camera");
expect("manual bundle id overrides the saved icon", "RIDSLVl");

prefs.fifthBundle = ""; prefs.fifthId = "com.apple.camera";
dockIcons = [phone, safari, music, mail]; homeIcons = [];
tick();
expect("a missing fifth icon is logged once", "l");
tick(); expect("the missing icon is not logged again", "");

switchFn(false); out = ""; logs.length = 0;
dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
tick();
assert.strictEqual(homeIcons.length, 1);
expect("switched off: the timer stops", "");

switchFn(true);
assert.strictEqual(dockIcons.length, 5);
expect("switched on: the fifth icon is restored", "RIDSLVl");
assert(!out.includes("Q"));
console.log("all checks passed");
