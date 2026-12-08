// ==UserScript==
// @name           zen-custom: Update warning
// @description    Flags newer zen-custom, Zen and Sine versions in amber: on Sine's mod list and in Ctrl+, > version.
// @include        main
// ==/UserScript==
//
// A minute after Zen starts, and then once an hour while it runs, this looks
// at which checks are due and asks GitHub only for those:
//   zen-custom  every 5 days   (its VERSION file)
//   Zen         every 12 hours (Zen's latest release)
//   Sine        every 24 hours (Sine's engine.json)
// When one is newer than what's installed, Sine's mod list (Settings > Sine
// Mods) shows an amber "Updates available" box, zen-custom's own card gets an
// amber outline, and the matching row in Ctrl+, > "version" turns amber.
// Your other Sine mods (Zia and the rest) Sine keeps up to date itself.
//
// Each interval is a pref, in hours: zen-custom.update-warning.zen-custom.hours
// (120), .zen.hours (12), .sine.hours (24).
// Light: one hourly timer that usually does nothing; the settings page is only
// watched while an update is waiting and that page is open.
// Switch off with zen-custom.update-warning = false.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-updateWarning";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const ON_PREF = "zen-custom.update-warning";
  const START_DELAY_MS = 60 * 1000;
  const TICK_MS = 60 * 60 * 1000;
  const HTML = "http://www.w3.org/1999/xhtml";

  const enabled = () => Services.prefs.getBoolPref(ON_PREF, true);
  const plain = v => String(v ?? "").trim().replace(/^v/, "");
  const valid = v => /^\d+(\.\d+){0,3}[a-z]*$/i.test(plain(v));
  const readJSON = async (...parts) => IOUtils.readJSON(PathUtils.join(PathUtils.profileDir, "chrome", ...parts));
  const getJSON = async url => {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!response.ok) throw new Error(`GitHub said ${response.status}`);
    return response.json();
  };

  // what to check, how often by default, where the newest is, and what's installed
  const SOURCES = [
    {
      id: "zen-custom", label: "zen-custom", hours: 120,
      how: "click Update now on its card, or type update in Ctrl+, and press Enter",
      newest: async () => {
        const response = await fetch(
          `https://raw.githubusercontent.com/CertifiedRamsey/Zen-custom/main/VERSION?t=${Date.now()}`,
          { signal: AbortSignal.timeout(10000), cache: "no-store" });
        if (!response.ok) throw new Error(`GitHub said ${response.status}`);
        return (await response.text()).slice(0, 40);
      },
      installed: async () => (await readJSON("sine-mods", "mods.json"))?.["zen-custom"]?.version,
    },
    {
      id: "zen", label: "Zen", hours: 12,
      how: "Zen downloads it by itself; restart Zen to finish",
      newest: async () => (await getJSON("https://api.github.com/repos/zen-browser/desktop/releases/latest")).tag_name,
      installed: async () => window.AppConstants?.MOZ_APP_VERSION_DISPLAY || Services.appinfo.version,
    },
    {
      id: "sine", label: "Sine", hours: 24,
      how: "Sine installs it by itself when Zen restarts",
      newest: async () => {
        const branch = Services.prefs.getBoolPref("sine.is-cosine", false) ? "cosine" : "main";
        return (await getJSON(`https://raw.githubusercontent.com/CosmoCreeper/Sine/${branch}/engine.json?t=${Date.now()}`))
          ?.updates?.[0]?.version;
      },
      installed: async () => (await readJSON("JS", "engine.json"))?.version,
    },
  ];
  const prefOf = (s, key) => `${ON_PREF}.${s.id}.${key}`;
  // Sine writes its versions as 2.3.4.1c (c = its "Cosine" builds)
  const comparable = (s, v) => (s.id === "sine" ? plain(v).replace(/c$/i, "") : plain(v));

  const installedCache = new Map(); // these only change with a restart or reinstall
  async function installed(s) {
    if (!installedCache.has(s.id)) {
      let v = "";
      try { v = plain(await s.installed()); } catch {}
      installedCache.set(s.id, v);
    }
    return installedCache.get(s.id);
  }

  // the updates waiting, as [{ id, label, have, newest, how }]
  async function waiting() {
    if (!enabled()) return [];
    const out = [];
    for (const s of SOURCES) {
      const newest = plain(Services.prefs.getStringPref(prefOf(s, "newest"), ""));
      const have = await installed(s);
      if (!valid(newest) || !valid(have)) continue;
      try {
        if (Services.vc.compare(comparable(s, have), comparable(s, newest)) < 0) {
          out.push({ id: s.id, label: s.label, have, newest, how: s.how });
        }
      } catch {}
    }
    return out;
  }
  // the Ctrl+, guide asks this
  window.zcUpdateWarning = { waiting };

  async function checkDue() {
    if (!enabled()) return;
    const now = Math.floor(Date.now() / 1000);
    await Promise.all(SOURCES.map(async s => {
      const every = Math.max(1, Services.prefs.getIntPref(prefOf(s, "hours"), s.hours)) * 3600;
      const last = Services.prefs.getIntPref(prefOf(s, "checked"), 0);
      if (now - last < every && last <= now) return; // checked lately, maybe by another window
      Services.prefs.setIntPref(prefOf(s, "checked"), now); // claim it, so other windows don't ask too
      try {
        const v = plain(await s.newest());
        if (valid(v)) Services.prefs.setStringPref(prefOf(s, "newest"), v);
      } catch (e) {
        console.warn(`[zen-custom update warning] Couldn't check ${s.label}:`, e);
        Services.prefs.setIntPref(prefOf(s, "checked"), now - every + 3600); // try again in an hour
      }
    }));
  }

  // ---------- Sine's mod list ----------

  // zen-custom's update command: update.ps1 at home; bootstrap.ps1 on a PC
  // that bootstrap set up (it puts Zen in AppData\Local\Zen Browser)
  const RAW = "https://raw.githubusercontent.com/CertifiedRamsey/Zen-custom/main/";
  function updateCommand() {
    let appDir = "";
    try { appDir = Services.dirsvc.get("GreD", Ci.nsIFile).path.toLowerCase(); } catch {}
    const school = /\\appdata\\local\\zen browser(\\|$)/.test(appDir);
    return `irm ${RAW}${school ? "bootstrap.ps1" : "update.ps1"} | iex`;
  }

  // Copies the update command, then opens PowerShell with it typed at the
  // prompt (not run: you press Enter there, and it closes Zen itself).
  function updateZenCustom() {
    const cmd = updateCommand();
    Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(cmd);
    const ps = Services.dirsvc.get("WinD", Ci.nsIFile);
    for (const part of ["System32", "WindowsPowerShell", "v1.0", "powershell.exe"]) ps.append(part);
    if (!ps.exists()) throw new Error("PowerShell not found; the command is copied, paste it into PowerShell");
    // PSReadLine (part of Windows PowerShell 5.1) raises OnIdle while it waits
    // at the prompt; Insert then types the command there, whatever window is
    // in front and whatever Caps Lock says. Without PSReadLine it never fires,
    // and the note says to paste it instead.
    const script = [
      "$host.UI.RawUI.WindowTitle = 'Update zen-custom'",
      "Write-Host 'The zen-custom update command is below. Press Enter to run it (it closes and reopens Zen).' -ForegroundColor Cyan",
      "Write-Host 'If it is not there, right-click to paste it (it is copied), then press Enter.' -ForegroundColor DarkGray",
      "$null = Register-EngineEvent -SourceIdentifier PowerShell.OnIdle -MaxTriggerCount 1 -Action " +
        `{ [Microsoft.PowerShell.PSConsoleReadLine]::Insert('${cmd}') }`,
    ].join("; ");
    const proc = Cc["@mozilla.org/process/util;1"].createInstance(Ci.nsIProcess);
    proc.init(ps);
    const args = ["-NoExit", "-NoLogo", "-Command", script];
    proc.runw(false, args, args.length);
  }

  const STYLE = `
    #zc-updates-box { margin: 0 0 12px; padding: 10px 12px; border-radius: 8px; border: 2px solid #e0a020;
      background: light-dark(rgba(224,160,32,.08), rgba(224,160,32,.10)); }
    #zc-updates-box b { display: block; margin-bottom: 4px; color: light-dark(#9a5b00, #f2b84b); }
    #zc-updates-box div { font-size: 12.5px; line-height: 1.5; }
    .sineItem[zc-outdated] { outline: 2px solid #e0a020 !important; outline-offset: -2px; border-radius: 8px; }
    .sineItem[zc-outdated] .zc-update-line { display: block; margin-top: 4px; font-size: 12px; font-weight: 600;
      color: light-dark(#9a5b00, #f2b84b); }
    .zc-update-go { margin-left: 6px; padding: 2px 10px; border-radius: 6px; border: 1px solid #e0a020; cursor: pointer;
      font: inherit; color: inherit; background: light-dark(rgba(224,160,32,.15), rgba(224,160,32,.2)); }
    .zc-update-go:hover { background: light-dark(rgba(224,160,32,.3), rgba(224,160,32,.35)); }
  `;

  const watched = new WeakSet();
  const pages = new Set(); // weak refs to the settings pages being watched
  function unmark(doc) {
    doc?.getElementById("zc-updates-box")?.remove();
    const card = doc?.querySelector(".sineItem[zc-outdated]");
    card?.removeAttribute("zc-outdated");
    card?.querySelector(".zc-update-line")?.remove();
  }

  function mark(doc, list) {
    const modsList = doc.getElementById("sineModsList");
    if (!modsList) return;
    if (!doc.getElementById("zc-update-warning-style")) {
      const style = doc.createElementNS(HTML, "style");
      style.id = "zc-update-warning-style";
      style.textContent = STYLE;
      (doc.head || doc.documentElement).append(style);
    }
    if (!doc.getElementById("zc-updates-box")) {
      const box = doc.createElementNS(HTML, "div");
      box.id = "zc-updates-box";
      const title = doc.createElementNS(HTML, "b");
      title.textContent = "Updates available";
      box.append(title);
      for (const u of list) {
        const line = doc.createElementNS(HTML, "div");
        line.textContent = `${u.label} ${u.have} → ${u.newest}: ${u.how}.`;
        box.append(line);
      }
      modsList.before(box);
    }
    const mine = list.find(u => u.id === "zen-custom");
    const card = mine && modsList.querySelector('.sineItem[mod-id="zen-custom"]');
    if (card && !card.hasAttribute("zc-outdated")) {
      card.setAttribute("zc-outdated", "");
      const line = doc.createElementNS(HTML, "span");
      line.className = "zc-update-line";
      line.textContent = `Update available: ${mine.have} → ${mine.newest}. `;
      // a click copies the update command and opens PowerShell with it typed in
      const go = doc.createElementNS(HTML, "button");
      go.className = "zc-update-go";
      go.textContent = "Update now";
      go.type = "button";
      go.addEventListener("click", e => {
        e.stopPropagation(); // never toggles or opens the card
        if (go.disabled) return;
        go.disabled = true; // one PowerShell per click
        try {
          updateZenCustom();
          go.textContent = "PowerShell opened: press Enter there";
        } catch (err) {
          console.error("[zen-custom update warning] Couldn't open PowerShell:", err);
          go.textContent = "Couldn't open PowerShell: type update in Ctrl+, instead";
        }
      });
      line.append(go);
      (card.querySelector(".sineItemContent") || card).append(line);
    }
  }

  // what's waiting now; each watched page draws from this, so a change redraws it
  let current = [];

  function watchSettings(doc) {
    if (!doc || watched.has(doc) || !doc.documentURI?.startsWith("about:preferences")) return;
    watched.add(doc);
    pages.add(Cu.getWeakReference(doc));
    const start = () => {
      const draw = () => { if (current.length) mark(doc, current); };
      draw();
      // Sine builds its list when its page is opened, and rebuilds it after changes
      const observer = new doc.defaultView.MutationObserver(draw);
      observer.observe(doc.documentElement, { childList: true, subtree: true });
      doc.defaultView.addEventListener("pagehide", () => observer.disconnect(), { once: true });
    };
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
  }

  // settings pages opened in this window, while an update is waiting
  const docObserver = {
    observe(doc) {
      try {
        if (doc?.defaultView?.browsingContext?.topChromeWindow === window) watchSettings(doc);
      } catch {}
    },
  };
  let observing = false;
  async function refresh() {
    const list = await waiting();
    const key = list.map(u => `${u.id}:${u.newest}`).join(",");
    if (key !== current.map(u => `${u.id}:${u.newest}`).join(",")) {
      current = list;
      for (const ref of pages) { // redraw open pages with what waits now
        const doc = ref.get();
        if (!doc) { pages.delete(ref); continue; }
        unmark(doc);
        if (list.length) mark(doc, list);
      }
    }
    if (list.length && !observing) {
      Services.obs.addObserver(docObserver, "document-element-inserted");
      observing = true;
      for (const browser of gBrowser.browsers) {
        const doc = !browser.isRemoteBrowser && browser.currentURI?.spec.startsWith("about:preferences") && browser.contentDocument;
        if (doc) watchSettings(doc);
      }
    } else if (!list.length && observing) {
      Services.obs.removeObserver(docObserver, "document-element-inserted");
      observing = false;
    }
  }

  let refreshQueued = false;
  const prefObserver = {
    observe(_s, _t, name) {
      // ignore the "checked" stamps; react to on/off and new versions
      if (name.endsWith(".checked") || refreshQueued) return;
      refreshQueued = true;
      Promise.resolve().then(() => { refreshQueued = false; refresh(); });
    },
  };
  Services.prefs.addObserver(ON_PREF, prefObserver); // prefix: also catches the .newest prefs

  refresh(); // a newer version found earlier shows straight away
  let tick = null;
  const startTimer = setTimeout(async () => {
    await checkDue();
    refresh();
    tick = setInterval(checkDue, TICK_MS); // only fetches what's due
  }, START_DELAY_MS);

  window.addEventListener("unload", () => {
    clearTimeout(startTimer);
    clearInterval(tick);
    Services.prefs.removeObserver(ON_PREF, prefObserver);
    if (observing) Services.obs.removeObserver(docObserver, "document-element-inserted");
  }, { once: true });
})();
