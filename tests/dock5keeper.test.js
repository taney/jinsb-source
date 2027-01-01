// node tests/dock5keeper.test.js - Dock5 Keeper against stand-ins for SpringBoard's icon model.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let timers = [], out = "", switchFn, prefsFn;
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => sel === "valueForKey:" ? vars[a[0]] : (assert(sel in methods, "no method " + sel), methods[sel](...a)) });
const icon = (id, bundle = id) => obj({ nodeIdentifier: () => id, applicationBundleID: () => bundle, leafIdentifier: () => bundle, folder: () => null });
const phone = icon("com.apple.mobilephone"), safari = icon("com.apple.mobilesafari"), music = icon("com.apple.Music"), mail = icon("com.apple.mobilemail"), camera = icon("com.apple.camera");
let dockIcons = [phone, safari, music, mail, camera], homeIcons = [], maxDock = 5, editing = false, dragging = false, folder = false;
const dock = obj({
  icons: () => dockIcons.slice(),
  numberOfIcons: () => dockIcons.length,
  maxNumberOfIcons: () => maxDock,
  "iconAtIndex:": i => dockIcons[i],
  "removeIcon:": () => { out += "X"; assert(false, "Keeper must not remove a dock icon"); },
  "insertIcon:atIndex:": () => { out += "X"; assert(false, "Keeper must not insert a dock icon"); }
});
const home = obj({
  icons: () => homeIcons.slice(),
  "removeIcon:": () => { out += "X"; assert(false, "Keeper must not remove a Home Screen icon"); }
});
const model = obj({
  markIconStateDirty: () => { out += "X"; assert(false, "Keeper must not dirty the icon state"); },
  saveIconStateIfNeeded: () => { out += "X"; assert(false, "Keeper must not save a moved layout"); },
  layout: () => { out += "X"; assert(false, "Keeper must not relayout icons"); }
});
const listView = obj({ window: () => ({}), model: () => dock, setIconsNeedLayout: () => { out += "X"; }, layoutIconsNow: () => { out += "X"; } });
const manager = obj({
  iconModel: () => model, floatingDockListView: () => listView, dockListView: () => listView,
  isEditing: () => editing, isIconDragging: () => dragging, hasOpenFolder: () => folder
});
const controller = obj({ iconManager: () => manager, dockListView: () => listView, isEditing: () => editing });
const IconController = { call: sel => { assert(sel === "sharedInstance"); return controller; } };
const prefs = { fifthBundle: "", fifthId: "", fifthSavedBundle: "" };
const logs = [];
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
vm.runInNewContext(fs.readFileSync(__dirname + "/../tweaks/Dock5Keeper/tweak.js", "utf8"), ctx);
const tick = () => timers.slice().forEach(fn => fn());
const expect = (name, want) => { assert.strictEqual(out, want, name + " got " + JSON.stringify(out) + " logs " + JSON.stringify(logs)); out = ""; logs.length = 0; console.log("ok   " + name); };

assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("five dock icons save the fifth", "l");
tick(); expect("a full five-icon dock is left alone", "");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 5;
tick();
assert.deepStrictEqual(dockIcons.map(ic => ic.call("nodeIdentifier")), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail"]);
assert.deepStrictEqual(homeIcons, [camera]);
expect("four icons and room for five does not move the saved icon", "l");
tick(); expect("the missing fifth icon is not logged again", "");

dragging = true; homeIcons = [camera]; dockIcons = [phone, safari, music, mail];
tick();
assert.strictEqual(homeIcons.length, 1); assert.strictEqual(dockIcons.length, 4);
expect("a drag in progress is left alone", "");
dragging = false;

editing = true; dockIcons = [phone, safari, music, mail, camera]; prefs.fifthId = "";
tick();
assert.strictEqual(prefs.fifthId, "");
expect("jiggle mode does not save the fifth icon", "");
editing = false; tick();
assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("after editing ends the fifth icon is saved", "l");

folder = true; dockIcons = [phone, safari, music, mail]; tick(); expect("an open folder is left alone", ""); folder = false;

maxDock = 4; tick(); expect("a four-slot dock is left alone", "");

switchFn(false); out = ""; logs.length = 0;
dockIcons = [phone, safari, music, mail, camera]; prefs.fifthId = "saved";
tick();
assert.strictEqual(prefs.fifthId, "saved");
expect("switched off: the timer stops", "");
switchFn(true);
assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("switched on: the fifth icon stays saved and nothing is moved", "");
assert(!out.includes("Q") && !out.includes("X"));
console.log("all checks passed");
