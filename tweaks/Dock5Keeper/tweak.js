// Dock5 Keeper - put the fifth dock icon back after Dock5 lets the iPhone Duo dock hold five icons.
// The move is SBIconListModel insertIcon:atIndex: on the dock list. iOS 26 headers show that insert on the
// destination list, and the same class removes the icon from its old place only inside
// removeIconFromOtherPositionsInHierarchy:forInsertingAtIndex:. Keeper never calls removeIcon:.
const EVERY = 4;
let running = true, stop = null, dockView = null, lastNote = "", acted = false;

const text = v => String(v || "").trim();
function note(msg) { if (msg === lastNote) return; lastNote = msg; log("Dock5 Keeper: " + msg); }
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
  if (icon && responds(list, "directlyContainsIcon:") && flag(list, "directlyContainsIcon:") !== null) {
    try { if (Number(list.call("directlyContainsIcon:", icon))) return true; } catch (e) {}
  }
  for (const item of iconsOf(list)) if (item === icon || sameIcon(item, id) || (icon && sameIcon(item, iconKey(icon)))) return true;
  return false;
}
function findIcon(id, bundle) {
  const model = iconModel();
  if (!model || !id) return null;
  const tries = [id, bundle, text(pref("fifthSavedBundle"))].filter(Boolean);
  for (const key of tries) {
    const icon = tryCall(model, "leafIconForIdentifier:", key) || tryCall(model, "leafIconContainingDataSourceWithIdentifier:", key);
    if (icon) return icon;
  }
  return null;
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
  const id = text(pref("fifthBundle")) || text(pref("fifthId"));
  if (!id) { note("no fifth icon is saved"); return; }
  if (listHas(dock, null, id)) return;
  const icon = findIcon(id, text(pref("fifthSavedBundle")));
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
  if (!running) return;
  const dock = dockModel();
  if (!dock) return;
  const icons = iconsOf(dock);
  const count = Number(tryCall(dock, "numberOfIcons"));
  const n = count || icons.length;
  const max = Number(tryCall(dock, "maxNumberOfIcons"));
  if (!(max >= 5)) { acted = false; return; }
  if (busy()) return;
  if (n >= 5 && icons[4]) { remember(icons[4]); acted = true; return; }
  if (n !== 4 || acted || !restoreOn()) return;
  acted = true;
  restore();
}
function start() {
  if (stop) stop();
  acted = false;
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
