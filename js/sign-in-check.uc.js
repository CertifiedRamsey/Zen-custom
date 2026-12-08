// ==UserScript==
// @name           zen-custom: Sign-in check
// @description    See which of your sites are signed in for each container (one container per email) and sign in to the missing ones with the email already typed.
// @include        main
// ==/UserScript==
//
// The idea: one container per email address. Sign in to each email once per
// computer, and every space that uses that container is signed in too.
//
// Ctrl+, > "Sign-in check" (or Ctrl+Alt+I) opens a window in the same style
// as Ctrl+, listing each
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
  const isPatientName = name => /^patient/i.test(name || "");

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
      note: (attrs) => hasCookie("microsoftonline.com", attrs, "ESTSAUTHPERSISTENT") ? "Wits remembered: one click" : "",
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
      if (email) ids.add("google"); // every account here signs in through Google
      if (!email && !ids.size) continue;
      out.push({ ...c, email, sites: SITES.filter(s => ids.has(s.id)) });
    }
    return out;
  }

  // Google's sign-in opens in front; the others wait unloaded and load when
  // clicked, by which time "Continue with Google" works.
  function openIn(url, userContextId, select) {
    const tab = gBrowser.addTrustedTab(url, { userContextId, inBackground: !select, createLazyBrowser: !select });
    if (select) gBrowser.selectedTab = tab;
    return tab;
  }

  // ---------- email hints on Google / Microsoft sign-in ----------
  // Every window adds the observer (and removes it when it closes), but only
  // the most recent browser window acts, so each load is checked once.
  // Only entry points get a hint (not Google's own in-between pages), and the
  // same address is never hinted twice within 10 s, so no redirect loop.
  {
    const DOC = Ci.nsIContentPolicy.TYPE_DOCUMENT;
    const googlePath = /^\/(o\/oauth2\/|ServiceLogin)/;
    const msPath = /\/(oauth2\/(v2\.0\/)?authorize|saml2)\b/;
    const recent = new Map(); // address -> time hinted
    const observer = {
      observe(subject) {
        try {
          if (!Services.prefs.getBoolPref(PREF, true) || !Services.prefs.getBoolPref(HINTS_PREF, true)) return;
          const ch = subject.QueryInterface(Ci.nsIHttpChannel);
          const uri = ch.URI;
          const host = uri.asciiHost;
          const google = host === "accounts.google.com";
          if (!google && host !== "login.microsoftonline.com") return;
          if (Services.wm.getMostRecentBrowserWindow?.() !== window) return;
          if (ch.requestMethod !== "GET" || ch.loadInfo?.externalContentPolicyType !== DOC) return;
          if (!(google ? googlePath : msPath).test(uri.filePath)) return;
          const q = uri.query || "";
          if (/(^|&)(login_hint|Email|authuser|identifier|username)=/i.test(q)) return;
          const id = ch.loadInfo.originAttributes?.userContextId || 0;
          if (!id) return;
          const name = containerName(id);
          if (!name || isPatientName(name)) return;
          const email = emailForName(name);
          if (!email) return;
          // Microsoft: never a Gmail address
          if (!google && /@gmail\.com$/i.test(email)) return;
          const now = Date.now();
          for (const [k, t] of recent) if (now - t > 10000) recent.delete(k);
          const spec = uri.specIgnoringRef;
          if (recent.has(spec)) return;
          recent.set(spec, now);
          const sep = q ? "&" : spec.endsWith("?") ? "" : "?";
          ch.redirectTo(Services.io.newURI(`${spec}${sep}login_hint=${encodeURIComponent(email)}${uri.hasRef ? "#" + uri.ref : ""}`));
        } catch (e) {
          // never break a page load over a hint
        }
      },
    };
    Services.obs.addObserver(observer, "http-on-modify-request");
    window.addEventListener("unload", () => Services.obs.removeObserver(observer, "http-on-modify-request"), { once: true });
  }

  // ---------- UI: same look as the Ctrl+, guide ----------
  const css = `
    #zc-signin { position: fixed; inset: 0; z-index: 2147483645; display: flex; align-items: flex-start;
      justify-content: center; padding-top: 10vh; background: rgba(0,0,0,.32); font: menu; font-size: 13.5px;
      animation: zcSiFade .12s ease-out; }
    #zc-signin .box { width: min(600px, calc(100vw - 40px)); max-height: 78vh; display: flex; flex-direction: column;
      border-radius: 14px; overflow: hidden; color: light-dark(#1d1d1f, #ececef);
      background: var(--arrowpanel-background, light-dark(#fff, #222226)); border: 1px solid light-dark(rgba(0,0,0,.08), rgba(255,255,255,.08));
      box-shadow: 0 24px 64px rgba(0,0,0,.28), 0 2px 8px rgba(0,0,0,.12); animation: zcSiPop .14s ease-out; }
    #zc-signin .top { display: flex; align-items: center; gap: 10px; padding: 14px 16px;
      border-bottom: 1px solid light-dark(rgba(0,0,0,.07), rgba(255,255,255,.07)); }
    #zc-signin .top svg { flex: none; opacity: .55; }
    #zc-signin .title { flex: 1; min-width: 0; }
    #zc-signin .title b { display: block; font-size: 15px; font-weight: 600; }
    #zc-signin .title span { font-size: 12px; color: light-dark(#8a8a90, #8c8c94); }
    #zc-signin .seg { flex: none; display: flex; padding: 2px; border-radius: 8px; background: light-dark(rgba(0,0,0,.05), rgba(255,255,255,.06)); }
    #zc-signin .seg button { border: 0; background: none; color: inherit; font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 6px; cursor: pointer; opacity: .7; }
    #zc-signin .seg button.on { opacity: 1; font-weight: 600; background: light-dark(#fff, #34343b); box-shadow: 0 1px 2px rgba(0,0,0,.12); }
    #zc-signin .list { overflow-y: auto; padding: 4px 8px 10px; overscroll-behavior: contain; }
    #zc-signin .ct { margin-top: 8px; }
    #zc-signin .ct-head { display: flex; align-items: center; gap: 8px; margin: 10px 8px 4px; }
    #zc-signin .ct-head h3 { margin: 0; font-size: 11.5px; font-weight: 600; letter-spacing: .02em; text-transform: uppercase;
      color: light-dark(#6b6b72, #a0a0a8); white-space: nowrap; }
    #zc-signin .dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--c, #8f8f9d); }
    #zc-signin .here-tag { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 9px;
      color: var(--zen-primary-color, #5b6cff); background: color-mix(in srgb, var(--zen-primary-color, #5b6cff) 14%, transparent); }
    #zc-signin .email { flex: 1; min-width: 0; text-align: right; border: 1px solid transparent; outline: 0; background: none; color: light-dark(#6b6b72, #a0a0a8);
      font: inherit; font-size: 12px; padding: 3px 6px; border-radius: 6px; appearance: none; }
    #zc-signin .email:hover { border-color: light-dark(rgba(0,0,0,.1), rgba(255,255,255,.1)); }
    #zc-signin .email:focus { text-align: left; color: inherit; border-color: var(--zen-primary-color, #5b6cff); background: light-dark(#fff, #2a2a30); }
    #zc-signin .email.bad { border-color: #e5484d; }
    #zc-signin .email::placeholder { color: var(--zen-primary-color, #5b6cff); opacity: .9; }
    #zc-signin .row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 7px; min-height: 30px; box-sizing: border-box; }
    #zc-signin .row:hover { background: light-dark(rgba(0,0,0,.04), rgba(255,255,255,.05)); }
    #zc-signin .row img { flex: none; width: 16px; height: 16px; border-radius: 3px; }
    #zc-signin .row .t { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #zc-signin .st { flex: none; display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: light-dark(#8a8a90, #8c8c94); }
    #zc-signin .st::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; opacity: .55; }
    #zc-signin .st.ok { color: light-dark(#1a7f4b, #4cc38a); }
    #zc-signin .st.ok::before, #zc-signin .st.no::before { opacity: 1; }
    #zc-signin .st.no { color: light-dark(#b42318, #ff8a80); }
    #zc-signin .st.soft { color: light-dark(#9a5b00, #f2b84b); }
    #zc-signin button.act { flex: none; width: 64px; font: inherit; font-size: 12px; font-weight: 600; padding: 4px 0; border-radius: 6px; cursor: pointer;
      color: inherit; background: none; border: 1px solid light-dark(rgba(0,0,0,.14), rgba(255,255,255,.14)); }
    #zc-signin button.act:hover { background: light-dark(rgba(0,0,0,.05), rgba(255,255,255,.07)); }
    #zc-signin button.primary { color: #fff; background: var(--zen-primary-color, #5b6cff); border-color: transparent; }
    #zc-signin button.primary:hover { background: color-mix(in srgb, var(--zen-primary-color, #5b6cff) 85%, #000); }
    #zc-signin .spacer { flex: none; width: 64px; }
    #zc-signin .all { display: flex; justify-content: flex-end; padding: 4px 8px 2px; }
    #zc-signin .all button { width: auto; padding: 5px 12px; }
    #zc-signin .empty { padding: 10px 8px; font-size: 12.5px; color: light-dark(#8a8a90, #8c8c94); }
    #zc-signin .foot { display: flex; justify-content: space-between; gap: 12px; padding: 8px 16px; font-size: 12px; color: light-dark(#8a8a90, #8c8c94);
      border-top: 1px solid light-dark(rgba(0,0,0,.07), rgba(255,255,255,.07)); }
    #zc-signin .foot .esc { flex: none; white-space: nowrap; }
    #zc-signin kbd { font: 600 11px/1 system-ui, sans-serif; padding: 2px 5px; border-radius: 4px; background: light-dark(#fff, #2f2f35);
      border: 1px solid light-dark(rgba(0,0,0,.1), rgba(255,255,255,.1)); border-bottom-width: 2px; }
    /* light or dark exactly like the Ctrl+, guide and Zen's own pop-ups */
    #zc-signin { color-scheme: light; }
    @media -moz-pref("zen.view.window.scheme", 0) { #zc-signin { color-scheme: dark; } }
    @media -moz-pref("zen.view.window.scheme", 2) and (-moz-system-dark-theme) { #zc-signin { color-scheme: dark; } }
    :root[zen-should-be-dark-mode="true"] #zc-signin { color-scheme: dark; }
    :root[zen-should-be-dark-mode="false"] #zc-signin { color-scheme: light; }
    :root[privatebrowsingmode="temporary"] #zc-signin { color-scheme: dark; }
    @keyframes zcSiFade { from { opacity: 0; } }
    @keyframes zcSiPop { from { opacity: 0; transform: translateY(-6px) scale(.985); } }
    @media (prefers-reduced-motion: reduce) { #zc-signin, #zc-signin .box { animation: none; } }
  `;

  // Firefox's container colours
  const COLORS = { blue: "#37adff", turquoise: "#00c79a", green: "#51cd00", yellow: "#ffcb00", orange: "#ff9f00",
    red: "#ff613d", pink: "#ff4bda", purple: "#af51f5", violet: "#8b5cf6", cyan: "#22d3ee", toolbar: "#8f8f9d", gray: "#8f8f9d", grey: "#8f8f9d" };
  const FAVICON = { google: "https://mail.google.com/", ulwazi: "https://ulwazi.wits.ac.za/", claude: "https://claude.ai/",
    chatgpt: "https://chatgpt.com/", notion: "https://www.notion.so/", canva: "https://www.canva.com/",
    github: "https://github.com/", raycast: "https://www.raycast.com/" };

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElementNS(HTML, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "onclick") el.addEventListener("click", v);
      else if (k === "text") el.textContent = v;
      else if (k === "style") el.style.cssText = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids) if (kid) el.append(kid);
    return el;
  }

  let overlay = null;
  let list = null;
  let showAll = false;
  let cookieWatch = null;
  let renderQueued = false;
  let returnFocus = null;

  const activeContainer = () => {
    try { return gZenWorkspaces.getActiveWorkspaceFromCache?.()?.containerTabId || 0; } catch { return 0; }
  };
  const activeSpaceName = () => {
    try { return gZenWorkspaces.getActiveWorkspaceFromCache?.()?.name || ""; } catch { return ""; }
  };
  const identity = id => {
    try { return containerService()?.getPublicIdentityFromId(id) || null; } catch { return null; }
  };

  // re-draw when a login cookie changes, but never while you're typing an email
  const queueRender = () => {
    if (renderQueued || !overlay) return;
    renderQueued = true;
    setTimeout(() => {
      renderQueued = false;
      if (!overlay) return;
      if (overlay.contains(document.activeElement) && document.activeElement.localName === "input") return;
      render();
    }, 400);
  };

  function signInAll(c, missing) {
    const order = [...missing].sort((a, b) => (a.id === "google" ? -1 : b.id === "google" ? 1 : 0));
    order.forEach((s, i) => openIn(s.url(c.email), c.id, i === 0));
    close(false);
  }

  function siteRow(c, s) {
    const st = status(s, c.id);
    const soft = st === false && s.note ? s.note({ userContextId: c.id }) : "";
    const label = st === true ? "Signed in" : st === false ? (soft || "Not signed in") : "Open to check";
    const cls = st === true ? "ok" : st === false ? (soft ? "soft" : "no") : "";
    const img = h("img", { src: `page-icon:${FAVICON[s.id]}`, alt: "" });
    img.addEventListener("error", () => (img.style.visibility = "hidden"), { once: true });
    return {
      missing: st === false,
      el: h("div", { class: "row" },
        img,
        h("span", { class: "t", text: s.label }),
        h("span", { class: `st ${cls}`, text: label }),
        st === true ? h("span", { class: "spacer" }) :
          h("button", { class: st === false && !soft ? "act primary" : "act", text: st === false ? "Sign in" : "Open",
            onclick: () => { openIn(s.url(c.email), c.id, true); close(false); } })),
    };
  }

  function containerBlock(c, here) {
    const ident = identity(c.id);
    const color = COLORS[ident?.color] || "#8f8f9d";
    const emoji = window.zcContainerEmoji?.get?.(c.id);
    const input = h("input", { class: "email", type: "email", spellcheck: "false", value: c.email,
      placeholder: "+ Add email", title: "This container's email: typed for you on Google sign-in" });
    const save = () => {
      const v = input.value.trim();
      if (v && !validEmail(v)) { input.classList.add("bad"); return; }
      input.classList.remove("bad");
      if (v !== c.email) { setEmail(c.name, v); render(); }
    };
    input.addEventListener("change", save);
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { e.preventDefault(); input.blur(); }
    });
    const head = h("div", { class: "ct-head" },
      emoji && typeof emoji === "string" && !emoji.includes("/") ? h("span", { text: emoji }) : h("span", { class: "dot", style: `--c:${color}` }),
      h("h3", { text: c.name }),
      c.id === here ? h("span", { class: "here-tag", text: "This space" }) : null,
      input);
    const block = h("div", { class: "ct" }, head);
    const rows = c.sites.map(s => siteRow(c, s));
    if (!rows.length) block.append(h("div", { class: "empty", text: "No Essentials or pinned tabs from these sites in this container yet." }));
    for (const r of rows) block.append(r.el);
    const missing = c.sites.filter((s, i) => rows[i].missing);
    if (missing.length > 1) {
      block.append(h("div", { class: "all" },
        h("button", { class: "act primary", text: missing.length === 2 ? "Sign in to both" : `Sign in to all ${missing.length}`,
          title: "Google opens first; the others wait behind it and load when you click them",
          onclick: () => signInAll(c, missing) })));
    }
    return block;
  }

  function render() {
    if (!overlay) return;
    const here = activeContainer();
    let all = collect();
    const anyHere = all.some(c => c.id === here);
    let shown = showAll || !anyHere ? all : all.filter(c => c.id === here);
    shown.sort((a, b) => (a.id === here ? -1 : b.id === here ? 1 : 0));
    overlay.querySelector(".seg")?.toggleAttribute("hidden", !anyHere);
    overlay.querySelectorAll(".seg button").forEach((b, i) => b.classList.toggle("on", (i === 1) === (showAll || !anyHere)));
    const frag = document.createDocumentFragment();
    if (!shown.length) {
      frag.append(h("div", { class: "empty", text: "Add an email to a container, or pin Gmail, Claude, Notion… in one, and it shows up here." }));
    }
    for (const c of shown) frag.append(containerBlock(c, here));
    list.replaceChildren(frag);
  }

  function build() {
    if (!document.getElementById("zc-signin-style")) {
      const style = h("style", { id: "zc-signin-style", text: css });
      (document.body || document.documentElement).append(style);
    }
    overlay = h("div", { id: "zc-signin" });
    const key = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.3-9.3M16 7l3 3M14 9l2 2"/></svg>';
    const icon = h("span");
    icon.innerHTML = key;
    const space = activeSpaceName();
    const box = h("div", { class: "box", role: "dialog", "aria-label": "Sign-in check" },
      h("div", { class: "top" },
        icon,
        h("div", { class: "title" },
          h("b", { text: "Sign-in check" }),
          h("span", { text: space ? `${space} space · each email signs in once per computer` : "Each email signs in once per computer" })),
        h("div", { class: "seg" },
          h("button", { text: "This space", onclick: () => { showAll = false; render(); } }),
          h("button", { text: "All containers", onclick: () => { showAll = true; render(); } }))),
      (list = h("div", { class: "list" })),
      h("div", { class: "foot" },
        h("span", { text: "Only checks that a login exists, never what's in it. Patient containers are never shown." }),
        h("span", { class: "esc" }, h("kbd", { text: "Esc" }), " to close")));
    overlay.append(box);
    overlay.addEventListener("mousedown", e => { if (e.target === overlay) close(); });
    document.documentElement.append(overlay);
  }

  function open() {
    if (!enabled() || overlay) return;
    returnFocus = document.activeElement;
    showAll = false;
    build();
    render();
    overlay.querySelector(".box button.primary, .box button")?.focus?.();
    cookieWatch = { observe: queueRender };
    Services.obs.addObserver(cookieWatch, "cookie-changed");
  }

  function close(restoreFocus = true) {
    if (cookieWatch) Services.obs.removeObserver(cookieWatch, "cookie-changed");
    cookieWatch = null;
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    list = null;
    if (restoreFocus) {
      if (returnFocus?.isConnected) returnFocus.focus();
      else gBrowser.selectedBrowser?.focus();
    }
    returnFocus = null;
  }

  window.addEventListener("unload", () => close(false), { once: true });

  // Ctrl+Alt+I toggles it; Esc closes it. Capture phase, so it works with focus
  // anywhere in Zen's own UI (a page that uses the same keys may still see them).
  window.addEventListener("keydown", e => {
    if (overlay && e.key === "Escape" && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
      return;
    }
    if (!enabled() || !e.ctrlKey || !e.altKey || e.shiftKey || e.metaKey || e.code !== "KeyI" || e.getModifierState("AltGraph")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    overlay ? close() : open();
  }, true);

  window.zcSignInCheck = { open };
})();
