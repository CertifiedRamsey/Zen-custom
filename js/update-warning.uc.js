// ==UserScript==
// @name           zen-custom: Update warning
// @description    Turns zen-custom's Sine mod card amber when GitHub has a newer zen-custom.
// @include        main
// ==/UserScript==
//
// A minute after Zen starts, at most once every 5 days, this asks GitHub
// for zen-custom's newest VERSION (one small text file). When it's newer
// than the one installed, zen-custom's card in Sine's mod list (Settings >
// Sine Mods) gets an amber outline and an "Update available" line, and the
// zen-custom row in Ctrl+, > "version" turns amber too.
//
// Light: one timer at startup, then nothing. It only watches the settings
// page while an update is waiting and that page is open.
// Switch off with zen-custom.update-warning = false.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-updateWarning";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const ON_PREF = "zen-custom.update-warning";
  const NEWEST_PREF = "zen-custom.update-warning.newest"; // newest VERSION seen on GitHub
  const CHECKED_PREF = "zen-custom.update-warning.checked"; // when, in seconds since 1970
  const VERSION_URL = "https://raw.githubusercontent.com/CertifiedRamsey/Zen-custom/main/VERSION";
  const EVERY_S = 5 * 24 * 60 * 60; // every 5 days
  const START_DELAY_MS = 60 * 1000;

  const enabled = () => Services.prefs.getBoolPref(ON_PREF, true);
  const plain = v => String(v ?? "").trim().replace(/^v/, "");
  const valid = v => /^\d+(\.\d+){0,3}$/.test(plain(v));

  let installed = null; // set once; it only changes with a reinstall and restart
  async function installedVersion() {
    if (installed !== null) return installed;
    try {
      const path = PathUtils.join(PathUtils.profileDir, "chrome", "sine-mods", "mods.json");
      installed = plain((await IOUtils.readJSON(path))?.["zen-custom"]?.version);
    } catch {
      installed = "";
    }
    return installed;
  }

  // what's newer, or null
  async function waiting() {
    if (!enabled()) return null;
    const newest = plain(Services.prefs.getStringPref(NEWEST_PREF, ""));
    const have = await installedVersion();
    if (!valid(newest) || !valid(have)) return null;
    try {
      return Services.vc.compare(have, newest) < 0 ? { have, newest } : null;
    } catch {
      return null;
    }
  }
  // the Ctrl+, guide asks this
  window.zcUpdateWarning = { waiting };

  async function check() {
    const now = Math.floor(Date.now() / 1000);
    const last = Services.prefs.getIntPref(CHECKED_PREF, 0);
    if (now - last < EVERY_S && last <= now) return; // checked lately, maybe by another window
    Services.prefs.setIntPref(CHECKED_PREF, now); // claim it, so other windows don't ask too
    try {
      const response = await fetch(`${VERSION_URL}?t=${Date.now()}`, { signal: AbortSignal.timeout(10000), cache: "no-store" });
      if (!response.ok) throw new Error(`GitHub said ${response.status}`);
      const text = plain((await response.text()).slice(0, 40));
      if (valid(text)) Services.prefs.setStringPref(NEWEST_PREF, text);
    } catch (e) {
      console.warn("[zen-custom update warning] Couldn't check GitHub:", e);
      Services.prefs.setIntPref(CHECKED_PREF, now - EVERY_S + 60 * 60); // try again in an hour
    }
  }

  // ---------- Sine's mod card ----------

  const STYLE = `
    .sineItem[zc-outdated] { outline: 2px solid #e0a020 !important; outline-offset: -2px; border-radius: 8px; }
    .sineItem[zc-outdated] .zc-update-line { display: block; margin-top: 4px; font-size: 12px; font-weight: 600;
      color: light-dark(#9a5b00, #f2b84b); }
  `;

  const watched = new WeakSet();
  const pages = new Set(); // weak refs to marked settings pages, cleared when switched off
  function unmarkAll() {
    for (const ref of pages) {
      const doc = ref.get();
      const card = doc?.querySelector('.sineItem[zc-outdated]');
      card?.removeAttribute("zc-outdated");
      card?.querySelector(".zc-update-line")?.remove();
    }
    pages.clear();
  }
  function markCard(doc, info) {
    const card = doc.querySelector('#sineModsList .sineItem[mod-id="zen-custom"]');
    if (!card || card.hasAttribute("zc-outdated")) return;
    if (!doc.getElementById("zc-update-warning-style")) {
      const style = doc.createElementNS("http://www.w3.org/1999/xhtml", "style");
      style.id = "zc-update-warning-style";
      style.textContent = STYLE;
      (doc.head || doc.documentElement).append(style);
    }
    card.setAttribute("zc-outdated", "");
    const line = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
    line.className = "zc-update-line";
    line.textContent = `Update available: ${info.have} → ${info.newest}. Close Zen and run the update command.`;
    (card.querySelector(".sineItemContent") || card).append(line);
  }

  async function watchSettings(doc) {
    if (!doc || watched.has(doc) || !doc.documentURI?.startsWith("about:preferences")) return;
    const info = await waiting();
    if (!info) return;
    watched.add(doc);
    pages.add(Cu.getWeakReference(doc));
    const start = () => {
      markCard(doc, info);
      // Sine builds its list when its page is opened, and rebuilds it after changes
      const observer = new doc.defaultView.MutationObserver(() => markCard(doc, info));
      observer.observe(doc.documentElement, { childList: true, subtree: true });
      doc.defaultView.addEventListener("pagehide", () => observer.disconnect(), { once: true });
    };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }

  // settings pages opened in this window, while an update is waiting
  const observer = {
    observe(doc) {
      try {
        if (doc?.defaultView?.browsingContext?.topChromeWindow === window) watchSettings(doc);
      } catch {}
    },
  };
  let observing = false;
  async function refresh() {
    const info = await waiting();
    if (info && !observing) {
      Services.obs.addObserver(observer, "document-element-inserted");
      observing = true;
      for (const browser of gBrowser.browsers) {
        if (browser.currentURI?.spec.startsWith("about:preferences") && !browser.isRemoteBrowser) {
          watchSettings(browser.contentDocument);
        }
      }
    } else if (!info && observing) {
      Services.obs.removeObserver(observer, "document-element-inserted");
      observing = false;
      unmarkAll();
    }
  }

  const prefObserver = { observe: () => refresh() };
  Services.prefs.addObserver(ON_PREF, prefObserver); // also catches .newest
  const startTimer = setTimeout(async () => {
    if (enabled()) await check();
    refresh();
  }, START_DELAY_MS);

  window.addEventListener("unload", () => {
    clearTimeout(startTimer);
    Services.prefs.removeObserver(ON_PREF, prefObserver);
    if (observing) Services.obs.removeObserver(observer, "document-element-inserted");
  }, { once: true });
})();
