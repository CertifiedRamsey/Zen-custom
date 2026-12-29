// ==UserScript==
// @name           zen-custom: Private Space
// @description    Keeps a space (Uno) out of every other space: its own history, relocked whenever you leave it, unloaded after 2 hours locked.
// @include        main
// ==/UserScript==
//
// Zen keeps one history for every space, so a page opened in one space turns
// up in the address bar, History and Library of all the others. For the spaces
// named in zen-custom.private-space.names (default "Uno"), this script:
//
// - History: pages opened in that space are never written to Zen's shared
//   history. They go to the space's own history instead
//   (zen-custom-private-history.json in the profile folder), which you can
//   search from the address bar and with Ctrl+H, but only while you're in that
//   space and it's unlocked.
// - Search terms typed there are taken back out of the shared search history.
// - Its open tabs don't show as "Switch to tab" in other spaces, and tabs you
//   close there are wiped from Recently closed when you leave.
// - Lock: the space always has Zen's space lock on (right-click the space >
//   Lock; it asks for your Windows Hello PIN or password). Zen only relocks on
//   sleep, screen lock or idle; this relocks it every time you leave it, and
//   turns the lock back on if it gets switched off.
// - After it has been locked for zen-custom.private-space.unload-hours (2),
//   its tabs are unloaded and its folders collapsed.
//
// Prefs (read on each use, so changes work without a restart):
//   zen-custom.private-space               on/off
//   zen-custom.private-space.names         comma-separated space names ("Uno")
//   zen-custom.private-space.unload-hours  hours locked before unloading (2, 0 = never)
//
// Zen's lock is one lock: leaving Uno also locks Uno in your other windows and
// any other locked space, and one PIN unlocks them all.
//
// Not covered (Zen has no way to keep a single space out of them): Zen Sync
// copies the space and its tabs to your other PCs, the Downloads list and
// bookmarks are shared, and Mozilla's tab sync shows open tabs on your phone.

