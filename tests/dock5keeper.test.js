// node tests/dock5keeper.test.js - Dock5 Keeper against stand-ins for SpringBoard's icon model.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let timers = [], out = "", switchFn, prefsFn, insertMode = "move";
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => {
  if (sel === "valueForKey:") return vars[a[0]];
  if (sel === "respondsToSelector:") return a[0] in methods;
  assert(sel in methods, "no method " + sel);
  return methods[sel](...a);
} });
const icon = (id, bundle = id) => obj({ nodeIdentifier: () => id, applicationBundleID: () => bundle, leafIdentifier: () => bundle, folder: () => null });
const phone = icon("com.apple.mobilephone"), safari = icon("com.apple.mobilesafari"), music = icon("com.apple.Music"), mail = icon("com.apple.mobilemail"), camera = icon("com.apple.camera");
const icons = { "com.apple.mobilephone": phone, "com.apple.mobilesafari": safari, "com.apple.Music": music, "com.apple.mobilemail": mail, "com.apple.camera": camera };
let dockIcons = [phone, safari, music, mail, camera], homeIcons = [], maxDock = 5, editing = false, dragging = false, folderOpen = false;
function pull(list, item) { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); }
const dock = obj({
  icons: () => dockIcons.slice(),
  numberOfIcons: () => dockIcons.length,
  maxNumberOfIcons: () => maxDock,
  isFull: () => dockIcons.length >= maxDock,
  "iconAtIndex:": i => dockIcons[i],
  "indexForIcon:": item => dockIcons.indexOf(item),
  "directlyContainsIcon:": item => dockIcons.includes(item),
  "allowsAddingIcon:": () => dockIcons.length < maxDock,
  "removeIcon:": () => { out += "X"; assert(false, "Keeper must not call removeIcon:"); },
  "insertIcon:atIndex:": (item, index) => {
    out += "I";
    if (insertMode === "refuse") return null;
    if (insertMode === "detach") { pull(homeIcons, item); pull(dockIcons, item); return null; }
    pull(homeIcons, item); pull(dockIcons, item);
    dockIcons.splice(index, 0, item);
    return item;
  }
});
const home = obj({
  icons: () => homeIcons.slice(),
  numberOfIcons: () => homeIcons.length,
  "indexForIcon:": item => homeIcons.indexOf(item),
  "directlyContainsIcon:": item => homeIcons.includes(item),
  "removeIcon:": () => { out += "X"; assert(false, "Keeper must not call removeIcon:"); },
  "insertIcon:atIndex:": (item, index) => {
    out += "B";
    pull(homeIcons, item); pull(dockIcons, item);
    homeIcons.splice(Math.max(0, index), 0, item);
    return item;
  }
});
const root = obj({
  dock: () => dock,
  "listContainingIcon:": item => dockIcons.includes(item) ? dock : homeIcons.includes(item) ? home : null
});
const model = obj({
  rootFolder: () => root,
  "leafIconForIdentifier:": id => icons[id] || null,
  markIconStateDirty: () => { out += "D"; },
  saveIconStateIfNeeded: () => { out += "S"; },
  layout: () => { out += "X"; assert(false, "Keeper must not relayout icons"); }
});
const listView = obj({ window: () => ({}), model: () => dock, setIconsNeedLayout: () => { out += "X"; }, layoutIconsNow: () => { out += "X"; } });
const manager = obj({
  iconModel: () => model, rootFolder: () => root, floatingDockListView: () => listView, dockListView: () => listView,
  isEditing: () => editing, isIconDragging: () => dragging, hasOpenFolder: () => folderOpen
});
const controller = obj({ iconManager: () => manager, model: () => model, dockListView: () => listView, isEditing: () => editing });
const IconController = { call: sel => { assert(sel === "sharedInstance"); return controller; } };
const prefs = { restore: true, fifthBundle: "", fifthId: "", fifthSavedBundle: "" };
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
const ids = list => list.map(ic => ic.call("nodeIdentifier"));

assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("five dock icons save the fifth", "l");
tick(); expect("a full five-icon dock is left alone", "");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 4;
tick(); expect("a four-slot dock resets the one restore", "");
maxDock = 5; insertMode = "move";
tick();
assert.deepStrictEqual(ids(dockIcons), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail", "com.apple.camera"]);
assert.deepStrictEqual(homeIcons, []);
expect("four icons and room for five inserts the saved icon once", "IDSl");
tick(); expect("the restore does not run again", "");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 4; tick();
maxDock = 5; insertMode = "refuse";
tick();
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
assert.deepStrictEqual(ids(dockIcons), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail"]);
expect("a refused insert leaves the icon on the Home Screen", "Il");
tick(); expect("a failed restore is not retried", "");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 4; tick();
maxDock = 5; insertMode = "detach";
tick();
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
assert.strictEqual(dockIcons.includes(camera), false);
expect("an insert that drops the icon puts it back", "IBl");

dragging = true; maxDock = 4; tick(); maxDock = 5;
dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "move";
tick();
assert.deepStrictEqual(homeIcons, [camera]); assert.strictEqual(dockIcons.length, 4);
expect("a drag in progress is left alone", "");
dragging = false;

editing = true; dockIcons = [phone, safari, music, mail, camera]; homeIcons = []; prefs.fifthId = "";
tick();
assert.strictEqual(prefs.fifthId, "");
expect("jiggle mode does not save the fifth icon", "");
editing = false; tick();
assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("after editing ends the fifth icon is saved", "l");

folderOpen = true; maxDock = 4; tick(); maxDock = 5;
dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
tick(); expect("an open folder is left alone", ""); folderOpen = false;

prefs.restore = false; maxDock = 4; tick(); maxDock = 5;
tick();
assert.deepStrictEqual(homeIcons, [camera]);
expect("restore automatically off does not move the icon", "");
prefs.restore = true;

dockIcons = [phone, safari, music, mail, camera]; homeIcons = [];
maxDock = 4; tick(); maxDock = 5; tick();
expect("an icon already in the dock is not moved", "");

switchFn(false); out = ""; logs.length = 0;
dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
tick();
assert.deepStrictEqual(homeIcons, [camera]);
expect("switched off: the timer stops", "");
switchFn(true);
assert.deepStrictEqual(ids(dockIcons).slice(-1), ["com.apple.camera"]);
expect("switched on: the fifth icon is restored", "IDSl");
assert(!out.includes("X"));
console.log("all checks passed");
