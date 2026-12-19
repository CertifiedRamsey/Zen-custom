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
//
// Keeping the spot: Zen restores a guest tile into its own container's row
// (hidden in every space) before this script runs, so it used to pop back in
// at the end of the row. Now each guest tile goes back next to the tiles it
// sat between when you last dragged tiles in that row
// (zen-custom.essentials-guest.slots, {"tile": {row, after, before}}). With
// nothing saved it sits right after the first tile of the same site
// (WhatsApp 2 next to WhatsApp), else last.
// Light: no timers; it only runs when Zen places or shows an Essential.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-essentialsGuest";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.essentials-guest";
  const MAP_PREF = `${PREF}.map`;
  const SLOTS_PREF = `${PREF}.slots`;
  const SPACES_PREF = `${PREF}.spaces`; // containers with a space, as of last run

  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  function readMap() {
    try {
      const map = JSON.parse(Services.prefs.getStringPref(MAP_PREF, "{}"));
      return map && typeof map === "object" && !Array.isArray(map) ? map : {};
    } catch {
      return {};
    }
  }
  function readSlots() {
    try {
      const slots = JSON.parse(Services.prefs.getStringPref(SLOTS_PREF, "{}"));
      return slots && typeof slots === "object" && !Array.isArray(slots) ? slots : {};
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
      return /^patient/i.test(ContextualIdentityService.getUserContextLabel(id) || "");
    } catch {
      return true; // can't tell: leave it alone
    }
  }

  // a row some space shows (and not a Patient space's)
  // spaces not loaded yet (very early at startup): trust the saved row, so
  // the tile shows in its place straight away instead of after Zen settles
  const spacesLoaded = () => (gZenWorkspaces.getWorkspaces?.() || []).length > 0;
  function lastSpaces() {
    try {
      const list = JSON.parse(Services.prefs.getStringPref(SPACES_PREF, "null"));
      return Array.isArray(list) ? new Set(list) : null;
    } catch {
      return null;
    }
  }
  function liveRow(home) {
    const spaces = gZenWorkspaces.getWorkspaces?.() || [];
    if (!spaces.length) {
      const last = lastSpaces();
      return !!last && last.has(home) && (home === 0 || !isPatient(home));
    }
    if (home === 0) return spaces.some(w => !w.containerTabId);
    return spaces.some(w => w.containerTabId === home) && !isPatient(home);
  }
  // a container that can be a guest: has no space of its own, isn't Patient
  function guestable(id) {
    if (!id || isPatient(id)) return false;
    if (spacesLoaded()) return !spaceContainers().has(id);
    const last = lastSpaces(); // early: go by the spaces of last time
    return !!last && !last.has(id);
  }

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
    if (!spacesLoaded()) return;
    // remember which containers have a space, for the next startup
    const own = JSON.stringify([...spaceContainers()].sort((a, b) => a - b));
    if (Services.prefs.getStringPref(SPACES_PREF, "") !== own) Services.prefs.setStringPref(SPACES_PREF, own);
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

  // the tiles of a row, in order (no closing tabs, no promo box)
  const rowTiles = section => [...section.children].filter(e => e.localName === "tab" && !e.closing);

  // the page a tile is pinned to, also for tiles that haven't loaded yet
  function urlOf(tab) {
    let url = "";
    try { url = tab._zenPinnedInitialState?.entry?.url || ""; } catch {}
    try { if (!url) url = SessionStore.getLazyTabValue?.(tab, "url") || ""; } catch {}
    try {
      const spec = tab.linkedBrowser?.currentURI?.spec || "";
      if (!url && spec && spec !== "about:blank") url = spec;
    } catch {}
    try {
      if (!url) {
        const state = JSON.parse(SessionStore.getTabState(tab));
        url = state.entries?.[(state.index || 1) - 1]?.url || "";
      }
    } catch {}
    return url;
  }

  // the site a tile is pinned to
  function siteOf(tab) {
    try {
      const url = urlOf(tab);
      return url.startsWith("http") ? new URL(url).host : "";
    } catch {
      return "";
    }
  }

  // a name for each tile that survives a restart: container + pinned site
  // (+ a number if one container has the same site twice)
  function tileKeys(tiles) {
    const seen = new Map();
    return new Map(tiles.map(t => {
      const base = `${containerOf(t)}|${urlOf(t)}`;
      const n = (seen.get(base) || 0) + 1;
      seen.set(base, n);
      return [t, n > 1 ? `${base}#${n}` : base];
    }));
  }
  const isGuest = t => homeOf(containerOf(t)) !== null;

  // put the guests of a row back between the tiles they sat between
  function placeGuests(section) {
    // let Zen finish the drop; dragend saves the new spots (a drag that never
    // ended here, e.g. torn off into another window, stops counting after 15 s)
    if (dragging && performance.now() - dragStartedAt < 15000) return;
    dragging = false;
    const tiles = rowTiles(section);
    const guests = tiles.filter(isGuest);
    if (!guests.length) return;
    const keys = tileKeys(tiles);
    const row = parseInt(section.getAttribute("container"), 10) || 0;
    const slots = readSlots();
    const order = tiles.filter(t => !isGuest(t)); // the row without guests
    const indexOfKey = key => order.findIndex(t => keys.get(t) === key);
    let pending = guests.slice();
    // first those next to a tile that's there (also next to a guest put back already)
    for (let progress = true; progress && pending.length;) {
      progress = false;
      pending = pending.filter(tab => {
        const saved = slots[keys.get(tab)];
        if (!saved || saved.row !== row) return true;
        let at = -1;
        if (saved.after === "") at = 0;
        else if (saved.after && indexOfKey(saved.after) >= 0) at = indexOfKey(saved.after) + 1;
        else if (saved.before && indexOfKey(saved.before) >= 0) at = indexOfKey(saved.before);
        if (at < 0) return true;
        order.splice(at, 0, tab);
        progress = true;
        return false;
      });
    }
    // the rest: right after the first tile of the same site, else last
    for (const tab of pending) {
      const site = siteOf(tab);
      const twin = site ? order.findIndex(t => !isGuest(t) && siteOf(t) === site) : -1;
      order.splice(twin >= 0 ? twin + 1 : order.length, 0, tab);
    }
    // move only what's out of place
    if (order.every((t, i) => tiles[i] === t)) return;
    const tail = tiles.at(-1).nextSibling; // keep anything after the tiles there
    for (let i = order.length - 1; i >= 0; i--) {
      const next = i + 1 < order.length ? order[i + 1] : tail;
      if (order[i].nextSibling !== next) section.insertBefore(order[i], next);
    }
  }

  // after you drag tiles in a row, remember which tiles each guest sits between
  function saveSlots() {
    if (!enabled() || !separate()) return;
    const section = gZenWorkspaces.getCurrentEssentialsContainer?.() ||
      document.querySelector(".zen-essentials-container:not([hidden])");
    if (!section) return;
    const row = parseInt(section.getAttribute("container"), 10) || 0;
    const tiles = rowTiles(section);
    const keys = tileKeys(tiles);
    const slots = readSlots();
    const before = JSON.stringify(slots);
    tiles.forEach((tab, i) => {
      if (!isGuest(tab)) return;
      slots[keys.get(tab)] = {
        row,
        after: i ? keys.get(tiles[i - 1]) : "",
        before: tiles[i + 1] ? keys.get(tiles[i + 1]) : null,
      };
    });
    const after = JSON.stringify(slots);
    if (after !== before) Services.prefs.setStringPref(SLOTS_PREF, after);
  }

  // put each Essential in the row it belongs to now, guests in their slots
  let placing = false;
  let dragging = false;
  let dragStartedAt = 0;
  let settleUntil = 0; // a short while after a drop, Zen may still move the tile
  function placeAll() {
    if (placing) return;
    placing = true;
    try {
      if (enabled() && separate()) rehome();
      const rows = new Set();
      for (const tab of allEssentials()) {
        if (tab.closing) continue;
        try {
          const section = gZenWorkspaces.getEssentialsSection(tab);
          if (!section) continue;
          if (tab.parentNode !== section) section.appendChild(tab);
          if (homeOf(containerOf(tab)) !== null) rows.add(section);
        } catch (e) {
          console.warn("[zen-custom essentials guest]", e);
        }
      }
      for (const section of rows) {
        try {
          placeGuests(section);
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
    // an Essential added back later (restored, reopened, copied from another
    // window) lands at the end of its row: put guests back in their slots
    let queued = false;
    const onAdded = () => {
      if (queued) return;
      queued = true;
      Promise.resolve().then(() => { queued = false; placeAll(); });
    };
    window.addEventListener("TabAddedToEssentials", onAdded);
    // Zen restored the window's tabs (if that came after this script started)
    window.addEventListener("SSWindowRestored", onAdded);
    // while a tile is dragged, guests aren't moved; when the drag ends, save
    // where they now sit (dragend fires on the dragged tile after the drop)
    const onDragStart = event => {
      if (event.defaultPrevented || !event.target?.closest?.("#zen-essentials")) return;
      dragging = true;
      dragStartedAt = performance.now();
    };
    const onDragEnd = () => {
      if (!dragging) return;
      // in case Zen finishes the move a frame later
      window.requestAnimationFrame(() => {
        if (!dragging) return;
        saveSlots();
        dragging = false;
        settleUntil = performance.now() + 2000;
        placeAll();
      });
    };
    // Zen moved a tile late (after its drop animation): save that order
    const onTabMove = event => {
      if (performance.now() < settleUntil && event.target?.hasAttribute?.("zen-essential")) saveSlots();
    };
    window.addEventListener("dragstart", onDragStart);
    window.addEventListener("dragend", onDragEnd, true);
    window.addEventListener("TabMove", onTabMove);
    window.addEventListener("drop", onDragEnd, true); // in case the dragged tile is gone by dragend
    window.addEventListener("unload", () => {
      Services.prefs.removeObserver(PREF, observer);
      window.removeEventListener("ZenWorkspaceDataChanged", onSpaces);
      window.removeEventListener("TabAddedToEssentials", onAdded);
      window.removeEventListener("SSWindowRestored", onAdded);
      window.removeEventListener("dragstart", onDragStart);
      window.removeEventListener("TabMove", onTabMove);
      window.removeEventListener("dragend", onDragEnd, true);
      window.removeEventListener("drop", onDragEnd, true);
    }, { once: true });
  }

  // as early as possible, so restored and synced tabs land in the right row
  // (and keep their order) instead of being moved there afterwards
  if (window.gZenWorkspaces && window.gZenPinnedTabManager) start();
  else (window.delayedStartupPromise || Promise.resolve()).then(start);
})();
