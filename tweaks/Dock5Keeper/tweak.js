// Dock5 Keeper - put the fifth dock icon back after Dock5 has made room for it again.
// Dock5 (jinsb) lets the iPhone Duo floating dock hold five icons. When Dock5 is not running, SpringBoard's four-slot
// dock pushes the fifth icon onto the Home Screen. This tweak remembers that icon and, once the dock model can hold
// five again and has only four, moves the remembered icon back into the last slot.
// The dock is reached through SBIconController / SBHIconManager, not by searching the view tree on every tick.
const EVERY = 4;
let running = true, stop = null, dockView = null, loggedMissing = "", lastSave = "";

const text = v => String(v || "").trim();
function note(msg) { log("Dock5 Keeper: " + msg); }
function tryCall(obj, sel, ...args) {
  if (!obj) return null;
  try { return obj.call(sel, ...args); } catch (e) { return null; }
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
function iconModel() {
  const c = controller();
  const mgr = c && tryCall(c, "iconManager");
  return (mgr && tryCall(mgr, "iconModel")) || (c && tryCall(c, "model"));
}
function dockList() {
  if (dockView) {
    const win = tryCall(dockView, "window");
    if (win) return dockView;
    dockView = null;
  }
  const c = controller(), mgr = c && tryCall(c, "iconManager");
  dockView = (mgr && (tryCall(mgr, "floatingDockListView") || tryCall(mgr, "dockListView"))) || (c && tryCall(c, "dockListView"));
  if (dockView) return dockView;
  // Last resort, and only when the icon manager has no dock view: one search, then the view is kept.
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
  if (list) return tryCall(list, "model");
  const c = controller();
  const dock = c && tryCall(c, "floatingDockController");
  const vc = dock && (tryCall(dock, "floatingDockViewController") || tryCall(dock, "dockViewController"));
  return (vc && tryCall(vc, "dockListModel")) || (tryCall(iconModel(), "rootFolder") && tryCall(tryCall(iconModel(), "rootFolder"), "dock"));
}
function wantedId() {
  return text(pref("fifthBundle")) || text(pref("fifthId"));
}
function findIcon(id) {
  const model = iconModel();
  if (!model || !id) return null;
  return tryCall(model, "leafIconForIdentifier:", id) || tryCall(model, "expectedIconForDisplayIdentifier:", id) || iconInFolder(tryCall(model, "rootFolder"), id);
}
function iconInFolder(folder, id) {
  if (!folder) return null;
  const direct = tryCall(folder, "iconWithIdentifier:", id);
  if (direct) return direct;
  const lists = tryCall(folder, "lists");
  const arr = Array.isArray(lists) ? lists : [];
  for (const list of arr) {
    for (const icon of iconsOf(list)) {
      if (iconKey(icon) === id || iconBundle(icon) === id) return icon;
      const inner = tryCall(icon, "folder");
      const found = inner && iconInFolder(inner, id);
      if (found) return found;
    }
  }
  return null;
}
function listContaining(icon) {
  const root = tryCall(iconModel(), "rootFolder");
  if (!root) return null;
  const one = tryCall(root, "listContainingIcon:", icon);
  if (one) return one;
  const many = tryCall(root, "listsContainingIcon:", icon);
  if (Array.isArray(many) && many.length) return many[0];
  if (many && many.call) {
    const n = Number(many.call("count"));
    if (n > 0) return many.call("anyObject") || many.call("objectAtIndex:", 0);
  }
  return listInFolder(root, icon);
}
function listInFolder(folder, icon) {
  const lists = tryCall(folder, "lists");
  const arr = Array.isArray(lists) ? lists : [];
  for (const list of arr) {
    if (Number(tryCall(list, "directlyContainsIcon:", icon))) return list;
    for (const child of iconsOf(list)) {
      const inner = tryCall(child, "folder");
      const found = inner && listInFolder(inner, icon);
      if (found) return found;
    }
  }
  return null;
}
function saveLayout() {
  const model = iconModel();
  tryCall(model, "markIconStateDirty");
  tryCall(model, "saveIconStateIfNeeded");
  tryCall(model, "layout");
  const list = dockList();
  tryCall(list, "setIconsNeedLayout");
  tryCall(list, "layoutIconsNow");
}
function remember(icon) {
  const id = iconKey(icon), bundle = iconBundle(icon);
  if (!id) return;
  if (id !== text(pref("fifthId"))) {
    setPref("fifthId", id);
    note("saved fifth dock icon " + id);
  }
  if (bundle && bundle !== text(pref("fifthSavedBundle"))) setPref("fifthSavedBundle", bundle);
  lastSave = id;
}
function restore() {
  const dock = dockModel();
  if (!dock) return;
  const icons = iconsOf(dock);
  const count = Number(tryCall(dock, "numberOfIcons"));
  const n = count || icons.length;
  const max = Number(tryCall(dock, "maxNumberOfIcons"));
  if (n >= 5) { remember(icons[4] || tryCall(dock, "iconAtIndex:", 4)); return; }
  if (!(max >= 5) || n !== 4) return;
  if (Number(tryCall(dock, "isFull"))) return;
  const id = wantedId();
  if (!id) return;
  const icon = findIcon(id);
  if (!icon) {
    if (loggedMissing !== id) { loggedMissing = id; note("fifth icon " + id + " was not found"); }
    return;
  }
  loggedMissing = "";
  if (Number(tryCall(dock, "directlyContainsIcon:", icon))) return;
  const from = listContaining(icon);
  if (!from) { note("fifth icon " + id + " is not on the Home Screen"); return; }
  if (from === dock) return;
  try {
    from.call("removeIcon:", icon);
    dock.call("insertIcon:atIndex:", icon, 4);
  } catch (e) {
    note("could not move " + id + ": " + e);
    try { if (!Number(tryCall(from, "directlyContainsIcon:", icon))) from.call("addIcon:", icon); } catch (e2) {}
    return;
  }
  saveLayout();
  note("moved " + id + " into the dock");
}
function start() {
  if (stop) stop();
  stop = every(EVERY, restore);
  restore();
}
onSwitch(on => {
  running = !!on;
  if (running) start();
  else if (stop) { stop(); stop = null; }
});
onPrefs(() => { if (running) restore(); });
if (!cls("SBIconController")) note("SBIconController is missing");
else start();
