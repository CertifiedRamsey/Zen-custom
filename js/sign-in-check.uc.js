// ==UserScript==
// @name           zen-custom: Sign-in check
// @description    See which of your sites are signed in for each container (one container per email) and sign in to the missing ones with the email already typed.
// @include        main
// ==/UserScript==
//
// The idea: one container per email address. Sign in to each email once per
// computer, and every space that uses that container is signed in too.
//
// Ctrl+, > "Sign-in check" (or Ctrl+Alt+I) opens a panel listing each
// container that has an email set (or has tabs on these sites) and, for the
// sites its Essentials and pinned tabs use, whether it is signed in. "Sign in"
// opens that site's sign-in page in that container; Google gets the email
// typed for you, so your saved password fills in and you approve on your phone.
// "Sign in to all missing" does that for every missing site of a container,
// Google first (Claude, ChatGPT, Notion and Canva then only need "Continue
// with Google").
//
// Email hints: when a page in a container with an email goes to Google's or
// Microsoft's sign-in (including "Continue with Google" on other sites), the
// email is passed as a hint, so the right account is picked or typed. Pages
// that already name an account are left alone.
//
// "Signed in" is worked out from whether the site's login cookie exists in
// that container: only cookie NAMES are looked at, never their values (GitHub's
// "logged_in" yes/no flag is the one exception). Some sites (Canva, Raycast)
// don't say clearly, so they show "open to check".
//
// Never for Patient containers: they are not listed, get no hints, and their
// cookies are not looked at.
//
// Prefs:
//   zen-custom.sign-in          on/off (the panel, Ctrl+Alt+I and the hints)
//   zen-custom.sign-in.hints    email hints on Google/Microsoft sign-in pages
//   zen-custom.sign-in.emails   JSON {"container name": "email"}. Set in the
//                               panel. Keyed by NAME so it works on every PC;
//                               it syncs through your Mozilla account.
// Light: no timers. The hint check runs per page load but stops at the host
// name for every site except Google's and Microsoft's sign-in hosts.

