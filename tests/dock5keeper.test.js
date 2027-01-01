// node tests/dock5keeper.test.js - Dock5 Restore against stand-ins for SpringBoard's icon model.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let pending = [], out = "", switchFn, insertMode = "move";
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => {
  if (sel === "valueForKey:") return vars[a[0]];
  if (sel === "respondsToSelector:") return a[0] in methods;
  assert(sel in methods, "no method " + sel);
  return methods[sel](...a);
} });
const icon = (id, bundle = id) => obj({ nodeIdentifier: () => id, applicationBundleID: () => bundle, leafIdentifier: () => bundle, folder: () => null });
const phone = icon("com.apple.mobilephone"), safari = icon("com.apple.mobilesafari"), music = icon("com.apple.Music"), mail = icon("com.apple.mobilemail"), camera = icon("com.apple.camera"), maps = icon("com.apple.Maps");
const icons = { "com.apple.mobilephone": phone, "com.apple.mobilesafari": safari, "com.apple.Music": music, "com.apple.mobilemail": mail, "com.apple.camera": camera, "com.apple.Maps": maps };
let dockIcons = [phone, safari, music, mail, camera], homeIcons = [maps], maxDock = 5, editing = false, dragging = false, folderOpen = false;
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
  "removeIcon:": () => { out += "X"; assert(false, "must not call removeIcon:"); },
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
  "removeIcon:": () => { out += "X"; assert(false, "must not call removeIcon:"); },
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
  layout: () => { out += "X"; assert(false, "must not relayout icons"); }
});
const listView = obj({ window: () => ({}), model: () => dock });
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
  views: () => [listView],
  pref: k => prefs[k],
  setPref: (k, v) => { prefs[k] = v; },
  log: m => { out += "l"; logs.push(String(m)); },
  every: () => { assert(false, "must not poll on a steady timer"); },
  hook: () => { assert(false, "must not hook SpringBoard"); },
  after: (s, fn) => { assert.strictEqual(s, 0.25); pending.push(fn); },
  onSwitch: fn => { switchFn = fn; },
  onPrefs: () => { assert(false, "must not watch preference changes"); },
  device: { duo: true },
  Date, Number, Object, String, Array
};
vm.runInNewContext(fs.readFileSync(__dirname + "/../tweaks/Dock5Keeper/tweak.js", "utf8"), ctx);
const flush = () => { const due = pending; pending = []; due.forEach(fn => fn()); };
const expect = (name, want) => { assert.strictEqual(out, want, name + " got " + JSON.stringify(out) + " logs " + JSON.stringify(logs)); out = ""; logs.length = 0; console.log("ok   " + name); };
const ids = list => list.map(ic => ic.call("nodeIdentifier"));

assert.strictEqual(prefs.fifthId, "com.apple.camera");
assert.strictEqual(pending.length, 0);
expect("five dock icons save the fifth and stop", "l");

dockIcons = [phone, safari, music, mail, maps];
switchFn(true);
assert.strictEqual(prefs.fifthId, "com.apple.Maps");
expect("a later injection saves the icon now in the fifth slot", "l");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera, maps]; maxDock = 4;
prefs.fifthId = "com.apple.camera"; prefs.fifthBundle = "";
switchFn(true);
assert(pending.length > 0, "a four-slot dock keeps the short check");
out = ""; logs.length = 0;
maxDock = 5; insertMode = "move";
flush();
assert.deepStrictEqual(ids(dockIcons), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail", "com.apple.camera"]);
assert.strictEqual(pending.length, 0);
expect("the one check restores once Dock5 widens the dock", "IDSl");

prefs.fifthBundle = "com.apple.Maps";
dockIcons = [phone, safari, music, mail]; homeIcons = [camera, maps];
switchFn(true);
assert.deepStrictEqual(ids(dockIcons).slice(-1), ["com.apple.Maps"]);
assert(homeIcons.includes(camera));
expect("a typed bundle id is restored instead of the saved icon", "IDSl");
prefs.fifthBundle = "";

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "refuse";
switchFn(true);
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
expect("a refused insert leaves the icon on the Home Screen", "Il");
assert.strictEqual(pending.length, 0);

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "detach";
switchFn(true);
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
assert.strictEqual(dockIcons.includes(camera), false);
expect("an insert that drops the icon puts it back", "IBl");

dragging = true; dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "move";
switchFn(true);
assert.deepStrictEqual(homeIcons, [camera]);
expect("a drag in progress is left alone", "");
dragging = false; pending = [];

editing = true; dockIcons = [phone, safari, music, mail, camera];
switchFn(true);
assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("jiggle mode does not save or move", "");
editing = false; pending = [];

folderOpen = true; dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
switchFn(true);
expect("an open folder is left alone", "");
folderOpen = false; pending = [];

prefs.restore = false;
switchFn(true);
assert.deepStrictEqual(homeIcons, [camera]);
expect("restore automatically off does not move the icon", "");
prefs.restore = true;

dockIcons = [phone, safari, music, mail, camera]; homeIcons = [];
switchFn(true);
expect("an icon already in the dock is not moved", "");

switchFn(false); out = ""; logs.length = 0; pending = [];
dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
flush();
assert.deepStrictEqual(homeIcons, [camera]);
expect("switched off: nothing runs afterwards", "");
switchFn(true);
assert.deepStrictEqual(ids(dockIcons).slice(-1), ["com.apple.camera"]);
expect("switched on: the fifth icon is restored", "IDSl");
assert.strictEqual(pending.length, 0);
console.log("all checks passed");
