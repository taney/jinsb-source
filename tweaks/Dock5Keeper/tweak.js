// Dock5 Restore - once, when jinsb injects this script, put the fifth dock icon back if Dock5 has widened the dock.
// The move is SBIconListModel insertIcon:atIndex:. This script never calls removeIcon:.
// After that one run it stops. It does not hook SpringBoard and it does not keep a timer.
const FAST = 0.25, RUN_FOR = 15;
let running = true, dockView = null, lastNote = "", acted = false, burstGen = 0;

const text = v => String(v || "").trim();
function note(msg) { if (msg === lastNote) return; lastNote = msg; log("Dock5 Restore: " + msg); }
function tryCall(obj, sel, ...args) {
  if (!obj) return null;
  try { return obj.call(sel, ...args); } catch (e) { return null; }
}
function responds(obj, sel) { return !!(obj && Number(tryCall(obj, "respondsToSelector:", sel))); }
function flag(obj, sel) {
  const v = tryCall(obj, sel);
  if (v === null || v === undefined) return null;
  return !!Number(v) || v === true;
}
function restoreOn() {
  const v = pref("restore");
  if (v === undefined || v === null || v === "") return true;
  return v === true || Number(v) === 1;
}
function wantedId() { return text(pref("fifthBundle")) || text(pref("fifthId")); }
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
function iconModel() {
  const mgr = manager(), c = controller();
  return (mgr && tryCall(mgr, "iconModel")) || (c && tryCall(c, "model"));
}
function rootFolder() {
  const model = iconModel(), mgr = manager();
  return (model && tryCall(model, "rootFolder")) || (mgr && tryCall(mgr, "rootFolder"));
}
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
  const folder = rootFolder();
  const dock = folder && tryCall(folder, "dock");
  if (dock) return dock;
  const list = dockList();
  return list && tryCall(list, "model");
}
function sameIcon(icon, id) {
  return !!id && (iconKey(icon) === id || iconBundle(icon) === id);
}
function listHas(list, icon, id) {
  if (!list) return false;
  if (icon && responds(list, "directlyContainsIcon:")) {
    try { if (Number(list.call("directlyContainsIcon:", icon))) return true; } catch (e) {}
  }
  for (const item of iconsOf(list)) if (item === icon || sameIcon(item, id) || (icon && sameIcon(item, iconKey(icon)))) return true;
  return false;
}
function findIcon(id) {
  const model = iconModel();
  if (!model || !id) return null;
  return tryCall(model, "leafIconForIdentifier:", id) || tryCall(model, "leafIconContainingDataSourceWithIdentifier:", id);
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
function saveState() {
  const model = iconModel();
  tryCall(model, "markIconStateDirty");
  tryCall(model, "saveIconStateIfNeeded");
}
function insertAt(list, icon, index) {
  if (!responds(list, "insertIcon:atIndex:")) return false;
  list.call("insertIcon:atIndex:", icon, index);
  return true;
}
function restore() {
  const dock = dockModel();
  if (!dock) return;
  const id = wantedId();
  if (!id) { note("no fifth icon is saved"); return; }
  if (listHas(dock, null, id)) return;
  const icon = findIcon(id);
  if (!icon) { note("fifth icon " + id + " was not found"); return; }
  if (listHas(dock, icon, id)) return;
  const folder = rootFolder();
  const from = folder && tryCall(folder, "listContainingIcon:", icon);
  if (!from) { note("fifth icon " + id + " is not on a Home Screen list"); return; }
  if (listHas(dock, icon, id) || from === dock) return;
  const index = Number(tryCall(from, "indexForIcon:", icon));
  if (!(index >= 0) || index > 10000) { note("fifth icon " + id + " has no index on its list"); return; }
  if (!responds(dock, "allowsAddingIcon:") || !Number(tryCall(dock, "allowsAddingIcon:", icon))) {
    note("dock will not accept " + id);
    return;
  }
  if (flag(dock, "isFull")) { note("dock is full"); return; }
  if (!responds(dock, "insertIcon:atIndex:")) { note("dock cannot insert an icon"); return; }
  try { insertAt(dock, icon, 4); }
  catch (e) { note("insert of " + id + " failed: " + e); }
  if (listHas(dockModel() || dock, icon, id)) {
    saveState();
    note("moved " + id + " into the dock");
    return;
  }
  note("fifth icon " + id + " is not in the dock after the move");
  if (listHas(from, icon, id)) return;
  try {
    if (!insertAt(from, icon, index) || !listHas(from, icon, id)) note("could not put " + id + " back at index " + index);
    else note("put " + id + " back at index " + index);
  } catch (e) { note("could not put " + id + " back: " + e); }
}
function tick() {
  if (!running) return true;
  const dock = dockModel();
  if (!dock) return false;
  const icons = iconsOf(dock);
  const count = Number(tryCall(dock, "numberOfIcons"));
  const n = count || icons.length;
  const max = Number(tryCall(dock, "maxNumberOfIcons"));
  if (!(max >= 5)) return false;
  if (busy()) return false;
  if (n >= 5 && icons[4]) { remember(icons[4]); return true; }
  if (!restoreOn() || n !== 4 || acted) return true;
  const id = wantedId();
  if (id && listHas(dock, null, id)) return true;
  acted = true;
  restore();
  return true;
}
function start() {
  const gen = ++burstGen;
  acted = false;
  const until = Date.now() + RUN_FOR * 1000;
  const step = () => {
    if (!running || gen !== burstGen) return;
    if (tick() || Date.now() >= until) return;
    after(FAST, step);
  };
  step();
}
onSwitch(on => {
  running = !!on;
  burstGen++;
  if (running) start();
});
if (!cls("SBIconController")) note("SBIconController is missing");
else start();
