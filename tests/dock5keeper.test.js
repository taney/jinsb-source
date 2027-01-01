// node tests/dock5keeper.test.js - Dock5 Keeper against stand-ins for SpringBoard's icon model.
const fs = require("fs"), vm = require("vm"), assert = require("assert");
let pending = [], out = "", switchFn, prefsFn, insertMode = "move", hooks = {};
const obj = (methods, vars = {}) => ({ vars, call: (sel, ...a) => {
  if (sel === "valueForKey:") return vars[a[0]];
  if (sel === "respondsToSelector:") return a[0] in methods;
  assert(sel in methods, "no method " + sel);
  return methods[sel](...a);
} });
const icon = (id, bundle = id) => obj({ nodeIdentifier: () => id, applicationBundleID: () => bundle, leafIdentifier: () => bundle, folder: () => null });
const phone = icon("com.apple.mobilephone"), safari = icon("com.apple.mobilesafari"), music = icon("com.apple.Music"), mail = icon("com.apple.mobilemail"), camera = icon("com.apple.camera"), maps = icon("com.apple.Maps");
const icons = { "com.apple.mobilephone": phone, "com.apple.mobilesafari": safari, "com.apple.Music": music, "com.apple.mobilemail": mail, "com.apple.camera": camera, "com.apple.Maps": maps };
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
  cls: n => n === "SBIconController" ? IconController : {},
  views: () => { out += "Q"; return [listView]; },
  pref: k => prefs[k],
  setPref: (k, v) => { prefs[k] = v; if (prefsFn) prefsFn(); },
  log: m => { out += "l"; logs.push(String(m)); },
  every: () => { assert(false, "Keeper must not poll on a steady timer"); },
  after: (s, fn) => { assert(s === 0.4 || s === 0.3, "unexpected delay " + s); pending.push(fn); },
  hook: (name, sel, fn) => { hooks[name + " " + sel] = fn; return true; },
  onSwitch: fn => { switchFn = fn; },
  onPrefs: fn => { prefsFn = fn; },
  device: { duo: true },
  Date, Number, Object, String, Array
};
vm.runInNewContext(fs.readFileSync(__dirname + "/../tweaks/Dock5Keeper/tweak.js", "utf8"), ctx);
const flush = () => { const due = pending; pending = []; due.forEach(fn => fn()); };
const expect = (name, want) => { assert.strictEqual(out, want, name + " got " + JSON.stringify(out) + " logs " + JSON.stringify(logs)); out = ""; logs.length = 0; console.log("ok   " + name); };
const ids = list => list.map(ic => ic.call("nodeIdentifier"));
const edit = on => hooks["SBHIconManager setEditing:"](manager, value => { editing = !!Number(value); }, on);
const unlock = () => hooks["SBLockScreenManager unlockUIFromSource:withOptions:"]({}, () => true, 1, null);

assert.strictEqual(prefs.fifthId, "com.apple.camera");
assert.strictEqual(pending.length, 0);
expect("five dock icons save the fifth and stop checking", "l");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 4;
switchFn(true);
assert(pending.length > 0, "a four-slot dock keeps the short start check");
out = ""; logs.length = 0;
maxDock = 5; insertMode = "move";
flush();
assert.deepStrictEqual(ids(dockIcons), ["com.apple.mobilephone", "com.apple.mobilesafari", "com.apple.Music", "com.apple.mobilemail", "com.apple.camera"]);
assert.deepStrictEqual(homeIcons, []);
assert.strictEqual(pending.length, 0);
expect("the start check restores once Dock5 widens the dock", "IDSl");

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 4;
switchFn(true); out = ""; logs.length = 0; pending = [];
maxDock = 5; insertMode = "refuse";
switchFn(true);
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
expect("a refused insert leaves the icon on the Home Screen", "Il");
assert.strictEqual(pending.length, 0);

dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; maxDock = 5; insertMode = "detach";
switchFn(true);
assert.deepStrictEqual(ids(homeIcons), ["com.apple.camera"]);
assert.strictEqual(dockIcons.includes(camera), false);
expect("an insert that drops the icon puts it back", "IBl");

dragging = true; dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "move";
switchFn(true);
assert.deepStrictEqual(homeIcons, [camera]); assert.strictEqual(dockIcons.length, 4);
expect("a drag in progress is left alone", "");
dragging = false; pending = [];

editing = true; dockIcons = [phone, safari, music, mail, maps]; homeIcons = [camera]; prefs.fifthId = "com.apple.camera";
edit(true); flush();
assert.strictEqual(prefs.fifthId, "com.apple.camera");
expect("jiggle mode does not save the fifth icon", "");
edit(false);
assert.strictEqual(prefs.fifthId, "com.apple.camera");
flush();
assert.strictEqual(prefs.fifthId, "com.apple.Maps");
expect("after editing ends the fifth icon is saved", "l");
assert.strictEqual(pending.length, 0);

folderOpen = true; dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
switchFn(true);
expect("an open folder is left alone", "");
folderOpen = false; pending = [];

prefs.restore = false; prefsFn();
assert.deepStrictEqual(homeIcons, [camera]);
expect("restore automatically off does not move the icon", "");
assert.strictEqual(pending.length, 0);
prefs.restore = true;

prefs.fifthId = "com.apple.camera"; prefs.fifthSavedBundle = "com.apple.camera";
dockIcons = [phone, safari, music, mail]; homeIcons = [camera]; insertMode = "move";
unlock();
assert.deepStrictEqual(ids(dockIcons).slice(-1), ["com.apple.camera"]);
expect("unlock restores a missing fifth icon", "IDSl");

dockIcons = [phone, safari, music, mail, camera]; homeIcons = [];
unlock();
expect("an icon already in the dock is not moved", "");

switchFn(false); out = ""; logs.length = 0; pending = [];
dockIcons = [phone, safari, music, mail]; homeIcons = [camera];
unlock(); flush();
assert.deepStrictEqual(homeIcons, [camera]);
expect("switched off: unlock does not move the icon", "");
switchFn(true);
assert.deepStrictEqual(ids(dockIcons).slice(-1), ["com.apple.camera"]);
expect("switched on: the fifth icon is restored", "IDS");
assert(!out.includes("X"));
console.log("all checks passed");
