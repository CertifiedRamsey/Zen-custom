// ==UserScript==
// @name           zen-custom: Memory guard
// @description    Quietly reloads or sleeps hidden background tabs that grow too big (WhatsApp Web and the like).
// @include        main
// ==/UserScript==
//
// Some sites, WhatsApp Web above all, keep growing the longer they stay open
// (900 MB a tab is common). Every 5 minutes this looks at how much memory each
// tab uses (the same numbers as Tab Monitor) and, for a tab that is hidden and
// you haven't looked at for 10 minutes:
//   - WhatsApp Web over 700 MB: reloads it. It comes back at ~250-350 MB and
//     keeps its notifications (a sleeping WhatsApp tab wouldn't get any).
//   - any other tab over 1 GB: puts it to sleep, as Tab Monitor's Sleep does.
//
// Never touched: the tab showing in any Zen window (even while you're in
// another app), both sides of a split view, Glance, tabs playing sound, in
// picture-in-picture or using your camera, mic or screen, and tabs in your
// "Patient" containers. A tab it reloaded is left alone for 30 minutes.
// Tab Monitor (Shift+Esc) shows what it did last.
//
// Prefs (about:config):
//   zen-custom.memory-guard            on/off
//   zen-custom.memory-guard.rules      JSON list of {"site", "mb", "action": "reload"|"sleep"}
//   zen-custom.memory-guard.sleep-mb   limit for every other tab (1000)
//   zen-custom.memory-guard.idle-min   minutes since you last looked at it (10)
// Light: one check every 5 minutes, a few milliseconds each.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-memoryGuard";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.memory-guard";
  const EVERY_MS = 5 * 60 * 1000;
  const COOLDOWN_MS = 30 * 60 * 1000;
  const DEFAULT_RULES = [{ site: "web.whatsapp.com", mb: 700, action: "reload" }];
  const MB = 1024 * 1024;

  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  const intPref = (name, fallback, min) => Math.max(min, Services.prefs.getIntPref(name, fallback));
  function rules() {
    try {
      const list = JSON.parse(Services.prefs.getStringPref(`${PREF}.rules`, JSON.stringify(DEFAULT_RULES)));
      return Array.isArray(list) ? list.filter(r => r && typeof r.site === "string" && r.mb > 0) : DEFAULT_RULES;
    } catch {
      return DEFAULT_RULES;
    }
  }

  const isAsleep = tab => !tab.linkedPanel || tab.hasAttribute("pending") || tab.hasAttribute("discarded");
  function host(tab) {
    try { return tab.linkedBrowser.currentURI.host || ""; } catch { return ""; }
  }
  function pid(tab) {
    try {
      const b = tab.linkedBrowser;
      return b?.browsingContext?.currentWindowGlobal?.osPid || b?.frameLoader?.remoteTab?.osPid || 0;
    } catch {
      return 0;
    }
  }
  function isPatient(tab) {
    const id = tab.userContextId || 0;
    if (!id) return false;
    try {
      return /^patient\b/i.test(ContextualIdentityService.getUserContextLabel(id) || "");
    } catch {
      return true; // can't tell: leave it alone
    }
  }
  // showing on screen in this window (whether or not Zen is the app in front)
  function onScreen(tab) {
    if (tab.selected || tab.linkedBrowser?.docShellIsActive) return true;
    // the page behind a Glance, and tabs Zen draws as selected
    if (tab.hasAttribute("glance-id") || tab.hasAttribute("visuallyselected")) return true;
    if (tab.group?.hasAttribute?.("split-view-group") && tab.group.tabs?.some(t => t.selected)) return true;
    if (tab.splitview?.tabs?.some?.(t => t.selected)) return true;
    return false;
  }
  function leaveAlone(tab) {
    return tab.closing || isAsleep(tab) || onScreen(tab) || tab.hasAttribute("zen-glance-tab") ||
      tab.hasAttribute("soundplaying") || tab.hasAttribute("pictureinpicture") || tab.hasAttribute("sharing") ||
      tab.hasAttribute("busy") || isPatient(tab);
  }

  const touched = new WeakMap(); // tab -> when the guard last acted on it
  const log = []; // newest first, for Tab Monitor
  window.zcMemoryGuard = { log };

  async function check() {
    if (!enabled()) return;
    const idleMs = intPref(`${PREF}.idle-min`, 10, 1) * 60 * 1000;
    const sleepMb = intPref(`${PREF}.sleep-mb`, 1000, 200);
    const now = Date.now();
    const candidates = gBrowser.tabs.filter(t => !leaveAlone(t) && now - (t.lastAccessed || now) >= idleMs &&
      !(now - (touched.get(t) || 0) < COOLDOWN_MS));
    if (!candidates.length) return;

    const info = await ChromeUtils.requestProcInfo();
    const mem = new Map();
    for (const p of [info, ...info.children]) mem.set(p.pid, p.memory || 0);
    // tabs of one site share a process, across windows too: split its memory between them
    const share = new Map();
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      for (const t of win.gBrowser?.tabs ?? []) {
        if (isAsleep(t)) continue;
        const id = pid(t);
        if (id) share.set(id, (share.get(id) || 0) + 1);
      }
    }
    const ruleList = rules();

    for (const tab of candidates) {
      if (leaveAlone(tab)) continue; // things changed while we measured
      const id = pid(tab);
      if (!id || !mem.has(id)) continue;
      const mb = mem.get(id) / (share.get(id) || 1) / MB;
      const h = host(tab);
      const rule = ruleList.find(r => h === r.site || h.endsWith("." + r.site));
      const limit = rule ? rule.mb : sleepMb;
      if (mb < limit) continue;
      const action = rule?.action === "reload" ? "reload" : "sleep";
      try {
        if (action === "reload") tab.linkedBrowser.reload();
        else if (!gBrowser.discardBrowser(tab)) continue; // the page said no (unsaved form and the like)
      } catch (e) {
        console.warn("[zen-custom memory guard]", e);
        continue;
      }
      touched.set(tab, now);
      log.unshift({ at: now, action, title: tab.label || h, mb: Math.round(mb) });
      log.length = Math.min(log.length, 20);
    }
  }

  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await check(); } catch (e) { console.warn("[zen-custom memory guard]", e); }
    busy = false;
  }, EVERY_MS);
  window.addEventListener("unload", () => clearInterval(timer), { once: true });
})();