(() => {
  "use strict";

  // Sine can run a script twice in the same window.
  const loadedMark = "zc-loaded-privateSpace";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.private-space";
  const HTML = "http://www.w3.org/1999/xhtml";
  const STORE_FILE = "zen-custom-private-history.json";
  const MAX_PER_SPACE = 5000;
  const SYNC_TOPIC = "zc-private-history";

  const lazy = {};
  ChromeUtils.defineESModuleGetters(lazy, {
    PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
    FormHistory: "resource://gre/modules/FormHistory.sys.mjs",
    ZenSpaceLock: "resource:///modules/zen/ZenSpaceLock.sys.mjs",
    UrlbarProviderOpenTabs: "moz-src:///browser/components/urlbar/UrlbarProviderOpenTabs.sys.mjs",
    SearchService: "moz-src:///toolkit/components/search/SearchService.sys.mjs",
  });

  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  const names = () => Services.prefs.getStringPref(`${PREF}.names`, "Uno")
    .split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  const unloadHours = () => {
    try { return Math.max(0, Services.prefs.getIntPref(`${PREF}.unload-hours`, 2)); } catch { return 2; }
  };

  const zw = () => window.gZenWorkspaces;
  const usable = () => !!zw()?.workspaceEnabled && !zw().privateWindowOrDisabled;

  function privateSpaces() {
    if (!enabled() || !usable()) return [];
    const wanted = names();
    return (zw().getWorkspaces() || []).filter(s => wanted.includes((s.name || "").trim().toLowerCase()));
  }
  const privateIds = () => new Set(privateSpaces().map(s => s.uuid));
  const isPrivateTab = (tab, ids = privateIds()) =>
    !!tab && !tab.hasAttribute("zen-essential") && ids.has(tab.getAttribute("zen-workspace-id"));
  const spaceLocked = space => {
    try { return lazy.ZenSpaceLock.isLocked(space); } catch { return false; }
  };
  // In a private space right now, and it's open (not behind the lock).
  function activePrivateSpace() {
    const ids = privateIds();
    const id = zw()?.activeWorkspace;
    if (!id || !ids.has(id)) return null;
    const space = zw().getWorkspaceFromId(id);
    return space && !spaceLocked(space) ? space : null;
  }

  // ---------- 1. keep the space's pages out of shared history ----------

  // Firefox skips history for a page whose browsing context has
  // useGlobalHistory off; the browser attribute keeps it off if Firefox has to
  // make a new browsing context for the tab (some cross-site loads).
  function applyHistory(tab, ids = privateIds()) {
    const browser = tab?.linkedBrowser;
    if (!browser) return;
    const off = isPrivateTab(tab, ids);
    if (off) {
      browser.setAttribute("disableglobalhistory", "true");
      browser._zcNoHistory = true;
    } else if (browser._zcNoHistory) {
      browser.removeAttribute("disableglobalhistory");
      delete browser._zcNoHistory;
    } else {
      return;
    }
    try {
      const bc = browser.browsingContext;
      if (bc && bc.useGlobalHistory === off) bc.useGlobalHistory = !off;
    } catch (e) { /* not attached yet: the attribute covers it */ }
  }

  // Belt and braces: if a visit still landed in shared history (a load that
  // started before the tab joined the space, a new browsing context), take it out.
  function scrubSoon(url, since) {
    setTimeout(async () => {
      try {
        const info = await lazy.PlacesUtils.history.fetch(url, { includeVisits: true });
        if (info?.visits?.some(v => v.date >= since)) {
          await lazy.PlacesUtils.history.removeVisitsByFilter({ url, beginDate: since });
        }
      } catch (e) { /* not a URL Places knows */ }
    }, 1500);
  }

  // A search typed in the space is put in the shared search history by Firefox
  // before the page loads; take the words back out.
  function scrubSearch(url) {
    let terms = "";
    try { terms = lazy.SearchService.parseSubmissionURL(url)?.terms || ""; } catch {
      try { terms = Services.search.parseSubmissionURL(url)?.terms || ""; } catch {}
    }
    if (!terms) return;
    const remove = () => lazy.FormHistory.update({ op: "remove", fieldname: "searchbar-history", value: terms }).catch(() => {});
    setTimeout(remove, 800);
    setTimeout(remove, 4000);
  }

  // ---------- 2. the space's own history ----------

  // { [spaceId]: { [url]: { t: title, l: last visit ms, n: visits } } }
  let store = {};
  let storeReady = false;
  const storePath = () => PathUtils.join(PathUtils.profileDir, STORE_FILE);

  async function loadStore() {
    try {
      if (await IOUtils.exists(storePath())) {
        // anything recorded while the file was being read wins over the file
        const saved = (await IOUtils.readJSON(storePath())) || {};
        for (const [space, map] of Object.entries(store)) saved[space] = { ...(saved[space] || {}), ...map };
        store = saved;
      }
    } catch (e) {
      console.error("[zen-custom private space] Couldn't read the private history:", e);
    }
    storeReady = true;
  }

  let saveTimer = 0;
  function saveSoon() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!storeReady) return saveSoon();
      IOUtils.writeJSON(storePath(), store, { tmpPath: `${storePath()}.tmp` })
        .catch(e => console.error("[zen-custom private space] Couldn't save the private history:", e));
    }, 1500);
  }

  function prune(map) {
    const urls = Object.keys(map);
    if (urls.length <= MAX_PER_SPACE) return;
    urls.sort((a, b) => map[a].l - map[b].l);
    for (const u of urls.slice(0, urls.length - MAX_PER_SPACE)) delete map[u];
  }

  // Applies one change to this window's copy; changes are passed to the other
  // windows so their copies match.
  function apply(change) {
    const { space, url, title, visit, removeUrl, clear } = change;
    if (clear) { delete store[space]; return; }
    const map = store[space] || (store[space] = {});
    if (removeUrl) { delete map[removeUrl]; return; }
    const entry = map[url] || (map[url] = { t: "", l: 0, n: 0 });
    if (title) entry.t = title;
    if (visit) { entry.l = visit; entry.n++; }
    prune(map);
  }
  function change(c) {
    apply(c);
    saveSoon();
    try { Services.obs.notifyObservers(null, SYNC_TOPIC, JSON.stringify({ ...c, from: windowId })); } catch {}
  }
  const windowId = Services.uuid.generateUUID().toString();
  const syncObserver = {
    observe(_s, _t, data) {
      try {
        const c = JSON.parse(data);
        if (c.from !== windowId) apply(c);
      } catch {}
    },
  };
  Services.obs.addObserver(syncObserver, SYNC_TOPIC);

  const recordable = url => /^(https?|file):/.test(url);
  const stripHash = url => url.split("#")[0];

  function record(tab, url) {
    if (!recordable(url)) return;
    const space = tab.getAttribute("zen-workspace-id");
    const prev = tab._zcPrivateLast;
    tab._zcPrivateLast = url;
    // a jump within the same page isn't a new visit
    if (prev && stripHash(prev) === stripHash(url) && prev !== url) return;
    change({ space, url, title: tab.label && tab.label !== url ? tab.label : "", visit: Date.now() });
  }

  function recordTitle(tab) {
    const url = tab.linkedBrowser?.currentURI?.spec;
    if (!url || !recordable(url) || !tab.label || tab.label === url) return;
    const space = tab.getAttribute("zen-workspace-id");
    const entry = store[space]?.[url];
    if (entry && entry.t !== tab.label) change({ space, url, title: tab.label });
  }

  function search(spaceId, query, limit) {
    const map = store[spaceId] || {};
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const now = Date.now();
    const rows = [];
    for (const [url, e] of Object.entries(map)) {
      const hay = `${e.t} ${url}`.toLowerCase();
      if (!words.every(w => hay.includes(w))) continue;
      // recent and often-visited first, like Firefox's own ranking
      const days = (now - e.l) / 864e5;
      rows.push({ url, title: e.t, last: e.l, score: (e.n + 1) / (1 + days / 7) });
    }
    rows.sort((a, b) => b.score - a.score || b.last - a.last);
    return limit ? rows.slice(0, limit) : rows;
  }

  // ---------- 3. address bar results, only inside the space ----------

  let provider = null;
  function registerProvider() {
    try {
      const { UrlbarProvider } = ChromeUtils.importESModule("moz-src:///browser/components/urlbar/UrlbarUtils.sys.mjs");
      const { ProvidersManager } = ChromeUtils.importESModule("moz-src:///browser/components/urlbar/UrlbarProvidersManager.sys.mjs");
      const { UrlbarResult } = ChromeUtils.importESModule("chrome://browser/content/urlbar/UrlbarResult.mjs");
      const { UrlbarShared } = ChromeUtils.importESModule("chrome://browser/content/urlbar/UrlbarShared.mjs");
      const manager = ProvidersManager.getInstanceForSap("urlbar");
      const name = `ZenCustomPrivateHistory_${windowId.replace(/\W/g, "")}`;

      class ZenCustomPrivateHistory extends UrlbarProvider {
        get name() { return name; }
        get type() { return UrlbarShared.PROVIDER_TYPE.PROFILE; }
        async isActive(context, controller) {
          if (window.closed) return false;
          const win = controller?.browserWindow ?? Services.wm.getMostRecentWindow("navigator:browser");
          if (win !== window) return false;
          if (context.isPrivate || !context.trimmedSearchString || context.searchMode?.engineName) return false;
          if (context.sources && !context.sources.includes(UrlbarShared.RESULT_SOURCE.HISTORY)) return false;
          return !!activePrivateSpace();
        }
        startQuery(context, add) {
          const space = activePrivateSpace();
          if (!space) return;
          const limit = Math.min(context.maxResults || 10, 10);
          for (const row of search(space.uuid, context.trimmedSearchString, limit)) {
            add(this, new UrlbarResult({
              type: UrlbarShared.RESULT_TYPE.URL,
              source: UrlbarShared.RESULT_SOURCE.HISTORY,
              payload: { url: row.url, title: row.title || row.url, lastVisit: row.last },
              highlights: { url: UrlbarShared.HIGHLIGHT.TYPED, title: UrlbarShared.HIGHLIGHT.TYPED },
            }));
          }
        }
      }
      provider = new ZenCustomPrivateHistory();
      manager.registerProvider(provider);
      window.addEventListener("unload", () => {
        try { manager.unregisterProvider(provider); } catch {}
      }, { once: true });
    } catch (e) {
      // Zen changed the address bar's insides: Ctrl+H still searches the space.
      console.error("[zen-custom private space] Address bar results unavailable:", e);
    }
  }

  // ---------- 4. no "Switch to tab" to the space's tabs from elsewhere ----------

  // Firefox remembers each tab's address in browser.registeredOpenURI and
  // re-registers it itself when the tab navigates. Taking it away while you're
  // outside the space (and putting it back when you return) keeps Firefox's own
  // bookkeeping right.
  const hiddenTabs = new Map(); // tab -> { uri, uc, group }
  function hideOpenTab(tab) {
    const b = tab.linkedBrowser;
    const uri = b?.registeredOpenURI;
    if (!uri) return;
    const info = { uri, uc: b.getAttribute("usercontextid") || 0, group: tab.group?.id ?? null };
    try {
      lazy.UrlbarProviderOpenTabs.unregisterOpenTab(uri.spec, info.uc, info.group, false);
      delete b.registeredOpenURI;
      hiddenTabs.set(tab, info);
    } catch (e) { /* leave it registered */ }
  }
  function showOpenTabs() {
    for (const [tab, info] of hiddenTabs) {
      const b = tab.linkedBrowser;
      if (!tab.isConnected || tab.closing || !b || b.registeredOpenURI) continue;
      try {
        lazy.UrlbarProviderOpenTabs.registerOpenTab(info.uri.spec, b.getAttribute("usercontextid") || 0, tab.group?.id ?? null, false);
        b.registeredOpenURI = info.uri;
      } catch {}
    }
    hiddenTabs.clear();
  }

  // ---------- 5. Recently closed ----------

  function forgetClosedTabs(ids) {
    if (!ids.size) return;
    try {
      // The list mixes closed tabs with tabs of closed folders, so go by id,
      // not by position.
      const closed = SessionStore.getClosedTabDataForWindow(window) || [];
      const groups = new Set();
      for (const entry of closed) {
        const st = entry?.state || {};
        const space = st.zenWorkspace || st.attributes?.["zen-workspace-id"];
        if (!space || !ids.has(space) || st.zenEssential) continue;
        if (entry.closedInTabGroupId) { groups.add(entry.closedInTabGroupId); continue; }
        if (entry.closedId != null) {
          try { SessionStore.forgetClosedTabById(entry.closedId, window); } catch {}
        }
      }
      for (const id of groups) {
        try { SessionStore.forgetClosedTabGroup(window, id); } catch {}
      }
    } catch (e) {
      console.error("[zen-custom private space] Couldn't clear recently closed tabs:", e);
    }
  }

  // ---------- 6. lock: always on, again on every leave, unload after hours ----------

  function ensureLockOn() {
    const active = zw()?.activeWorkspace;
    for (const space of privateSpaces()) {
      // turning it on while you're inside would hide the tab you're looking at;
      // it's done the moment you leave instead
      if (space.locked || space.uuid === active) continue;
      try {
        space.locked = true;
        zw().saveWorkspace(space);
        lazy.ZenSpaceLock.updateWindow(window);
      } catch (e) {
        console.error("[zen-custom private space] Couldn't turn the space lock on:", e);
      }
    }
  }

  function relock() {
    ensureLockOn();
    try { lazy.ZenSpaceLock.lockAll(); } catch (e) { console.error("[zen-custom private space] Couldn't relock:", e); }
  }

  const lockedSince = new Map(); // space id -> ms
  function unloadIfLongLocked() {
    const hours = unloadHours();
    const now = Date.now();
    for (const space of privateSpaces()) {
      if (!spaceLocked(space)) { lockedSince.delete(space.uuid); continue; }
      if (!lockedSince.has(space.uuid)) lockedSince.set(space.uuid, now);
      const since = lockedSince.get(space.uuid);
      if (!hours || since === -1 || now - since < hours * 36e5) continue;
      lockedSince.set(space.uuid, -1); // done until it's opened again
      for (const tab of gBrowser.tabs) {
        if (tab.getAttribute("zen-workspace-id") !== space.uuid || tab.hasAttribute("zen-essential")) continue;
        if (tab.closing || tab === gBrowser.selectedTab || !tab.linkedPanel || tab.hasAttribute("pending")) continue;
        try { gBrowser.discardBrowser(tab); } catch {}
      }
      for (const folder of document.querySelectorAll("zen-folder")) {
        const inSpace = folder.getAttribute("zen-workspace-id") === space.uuid ||
          folder.tabs?.some?.(t => t.getAttribute("zen-workspace-id") === space.uuid);
        if (inSpace && !folder.collapsed) {
          try { folder.collapsed = true; } catch {}
        }
      }
    }
  }

  // ---------- watching the active space ----------

  let lastSpace = null;
  function onSpaceMaybeChanged() {
    if (!usable()) return;
    const now = zw().activeWorkspace;
    if (!now || now === lastSpace) return;
    const ids = privateIds();
    const left = lastSpace;
    lastSpace = now;
    if (!ids.has(now)) closePanel();
    if (left && ids.has(left) && !ids.has(now)) {
      relock();
      forgetClosedTabs(new Set([left]));
    }
    if (ids.has(now)) {
      showOpenTabs();
      lockedSince.delete(now);
    } else {
      for (const tab of gBrowser.tabs) if (isPrivateTab(tab, ids)) hideOpenTab(tab);
    }
    for (const tab of gBrowser.tabs) applyHistory(tab, ids);
  }

  const progress = {
    onStateChange(browser, webProgress, _request, flags) {
      if (!webProgress?.isTopLevel) return;
      const SL = Ci.nsIWebProgressListener;
      if (flags & SL.STATE_START && flags & SL.STATE_IS_DOCUMENT) {
        const tab = gBrowser.getTabForBrowser(browser);
        if (tab) {
          applyHistory(tab);
          tab._zcLoadStart = Date.now();
        }
      }
    },
    onLocationChange(browser, webProgress, _request, location, flags) {
      if (!webProgress?.isTopLevel || !location) return;
      const sameDoc = !!(flags & Ci.nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT);
      const tab = gBrowser.getTabForBrowser(browser);
      const ids = privateIds();
      if (!isPrivateTab(tab, ids)) return;
      const url = location.spec;
      record(tab, url);
      if (recordable(url) && !sameDoc) {
        // the page counts from when its load started (redirects included)
        scrubSoon(url, new Date((tab._zcLoadStart || Date.now()) - 5000));
        scrubSearch(url);
      }
      // Firefox registers the new address after telling us; hide it once it has
      if (!ids.has(zw()?.activeWorkspace)) setTimeout(() => hideOpenTab(tab), 0);
    },
  };

  // ---------- Ctrl+H: the space's own history ----------

  const css = `
    #zc-private-history { position: fixed; inset: 0; z-index: 2147483645; display: flex; align-items: flex-start;
      justify-content: center; padding-top: 12vh; background: rgba(0,0,0,.32); font: menu; font-size: 13.5px;
      animation: zcPhFade .12s ease-out; color-scheme: light; }
    @media -moz-pref("zen.view.window.scheme", 0) { #zc-private-history { color-scheme: dark; } }
    @media -moz-pref("zen.view.window.scheme", 2) and (-moz-system-dark-theme) { #zc-private-history { color-scheme: dark; } }
    :root[zen-should-be-dark-mode="true"] #zc-private-history { color-scheme: dark; }
    :root[zen-should-be-dark-mode="false"] #zc-private-history { color-scheme: light; }
    #zc-private-history[hidden] { display: none; }
    #zc-private-history .box { width: min(640px, calc(100vw - 40px)); max-height: 72vh; display: flex; flex-direction: column;
      border-radius: 14px; overflow: hidden; color: light-dark(#1d1d1f, #ececef);
      background: var(--arrowpanel-background, light-dark(#fff, #222226)); border: 1px solid light-dark(rgba(0,0,0,.08), rgba(255,255,255,.08));
      box-shadow: 0 24px 64px rgba(0,0,0,.28), 0 2px 8px rgba(0,0,0,.12); animation: zcPhPop .14s ease-out; }
    #zc-private-history .top { display: flex; align-items: center; gap: 10px; padding: 14px 16px;
      border-bottom: 1px solid light-dark(rgba(0,0,0,.07), rgba(255,255,255,.07)); }
    #zc-private-history .top .lock { flex: none; opacity: .55; font-size: 14px; }
    #zc-private-history input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit;
      font: inherit; font-size: 16px; padding: 0; appearance: none; }
    #zc-private-history input::placeholder { color: light-dark(#8a8a90, #8c8c94); }
    #zc-private-history .count { flex: none; font-size: 12px; color: light-dark(#8a8a90, #8c8c94); }
    #zc-private-history .list { overflow-y: auto; padding: 6px 8px 10px; overscroll-behavior: contain; }
    #zc-private-history h3 { margin: 12px 8px 4px; font-size: 11.5px; font-weight: 600; letter-spacing: .02em;
      text-transform: uppercase; color: light-dark(#8a8a90, #8c8c94); }
    #zc-private-history .row { display: flex; align-items: center; gap: 12px; padding: 6px 8px; border-radius: 7px;
      min-height: 30px; box-sizing: border-box; cursor: pointer; }
    #zc-private-history .row:hover { background: light-dark(rgba(0,0,0,.04), rgba(255,255,255,.05)); }
    #zc-private-history .row.sel { background: light-dark(rgba(0,0,0,.06), rgba(255,255,255,.08)); }
    #zc-private-history .row .t { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #zc-private-history .row .sub { flex: none; max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      font-size: 12px; color: light-dark(#6b6b72, #a0a0a8); }
    #zc-private-history .row .when { flex: none; font-size: 12px; color: light-dark(#8a8a90, #8c8c94); }
    #zc-private-history .row .x { flex: none; visibility: hidden; border: 0; background: none; color: inherit; opacity: .55;
      cursor: pointer; font: inherit; padding: 0 4px; }
    #zc-private-history .row:hover .x, #zc-private-history .row.sel .x { visibility: visible; }
    #zc-private-history .empty { padding: 28px 8px; text-align: center; color: light-dark(#8a8a90, #8c8c94); }
    #zc-private-history .foot { display: flex; align-items: center; justify-content: space-between; gap: 12px;
      padding: 8px 16px; font-size: 12px; color: light-dark(#8a8a90, #8c8c94);
      border-top: 1px solid light-dark(rgba(0,0,0,.07), rgba(255,255,255,.07)); }
    #zc-private-history .foot button { border: 0; background: none; color: light-dark(#b42318, #ff8a80); font: inherit;
      cursor: pointer; padding: 2px 4px; border-radius: 5px; }
    #zc-private-history .foot button:hover { background: light-dark(rgba(180,35,24,.08), rgba(255,138,128,.1)); }
    @keyframes zcPhFade { from { opacity: 0; } }
    @keyframes zcPhPop { from { opacity: 0; transform: translateY(-6px) scale(.985); } }
    @media (prefers-reduced-motion: reduce) { #zc-private-history, #zc-private-history .box { animation: none; } }
  `;

  let panel = null, input, list, count, foot, items = [], sel = 0, panelSpace = null, armed = false;
  const el = (tag, cls, text) => {
    const n = document.createElementNS(HTML, tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  function buildPanel() {
    const style = el("style");
    style.textContent = css;
    panel = el("div");
    panel.id = "zc-private-history";
    panel.hidden = true;
    const box = el("div", "box");
    const top = el("div", "top");
    input = el("input");
    input.placeholder = "Search this space's history";
    count = el("span", "count");
    top.append(el("span", "lock", "🔒"), input, count);
    list = el("div", "list");
    foot = el("div", "foot");
    const hint = el("span", "", "Only this space sees these pages. Enter opens, Shift+Enter opens in a new tab, Delete removes.");
    const clear = el("button", "", "Clear all");
    clear.addEventListener("click", () => {
      if (!panelSpace) return;
      if (!armed) { armed = true; clear.textContent = "Click again to clear"; return; }
      change({ space: panelSpace.uuid, clear: true });
      armed = false;
      clear.textContent = "Clear all";
      render();
    });
    foot.append(hint, clear);
    box.append(top, list, foot);
    panel.append(box);
    (document.body || document.documentElement).append(style, panel);

    panel.addEventListener("mousedown", e => { if (e.target === panel) closePanel(); });
    input.addEventListener("input", () => { sel = 0; render(); });
    panel.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.preventDefault(); closePanel(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { e.preventDefault(); open(items[sel], e.shiftKey); }
      else if (e.key === "Delete" && items[sel]) { e.preventDefault(); removeRow(items[sel]); }
    }, true);
  }

  const day = ms => {
    const d = new Date(ms), t = new Date();
    const y = new Date(t); y.setDate(t.getDate() - 1);
    if (d.toDateString() === t.toDateString()) return "Today";
    if (d.toDateString() === y.toDateString()) return "Yesterday";
    return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  };
  const time = ms => new Date(ms).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const host = url => { try { return new URL(url).host; } catch { return url; } };

  function render() {
    const q = input.value.trim();
    items = q ? search(panelSpace.uuid, q) : search(panelSpace.uuid, "").sort((a, b) => b.last - a.last);
    items = items.slice(0, 300);
    if (sel >= items.length) sel = Math.max(0, items.length - 1);
    count.textContent = items.length ? `${items.length}${items.length === 300 ? "+" : ""}` : "";
    list.replaceChildren();
    if (!items.length) {
      list.append(el("div", "empty", q ? "Nothing in this space matches." : "No pages yet. Pages you open in this space show here, and only here."));
      return;
    }
    let lastDay = "";
    items.forEach((it, i) => {
      const d = q ? "" : day(it.last);
      if (d && d !== lastDay) { list.append(el("h3", "", d)); lastDay = d; }
      const row = el("div", `row${i === sel ? " sel" : ""}`);
      const x = el("button", "x", "✕");
      x.title = "Remove from this space's history";
      x.addEventListener("click", e => { e.stopPropagation(); removeRow(it); });
      row.append(el("span", "t", it.title || it.url), el("span", "sub", host(it.url)), el("span", "when", time(it.last)), x);
      row.addEventListener("click", e => open(it, e.shiftKey || e.ctrlKey || e.button === 1));
      row.addEventListener("mousemove", () => { if (sel !== i) { sel = i; mark(); } });
      it.row = row;
      list.append(row);
    });
  }
  function mark() {
    items.forEach((it, i) => it.row?.classList.toggle("sel", i === sel));
    items[sel]?.row?.scrollIntoView({ block: "nearest" });
  }
  function move(step) {
    if (!items.length) return;
    sel = (sel + step + items.length) % items.length;
    mark();
  }
  function removeRow(it) {
    change({ space: panelSpace.uuid, removeUrl: it.url });
    render();
  }
  function open(it, newTab) {
    if (!it) return;
    closePanel();
    const triggeringPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
    if (newTab) {
      gBrowser.addTrustedTab(it.url, { inBackground: false });
    } else {
      gBrowser.selectedBrowser.fixupAndLoadURIString(it.url, { triggeringPrincipal });
    }
  }
  function openPanel(space) {
    if (!panel) buildPanel();
    panelSpace = space;
    armed = false;
    input.value = "";
    sel = 0;
    render();
    panel.hidden = false;
    input.focus();
  }
  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    gBrowser.selectedBrowser?.focus();
  }

  // Ctrl+H in the space opens its own history instead of the shared one.
  window.addEventListener("keydown", e => {
    if (e.code !== "KeyH" || !e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return;
    if (panel && !panel.hidden) { e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return; }
    const space = activePrivateSpace();
    if (!space) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openPanel(space);
  }, true);

  // ---------- start ----------

  function start() {
    loadStore();
    registerProvider();
    gBrowser.addTabsProgressListener(progress);
    lastSpace = null;
    onSpaceMaybeChanged();
    ensureLockOn();
    // a restart starts locked; clear what the last session left in Recently closed
    forgetClosedTabs(new Set(privateSpaces().filter(s => s.uuid !== zw().activeWorkspace).map(s => s.uuid)));

    // Zen calls these after every space switch
    try { zw().addChangeListeners(onSpaceMaybeChanged); } catch {}
    window.addEventListener("ZenWorkspacesUIUpdate", onSpaceMaybeChanged);
    window.addEventListener("ZenSpaceLockChanged", () => { if (!activePrivateSpace()) closePanel(); });
    // a new <browser> for a tab (woken after unloading) starts without the block
    gBrowser.tabContainer.addEventListener("TabBrowserInserted", e => applyHistory(e.target));
    gBrowser.tabContainer.addEventListener("TabSelect", onSpaceMaybeChanged);
    gBrowser.tabContainer.addEventListener("TabOpen", e => applyHistory(e.target));
    gBrowser.tabContainer.addEventListener("TabAttrModified", e => {
      if (e.detail?.changed?.includes("label") && isPrivateTab(e.target)) recordTitle(e.target);
    });
    gBrowser.tabContainer.addEventListener("TabClose", e => hiddenTabs.delete(e.target));
    // a tab moved into or out of the space: Zen changes its zen-workspace-id
    new MutationObserver(muts => {
      const ids = privateIds();
      for (const m of muts) {
        if (m.target.localName !== "tab") continue;
        applyHistory(m.target, ids);
        if (isPrivateTab(m.target, ids) && !ids.has(zw()?.activeWorkspace)) hideOpenTab(m.target);
      }
    }).observe(document.getElementById("navigator-toolbox") || document.documentElement,
      { attributes: true, attributeFilter: ["zen-workspace-id"], subtree: true });

    const timer = setInterval(() => {
      if (!enabled()) return;
      onSpaceMaybeChanged();
      ensureLockOn();
      unloadIfLongLocked();
    }, 60 * 1000);
    window.addEventListener("unload", () => {
      clearInterval(timer);
      try { zw()?.removeChangeListeners(onSpaceMaybeChanged); } catch {}
      // closing the window you're in Uno with locks it in the other windows too
      try { if (lastSpace && privateIds().has(lastSpace)) lazy.ZenSpaceLock.lockAll(); } catch {}
      try { gBrowser.removeTabsProgressListener(progress); } catch {}
      try { Services.obs.removeObserver(syncObserver, SYNC_TOPIC); } catch {}
    }, { once: true });
  }

  // Spaces are only known once Zen has set them up.
  let started = false;
  const startOnce = () => {
    if (started || !usable()) return;
    started = true;
    try { start(); } catch (e) { console.error("[zen-custom private space] Couldn't start:", e); }
  };
  const ws = zw();
  if (ws?.promiseInitialized) ws.promiseInitialized.then(startOnce, () => {});
  window.addEventListener("AfterWorkspacesSessionRestore", startOnce, { once: true });
  // In case both were missed (Sine can start late), try once more.
  setTimeout(startOnce, 15000);
})();