(() => {
  "use strict";

  const loadedMark = "zc-loaded-signInCheck";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.sign-in";
  const HINTS_PREF = `${PREF}.hints`;
  const EMAILS_PREF = `${PREF}.emails`;
  const HTML = "http://www.w3.org/1999/xhtml";

  // Sync the email list through the Mozilla account. A control pref set on the
  // default branch is honoured without services.sync.prefs.dangerously_allow_arbitrary.
  try {
    Services.prefs.getDefaultBranch("").setBoolPref(`services.sync.prefs.sync.${EMAILS_PREF}`, true);
  } catch (e) { console.error("Sign-in check:", e); }

  const enabled = () => Services.prefs.getBoolPref(PREF, true);
  const isPatientName = name => /^patient\b/i.test(name || "");

  const containerService = () => {
    try {
      return ChromeUtils.importESModule("resource://gre/modules/ContextualIdentityService.sys.mjs").ContextualIdentityService;
    } catch {
      return window.ContextualIdentityService || null;
    }
  };
  const containerName = id => {
    try { return containerService()?.getUserContextLabel(id) || ""; } catch { return ""; }
  };

  function readEmails() {
    try {
      const m = JSON.parse(Services.prefs.getStringPref(EMAILS_PREF, "{}"));
      return m && typeof m === "object" && !Array.isArray(m) ? m : {};
    } catch {
      return {};
    }
  }
  const validEmail = s => typeof s === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());
  function emailForName(name) {
    if (!name || isPatientName(name)) return "";
    const e = readEmails()[name];
    return validEmail(e) ? e.trim() : "";
  }
  function setEmail(name, email) {
    const m = readEmails();
    email = (email || "").trim();
    if (email) m[name] = email;
    else delete m[name];
    Services.prefs.setStringPref(EMAILS_PREF, JSON.stringify(m));
  }

  // ---------- sites ----------
  // match: hosts that mean "this container uses this site" (exact or subdomain)
  // cookies: base domains to look in, and test(names, cookies) -> true/false/null
  const enc = encodeURIComponent;
  const SITES = [
    { id: "google", label: "Google (Gmail, Drive, YouTube, Calendar)",
      match: ["google.com", "youtube.com"],
      domains: ["google.com"], test: n => n.has("SID") || n.has("__Secure-1PSID"),
      url: e => e
        ? `https://accounts.google.com/ServiceLogin?Email=${enc(e)}&continue=${enc("https://mail.google.com/mail/")}`
        : "https://accounts.google.com/ServiceLogin" },
    { id: "ulwazi", label: "Ulwazi (Wits sign-in)",
      match: ["ulwazi.wits.ac.za"],
      domains: ["wits.ac.za"], test: n => n.has("canvas_session") || n.has("_normandy_session"),
      note: (attrs) => hasCookie("microsoftonline.com", attrs, "ESTSAUTHPERSISTENT") ? "one click (Wits sign-in remembered)" : "",
      url: () => "https://ulwazi.wits.ac.za/login/saml" },
    { id: "claude", label: "Claude", match: ["claude.ai"],
      domains: ["claude.ai"], test: n => n.has("sessionKey"),
      url: () => "https://claude.ai/login" },
    { id: "chatgpt", label: "ChatGPT", match: ["chatgpt.com"],
      domains: ["chatgpt.com"], test: n => [...n].some(x => x.startsWith("__Secure-next-auth.session-token")),
      url: () => "https://chatgpt.com/auth/login" },
    { id: "notion", label: "Notion", match: ["notion.so", "notion.com", "notion.site"],
      domains: ["notion.so", "notion.com"], test: n => n.has("token_v2"),
      url: () => "https://www.notion.so/login" },
    { id: "canva", label: "Canva", match: ["canva.com"],
      domains: [], test: () => null, url: () => "https://www.canva.com/login" },
    { id: "github", label: "GitHub", match: ["github.com"],
      domains: [], test: () => null, url: () => "https://github.com/login" },
    { id: "raycast", label: "Raycast", match: ["raycast.com"],
      domains: [], test: () => null, url: () => "https://www.raycast.com/login" },
  ];
  // GitHub has a plain yes/no flag cookie; read it (the only value looked at)
  const githubSignedIn = attrs => {
    try {
      return Services.cookies.getCookiesFromHost("github.com", attrs)
        .some(c => c.name === "logged_in" && c.value === "yes");
    } catch { return null; }
  };

  const hostMatches = (host, list) => list.some(d => host === d || host.endsWith("." + d));

  function cookieNames(domain, attrs) {
    try {
      return Services.cookies.getCookiesFromHost(domain, attrs).map(c => c.name);
    } catch {
      return [];
    }
  }
  const hasCookie = (domain, attrs, name) => cookieNames(domain, attrs).includes(name);

  // true signed in, false not, null can't tell
  function status(site, id) {
    const attrs = { userContextId: id };
    if (site.id === "github") return githubSignedIn(attrs);
    if (!site.domains.length) return null;
    const names = new Set(site.domains.flatMap(d => cookieNames(d, attrs)));
    return site.test(names);
  }

  // every tab Zen keeps across all spaces: Essentials rows hidden in this space too
  function allTabs() {
    const set = new Set(gBrowser.tabs);
    for (const t of document.querySelectorAll("tab[zen-essential], tab[pinned]")) set.add(t);
    return [...set];
  }
  const tabHost = tab => {
    try { return tab.linkedBrowser?.currentURI?.asciiHost || ""; } catch { return ""; }
  };
  // a pending (asleep) tab hasn't loaded its URL into currentURI yet
  const tabUrlHost = tab => {
    const h = tabHost(tab);
    if (h) return h;
    try {
      const st = JSON.parse(SessionStore.getTabState(tab));
      const u = st.entries?.[st.index - 1 || 0]?.url || st.entries?.at?.(-1)?.url;
      return u ? Services.io.newURI(u).asciiHost : "";
    } catch { return ""; }
  };

  // [{ id, name, email, sites: [site...] }] for every non-Patient container worth showing
  function collect() {
    const service = containerService();
    const containers = (service?.getPublicIdentities?.() || [])
      .map(c => ({ id: c.userContextId, name: containerName(c.userContextId) }))
      .filter(c => c.name && !isPatientName(c.name));
    const used = new Map(containers.map(c => [c.id, new Set()]));
    for (const tab of allTabs()) {
      if (!tab.pinned && !tab.hasAttribute("zen-essential")) continue;
      const id = parseInt(tab.getAttribute("usercontextid") || "0", 10) || 0;
      if (!used.has(id)) continue;
      const host = tabUrlHost(tab);
      if (!host) continue;
      for (const s of SITES) if (hostMatches(host, s.match)) used.get(id).add(s.id);
    }
    const out = [];
    for (const c of containers) {
      const email = emailForName(c.name);
      const ids = used.get(c.id);
      if (email && /@gmail\.com$/i.test(email)) ids.add("google");
      if (!email && !ids.size) continue;
      out.push({ ...c, email, sites: SITES.filter(s => ids.has(s.id)) });
    }
    return out;
  }

  function openIn(url, userContextId, select) {
    const tab = gBrowser.addTrustedTab(url, { userContextId, inBackground: !select });
    if (select) gBrowser.selectedTab = tab;
    return tab;
  }

  // ---------- email hints on Google / Microsoft sign-in ----------
  // One observer per window, removed when the window closes. With two windows
  // both may see a load: the second redirect is to the same address, harmless.
  {
    const DOC = Ci.nsIContentPolicy.TYPE_DOCUMENT;
    const googlePath = /^\/(o\/oauth2\/|signin\/oauth|ServiceLogin|AccountChooser|v3\/signin\/|InteractiveLogin)/;
    const msPath = /\/oauth2\/(v2\.0\/)?authorize/;
    const observer = {
      observe(subject) {
        try {
          if (!Services.prefs.getBoolPref(PREF, true) || !Services.prefs.getBoolPref(HINTS_PREF, true)) return;
          const ch = subject.QueryInterface(Ci.nsIHttpChannel);
          const uri = ch.URI;
          const host = uri.asciiHost;
          const google = host === "accounts.google.com";
          if (!google && host !== "login.microsoftonline.com") return;
          if (ch.requestMethod !== "GET" || ch.loadInfo?.externalContentPolicyType !== DOC) return;
          if (!(google ? googlePath : msPath).test(uri.filePath)) return;
          const q = uri.query || "";
          if (/(^|&)(login_hint|Email|authuser|identifier)=/i.test(q)) return;
          const id = ch.loadInfo.originAttributes?.userContextId || 0;
          if (!id) return;
          const name = (() => {
            try {
              return ChromeUtils.importESModule("resource://gre/modules/ContextualIdentityService.sys.mjs")
                .ContextualIdentityService.getUserContextLabel(id) || "";
            } catch { return ""; }
          })();
          if (!name || /^patient\b/i.test(name)) return;
          let email = "";
          try { email = JSON.parse(Services.prefs.getStringPref(EMAILS_PREF, "{}"))[name] || ""; } catch {}
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
          // Microsoft: only for that organisation's emails, not a Gmail in the Wits box
          if (!google && /@gmail\.com$/i.test(email)) return;
          const spec = uri.spec.replace(/#.*$/, "");
          const add = `${q ? "&" : "?"}login_hint=${encodeURIComponent(email.trim())}`;
          ch.redirectTo(Services.io.newURI(spec + add + (uri.ref ? "#" + uri.ref : "")));
        } catch (e) {
          // never break a page load over a hint
        }
      },
    };
    Services.obs.addObserver(observer, "http-on-modify-request");
    window.addEventListener("unload", () => Services.obs.removeObserver(observer, "http-on-modify-request"), { once: true });
  }

  // ---------- UI ----------
  function h(tag, attrs = {}, ...kids) {
    const el = document.createElementNS(HTML, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "onclick") el.addEventListener("click", v);
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids) if (kid) el.append(kid);
    return el;
  }

  const css = `
    #zsi-panel { --panel-padding: 0; }
    #zsi { width: 470px; max-height: 75vh; overflow-y: auto; padding: 12px 14px; font: menu; font-size: 13px; }
    #zsi .big { font-size: 15px; font-weight: 600; }
    #zsi .sub { opacity: .7; font-size: 12px; margin: 2px 0 8px; }
    #zsi button { font: inherit; font-size: 11px; padding: 2px 9px; border-radius: 6px; border: 1px solid color-mix(in srgb, currentColor 25%, transparent); background: transparent; color: inherit; cursor: pointer; }
    #zsi button:hover { background: color-mix(in srgb, currentColor 10%, transparent); }
    #zsi button.primary { background: AccentColor; color: AccentColorText; border-color: transparent; }
    #zsi .box { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, currentColor 5%, transparent); }
    #zsi .box.here { outline: 1px solid color-mix(in srgb, AccentColor 60%, transparent); }
    #zsi .head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-weight: 600; }
    #zsi .head input { flex: 1; min-width: 0; font: inherit; font-size: 12px; font-weight: 400; padding: 2px 6px; border-radius: 5px; border: 1px solid color-mix(in srgb, currentColor 20%, transparent); background: transparent; color: inherit; }
    #zsi .row { display: grid; grid-template-columns: 18px 1fr auto auto; gap: 8px; align-items: center; padding: 4px 0; }
    #zsi .st { font-size: 12px; opacity: .85; }
    #zsi .ok { color: #30a46c; }
    #zsi .no { color: #e5484d; }
    #zsi .foot { margin-top: 10px; display: flex; gap: 8px; align-items: center; }
    #zsi .note { margin-top: 10px; opacity: .6; font-size: 11px; }
    #zsi .empty { opacity: .7; padding: 6px 0; }
  `;

  const panel = document.createXULElement("panel");
  panel.id = "zsi-panel";
  panel.setAttribute("type", "arrow");
  panel.setAttribute("role", "dialog");
  const root = h("div", { id: "zsi" });
  panel.append(h("style", { text: css }), root);
  document.getElementById("mainPopupSet").append(panel);

  let showAll = false;
  let cookieWatch = null;
  let renderQueued = false;
  const queueRender = () => {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => { renderQueued = false; if (panel.state === "open") render(); }, 400);
  };

  const activeContainer = () => {
    try { return gZenWorkspaces.getActiveWorkspaceFromCache?.()?.containerTabId || 0; } catch { return 0; }
  };

  function signInAll(c, missing) {
    // Google first and in front; the rest wait behind it for "Continue with Google"
    const order = [...missing].sort((a, b) => (a.id === "google" ? -1 : b.id === "google" ? 1 : 0));
    order.forEach((s, i) => openIn(s.url(c.email), c.id, i === 0));
    panel.hidePopup();
  }

  function render() {
    const here = activeContainer();
    let list = collect();
    const anyHere = list.some(c => c.id === here);
    if (!showAll && anyHere) list = list.filter(c => c.id === here);
    list.sort((a, b) => (a.id === here ? -1 : b.id === here ? 1 : 0));

    const frag = document.createDocumentFragment();
    frag.append(
      h("div", { class: "big", text: "🔑 Sign-in check" }),
      h("div", { class: "sub", text: "One container per email. Sign in once per computer and every space using it is signed in." }));

    if (!list.length) {
      frag.append(h("div", { class: "empty", text: "No containers with an email or with Essentials on these sites yet." }));
    }

    for (const c of list) {
      const rows = [];
      const missing = [];
      for (const s of c.sites) {
        const st = status(s, c.id);
        if (st === false) missing.push(s);
        const extra = st === false && s.note ? s.note({ userContextId: c.id }) : "";
        rows.push(h("div", { class: "row" },
          h("span", { text: st === true ? "🟢" : st === false ? "⚪" : "🔘" }),
          h("span", { text: s.label }),
          h("span", { class: "st " + (st === true ? "ok" : st === false ? "no" : ""),
            text: st === true ? "signed in" : st === false ? (extra || "not signed in") : "open to check" }),
          st === true ? h("span") :
            h("button", { text: st === false ? "Sign in" : "Open",
              onclick: () => { openIn(s.url(c.email), c.id, true); panel.hidePopup(); } })));
      }
      const input = h("input", { type: "email", placeholder: "email for this container", value: c.email,
        title: "Typed for you on Google sign-in and passed as a hint to Google/Microsoft in this container" });
      input.addEventListener("change", () => {
        const v = input.value.trim();
        if (v && !validEmail(v)) { input.style.borderColor = "#e5484d"; return; }
        input.style.borderColor = "";
        setEmail(c.name, v);
        queueRender();
      });
      const box = h("div", { class: "box" + (c.id === here ? " here" : "") },
        h("div", { class: "head" }, h("span", { text: c.name }), input),
        ...(rows.length ? rows : [h("div", { class: "empty", text: "No Essentials or pinned tabs on these sites in this container." })]));
      if (missing.length > 1) {
        box.append(h("div", { class: "foot" },
          h("button", { class: "primary", text: `Sign in to all missing (${missing.length})`, onclick: () => signInAll(c, missing) })));
      }
      frag.append(box);
    }

    frag.append(h("div", { class: "foot" },
      anyHere ? h("button", { text: showAll ? "Only this space" : "Check every container", onclick: () => { showAll = !showAll; render(); } }) : null),
      h("div", { class: "note", text: "Checks only whether a login cookie exists, never what's in it. Patient containers are never shown." }));
    root.replaceChildren(frag);
  }

  function open() {
    if (!enabled()) return;
    showAll = false;
    render();
    const a = document.getElementById("zen-sidebar-top-buttons") || gBrowser.selectedBrowser;
    panel.openPopup(a, a === gBrowser.selectedBrowser ? "overlap" : "bottom-start");
  }

  panel.addEventListener("popupshown", () => {
    if (cookieWatch) return;
    cookieWatch = { observe: queueRender };
    Services.obs.addObserver(cookieWatch, "cookie-changed");
  });
  panel.addEventListener("popuphidden", () => {
    if (cookieWatch) Services.obs.removeObserver(cookieWatch, "cookie-changed");
    cookieWatch = null;
  });

  // Ctrl+Alt+I, caught before the page
  window.addEventListener("keydown", e => {
    if (!enabled() || !e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey || e.code !== "KeyI") return;
    e.preventDefault();
    e.stopPropagation();
    panel.state === "open" ? panel.hidePopup() : open();
  }, true);

  window.zcSignInCheck = { open };
})();
