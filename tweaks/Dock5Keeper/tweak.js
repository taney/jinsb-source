// Dock5 Keeper - remember the fifth dock icon. Dock5 lets the iPhone Duo floating dock hold five icons.
// When Dock5 is not running, SpringBoard's four-slot dock pushes the fifth icon out. Keeper 1.1 only records that
// icon. It does not move icons: the only move available here was removeIcon: followed by insertIcon:atIndex:, and
// that pair can take an icon out of the dock and fail to put it back. It also ran from a timer during drags.
const EVERY = 4;
let running = true, stop = null, dockView = null, lastNote = "";

const text = v => String(v || "").trim();
function note(msg) { if (msg === lastNote) return; lastNote = msg; log("Dock5 Keeper: " + msg); }
function tryCall(obj, sel, ...args) {
  if (!obj) return null;
  try { return obj.call(sel, ...args); } catch (e) { return null; }
}
function flag(obj, sel) {
  const v = tryCall(obj, sel);
  if (v === null || v === undefined) return null;
  return !!Number(v) || v === true;
}
function iconKey(icon) {
  return text(tryCall(icon, "nodeIdentifier")) || text(tryCall(icon, "applicationBundleID")) || text(tryCall(icon, "leafIdentifier")) || text(tryCall(icon, "uniqueIdentifier"));
}
function iconBundle(icon) {
  return text(tryCall(icon, "applicationBundleID")) || text(tryCall(icon, "leafIdentifier"));
}
function iconsOf(model) {
  const raw = tryCall(model, "icons");
  if (Array.isArray(raw)) return raw;
  if (raw && raw.call) {
    const n = Number(raw.call("count")), out = [];
    for (let i = 0; i < n; i++) out.push(raw.call("objectAtIndex:", i));
    return out;
  }
  const n = Number(tryCall(model, "numberOfIcons")) || 0, out = [];
  for (let i = 0; i < n; i++) out.push(tryCall(model, "iconAtIndex:", i));
  return out.filter(Boolean);
}
function controller() {
  const C = cls("SBIconController");
  return C && tryCall(C, "sharedInstance");
}
function manager() {
  const c = controller();
  return c && tryCall(c, "iconManager");
}
// If editing or drag state cannot be read, treat the Home Screen as busy and do not save.
function busy() {
  const c = controller(), mgr = manager();
  const editing = flag(mgr, "isEditing");
  const editing2 = flag(c, "isEditing");
  const dragging = flag(mgr, "isIconDragging");
  const folder = flag(mgr, "hasOpenFolder");
  if (editing === null && editing2 === null) return true;
  if (dragging === null || folder === null) return true;
  return !!(editing || editing2 || dragging || folder);
}
function dockList() {
  if (dockView) {
    const win = tryCall(dockView, "window");
    if (win) return dockView;
    dockView = null;
  }
  const mgr = manager(), c = controller();
  dockView = (mgr && (tryCall(mgr, "floatingDockListView") || tryCall(mgr, "dockListView"))) || (c && tryCall(c, "dockListView"));
  if (dockView) return dockView;
  try {
    const found = views("SBFloatingDockIconListView") || [];
    for (const list of found) {
      if (text(tryCall(list, "iconLocation")) === "SBIconLocationFloatingDock" && tryCall(list, "window")) { dockView = list; break; }
    }
  } catch (e) { note("dock view: " + e); }
  return dockView;
}
function dockModel() {
  const list = dockList();
  return list && tryCall(list, "model");
}
function dockHas(dock, id) {
  if (!id) return false;
  for (const icon of iconsOf(dock)) if (iconKey(icon) === id || iconBundle(icon) === id) return true;
  return false;
}
function remember(icon) {
  const id = iconKey(icon), bundle = iconBundle(icon);
  if (!id) return;
  if (id !== text(pref("fifthId"))) {
    setPref("fifthId", id);
    note("saved fifth dock icon " + id);
  }
  if (bundle && bundle !== text(pref("fifthSavedBundle"))) setPref("fifthSavedBundle", bundle);
}
function tick() {
  if (!running || busy()) return;
  const dock = dockModel();
  if (!dock) return;
  const icons = iconsOf(dock);
  const count = Number(tryCall(dock, "numberOfIcons"));
  const n = count || icons.length;
  const max = Number(tryCall(dock, "maxNumberOfIcons"));
  if (n >= 5 && icons[4]) { remember(icons[4]); return; }
  if (max >= 5 && n === 4) {
    const id = text(pref("fifthBundle")) || text(pref("fifthId"));
    if (id && !dockHas(dock, id)) note("fifth icon " + id + " is not in the dock; Keeper 1.1 does not move icons");
  }
}
function start() {
  if (stop) stop();
  stop = every(EVERY, tick);
  tick();
}
onSwitch(on => {
  running = !!on;
  if (running) start();
  else if (stop) { stop(); stop = null; }
});
onPrefs(() => { if (running) tick(); });
if (!cls("SBIconController")) note("SBIconController is missing");
else start();
