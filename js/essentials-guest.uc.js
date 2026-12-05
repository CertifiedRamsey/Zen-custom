// ==UserScript==
// @name           zen-custom: Essentials from another container
// @description    With container-specific Essentials on, lets a tab from a container that has no space of its own join the current space's Essentials.
// @include        main
// ==/UserScript==
//
// Zen's "container-specific Essentials" (zen.workspaces.separate-essentials)
// gives each space's container its own Essentials row, and greys out "Add to
// Essentials" for a tab in any other container. This lets such a tab in:
// right-click it > Add to Essentials, and it joins the row of the space you're
// in, still in its own container (so a second WhatsApp account stays signed in
// separately). Everything else about container-specific Essentials stays as is.
//
// Only for containers that have no space of their own, and never for "Patient"
// containers. Which row each such container joined is kept in
// zen-custom.essentials-guest.map (JSON, {"container id": row's container id}).
// Switch off with zen-custom.essentials-guest = false (those tabs go back to
// their own container's row, which shows in no space).
// If that row's space is deleted, the tiles move to the row of the space you're
// in; if the container later gets a space of its own, they move to that space.
// The list is per computer: on another PC synced by Zen, such tiles sit in
// their own container's row until added again there.
// Light: no timers; it only runs when Zen places or shows an Essential.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-essentialsGuest";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.essentials-guest";
  const MAP_PREF = `${PREF}.map`;

  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  function readMap() {
    try {
      const map = JSON.parse(Services.prefs.getStringPref(MAP_PREF, "{}"));
      return map && typeof map === "object" && !Array.isArray(map) ? map : {};
    } catch {
      return {};
    }
  }
  const containerOf = tab => parseInt(tab?.getAttribute?.("usercontextid") || "0", 10) || 0;
  const separate = () => !!gZenWorkspaces.containerSpecificEssentials;
  const activeContainer = () => gZenWorkspaces.getActiveWorkspaceFromCache?.()?.containerTabId || 0;
  const spaceContainers = () => new Set((gZenWorkspaces.getWorkspaces?.() || []).map(w => w.containerTabId || 0));
  function isPatient(id) {
    try {
      return /^patient\b/i.test(ContextualIdentityService.getUserContextLabel(id) || "");
    } catch {
      return true; // can't tell: leave it alone
    }
  }

  // a row some space shows (and not a Patient space's)
  function liveRow(home) {
    const spaces = gZenWorkspaces.getWorkspaces?.() || [];
    if (home === 0) return spaces.some(w => !w.containerTabId);
    return spaces.some(w => w.containerTabId === home) && !isPatient(home);
  }
  // a container that can be a guest: has no space of its own, isn't Patient
  const guestable = id => !!id && !spaceContainers().has(id) && !isPatient(id);

  // the row a guest container's Essentials live in, or null to leave it to Zen
  function homeOf(id) {
    if (!id || !enabled() || !separate()) return null;
    const home = readMap()[id];
    if (!Number.isInteger(home) || home < 0) return null;
    if (!guestable(id) || !liveRow(home)) return null; // own space now, or its row is gone: Zen's way
    return home;
  }

  // every Essential in every row: gBrowser.tabs leaves out rows hidden in this space
  const allEssentials = () => [...document.querySelectorAll("#zen-essentials tab[zen-essential]")];

  // a tab Zen refuses only because it's in another container, and we can take
  function canJoin(tab) {
    if (!enabled() || !separate() || !tab || tab.hasAttribute("zen-essential")) return false;
    if (tab.group?.hasAttribute?.("split-view-group")) return false;
    const id = containerOf(tab);
    const here = activeContainer();
    if (id === here || !guestable(id) || (here && isPatient(here))) return false;
    const home = readMap()[id];
    // a container's Essentials share one row: it can move only once none are left
    return home === undefined || home === here || !liveRow(home) ||
      !allEssentials().some(t => containerOf(t) === id);
  }

  // a guest whose row went away (space deleted, or its container changed)
  // moves to the row of the space you're in, so its tiles don't vanish
  function rehome() {
    const map = readMap();
    const here = activeContainer();
    if (!liveRow(here)) return;
    let changed = false;
    for (const key of Object.keys(map)) {
      const id = parseInt(key, 10);
      if (guestable(id) && !liveRow(map[key]) && map[key] !== here) {
        map[key] = here;
        changed = true;
      }
    }
    if (changed) Services.prefs.setStringPref(MAP_PREF, JSON.stringify(map));
  }

  // put each Essential in the row it belongs to now
  let placing = false;
  function placeAll() {
    if (placing) return;
    placing = true;
    try {
      if (enabled() && separate()) rehome();
      for (const tab of allEssentials()) {
        if (tab.closing) continue;
        try {
          const section = gZenWorkspaces.getEssentialsSection(tab);
          if (section && tab.parentNode !== section) section.appendChild(tab);
        } catch (e) {
          console.warn("[zen-custom essentials guest]", e);
        }
      }
      gBrowser.tabContainer?._invalidateCachedTabs?.();
      if ("_allStoredTabs" in gZenWorkspaces) gZenWorkspaces._allStoredTabs = null;
    } finally {
      placing = false;
    }
  }

  let dropping = false;
  const restore = [];
  function patch(obj, name, make) {
    const original = obj?.[name];
    if (typeof original !== "function") return false;
    const own = Object.prototype.hasOwnProperty.call(obj, name);
    obj[name] = make(original);
    restore.push(() => { if (own) obj[name] = original; else delete obj[name]; });
    return true;
  }

  function start() {
    const ws = window.gZenWorkspaces;
    const pins = window.gZenPinnedTabManager;
    if (!ws || !pins) return;

    const ok = [
      patch(ws, "getEssentialsSection", original => function (container = 0, ...rest) {
        const id = container && typeof container === "object" ? containerOf(container) : parseInt(container, 10) || 0;
        const home = homeOf(id);
        return original.call(this, home ?? container, ...rest);
      }),
      patch(ws, "_shouldShowTab", original => function (tab, workspaceUuid, containerId, ...rest) {
        if (tab?.getAttribute?.("zen-essential") === "true" && !tab.closing && !tab.hasAttribute("zen-glance-tab")) {
          const home = homeOf(containerOf(tab));
          if (home !== null) return (parseInt(containerId, 10) || 0) === home;
        }
        return original.call(this, tab, workspaceUuid, containerId, ...rest);
      }),
      patch(pins, "canEssentialBeAdded", original => function (tab, ...rest) {
        if (original.call(this, tab, ...rest)) return true;
        // a guest already in this row: dragging it to a new spot is fine
        if (tab?.hasAttribute?.("zen-essential") && homeOf(containerOf(tab)) === activeContainer()) return true;
        if (!canJoin(tab)) return false;
        return gBrowser._numZenEssentials < this.maxEssentialTabs;
      }),
      patch(pins, "addToEssentials", original => function (tab, opts, ...rest) {
        if (!opts?.replicating) {
          const tabs = tab
            ? (tab.length ? [...tab] : [tab])
            : TabContextMenu.contextTab?.multiselected ? gBrowser.selectedTabs : [TabContextMenu.contextTab];
          const map = readMap();
          let changed = false;
          for (const t of tabs) {
            if (!t || !canJoin(t)) continue;
            const id = containerOf(t);
            if (map[id] !== activeContainer()) {
              map[id] = activeContainer();
              changed = true;
            }
          }
          // other windows read the same pref, so their copies land in the same row
          if (changed) Services.prefs.setStringPref(MAP_PREF, JSON.stringify(map));
        }
        return original.call(this, tab, opts, ...rest);
      }),
      patch(pins, "moveToAnotherTabContainerIfNecessary", original => function (...args) {
        dropping = true;
        try { return original.apply(this, args); } finally { dropping = false; }
      }),
      // on a drop into Essentials Zen takes out any Essential whose container
      // isn't the space's, then adds it back; for a guest in its own row that's
      // just a reorder, so leave it in (like any other Essential)
      patch(pins, "removeEssentials", original => function (tab, unpin = true, ...rest) {
        if (dropping && unpin === false && tab?.hasAttribute?.("zen-essential") &&
            homeOf(containerOf(tab)) === activeContainer()) return undefined;
        return original.call(this, tab, unpin, ...rest);
      }),
      // spaces added, removed or given another container (here or in another window)
      patch(ws, "propagateWorkspaces", original => function (...args) {
        const result = original.apply(this, args);
        Promise.resolve(result).then(() => placeAll(), () => {});
        return result;
      }),
    ];
    if (ok.includes(false)) {
      // Zen renamed something: undo, so Zen behaves as it always does
      for (const undo of restore.splice(0)) undo();
      console.warn("[zen-custom essentials guest] Zen changed; switched off for now.");
      return;
    }

    placeAll(); // tabs restored before this ran sit in their own container's row
    ws.promiseInitialized?.then(placeAll).catch(() => {});
    const observer = { observe: () => placeAll() };
    Services.prefs.addObserver(PREF, observer); // prefix: also the .map
    const onSpaces = () => placeAll();
    window.addEventListener("ZenWorkspaceDataChanged", onSpaces);
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver(PREF, observer);
      window.removeEventListener("ZenWorkspaceDataChanged", onSpaces);
    }, { once: true });
  }

  // as early as possible, so restored and synced tabs land in the right row
  // (and keep their order) instead of being moved there afterwards
  if (window.gZenWorkspaces && window.gZenPinnedTabManager) start();
  else (window.delayedStartupPromise || Promise.resolve()).then(start);
})();
