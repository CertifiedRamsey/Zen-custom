// Minimal stand-ins for the Firefox chrome APIs Zen Easel's page uses. Test only.
(function () {
  "use strict";
  const LS = "easel-harness-fs";
  const files = new Map(Object.entries(JSON.parse(localStorage.getItem(LS) || "{}")));
  const persist = () => localStorage.setItem(LS, JSON.stringify(Object.fromEntries(files)));
  const dirs = new Set(["/profile"]);
  window.__fs = files;
  window.__errors = [];
  window.addEventListener("error", e => window.__errors.push(String(e.message)));
  const origErr = console.error.bind(console);
  console.error = (...a) => { window.__errors.push(a.map(String).join(" ")); origErr(...a); };

  function syncText(url) {
    const x = new XMLHttpRequest();
    x.open("GET", url, false); x.send();
    if (x.status !== 200) throw new Error("load failed " + url + " " + x.status);
    return x.responseText;
  }
  const norm = url => url.replace("chrome://sine/content/zen-easel/", "/e/");

  // ESM -> sync: import {a, b} from "x"  =>  const {a, b} = __imp("x")
  const modules = new Map();
  function importESModule(url) {
    url = norm(url);
    if (url.includes("Timer.sys.mjs")) return { setTimeout: (...a) => window.setTimeout(...a), clearTimeout: id => window.clearTimeout(id) };
    if (modules.has(url)) return modules.get(url);
    let src = syncText(url);
    const exportsObj = {};
    const names = [];
    src = src.replace(/import\s*\{([^}]*)\}\s*from\s*"([^"]+)";?/g, (m, list, from) =>
      `const {${list.replace(/\s+as\s+/g, ": ")}} = __imp(${JSON.stringify(from)});`);
    src = src.replace(/export\s+(const|let|function|class|async function)\s+([A-Za-z_$][\w$]*)/g, (m, kind, name) => { names.push(name); return `${kind} ${name}`; });
    src += `\n;return {${names.join(",")}};`;
    const fn = new Function("__imp", src);
    const out = fn(importESModule);
    Object.assign(exportsObj, out);
    modules.set(url, exportsObj);
    return exportsObj;
  }
  window.ChromeUtils = { importESModule, defineESModuleGetters() {} };

  // prefs
  const prefs = new Map(Object.entries(JSON.parse(localStorage.getItem("easel-harness-prefs") || "{}")));
  const observers = [];
  const savePrefs = () => localStorage.setItem("easel-harness-prefs", JSON.stringify(Object.fromEntries(prefs)));
  const get = (n, f) => prefs.has(n) ? prefs.get(n) : (f !== undefined ? f : (() => { throw new Error("no pref " + n); })());
  const set = (n, v) => { prefs.set(n, v); savePrefs(); for (const o of observers) if (n.startsWith(o.b)) try { (o.f.observe || o.f).call(o.f, null, "nsPref:changed", n); } catch (e) { console.error(e); } };
  const prefSvc = {
    getBoolPref: get, getIntPref: get, getStringPref: get, getCharPref: get,
    setBoolPref: set, setIntPref: set, setStringPref: set, setCharPref: set,
    prefHasUserValue: n => prefs.has(n), clearUserPref: n => { prefs.delete(n); savePrefs(); },
    getPrefType: n => !prefs.has(n) ? 0 : typeof prefs.get(n) === "boolean" ? 128 : typeof prefs.get(n) === "number" ? 64 : 32,
    PREF_INVALID: 0, PREF_STRING: 32, PREF_INT: 64, PREF_BOOL: 128,
    addObserver(b, f) { observers.push({ b, f }); }, removeObserver(b, f) { const i = observers.findIndex(o => o.b === b && o.f === f); if (i >= 0) observers.splice(i, 1); },
    getBranch(b) { return { getChildList: () => [...prefs.keys()].filter(k => k.startsWith(b)).map(k => k.slice(b.length)) }; }
  };
  window.__prefs = prefs;

  window.Services = {
    prefs: prefSvc,
    scriptloader: { loadSubScript(url) { (0, eval)(syncText(norm(url)) + "\n//# sourceURL=" + norm(url)); } },
    uuid: { generateUUID: () => ({ toString: () => "{" + crypto.randomUUID() + "}" }) },
    prompt: {
      BUTTON_POS_0: 1, BUTTON_POS_1: 256, BUTTON_POS_2: 65536, BUTTON_TITLE_IS_STRING: 127, BUTTON_TITLE_CANCEL: 2, BUTTON_TITLE_OK: 1, BUTTON_POS_0_DEFAULT: 0, BUTTON_POS_1_DEFAULT: 16777216, BUTTON_DELAY_ENABLE: 0,
      prompt(w, t, m, input) { if (window.__promptAnswer == null) return false; input.value = window.__promptAnswer; return true; },
      confirm() { return window.__confirmAnswer !== false; },
      confirmEx() { return window.__confirmExAnswer ?? 0; }
    },
    appinfo: { OS: "WINNT" },
    dirsvc: { get: () => ({ path: "/tmp" }) },
    clipboard: { hasDataMatchingFlavors: () => false, getData() {}, kGlobalClipboard: 1 },
    obs: { addObserver() {}, removeObserver() {}, notifyObservers() {} }
  };
  window.Components = { classes: new Proxy({}, { get: () => ({ getService: () => ({ copyString() {} }), createInstance: () => ({ init() {}, addDataFlavor() {}, setTransferData() {} }) }) }), interfaces: new Proxy({}, { get: (t, k) => ({ name: k }) }) };

  // files
  const enc = new TextEncoder(), dec = new TextDecoder();
  const parentOf = p => p.replace(/\/[^/]*$/, "") || "/";
  const notFound = p => { const e = new DOMException("not found: " + p, "NotFoundError"); return e; };
  window.PathUtils = {
    profileDir: "/profile",
    join: (...p) => p.join("/").replace(/\/+/g, "/"),
    filename: p => p.split("/").pop(),
    parent: parentOf,
    normalize: p => p
  };
  const b64 = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return "b64:" + btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s.slice(4)), c => c.charCodeAt(0));
  const putText = (p, t) => { files.set(p, t); persist(); };
  window.IOUtils = {
    profileBeforeChange: { addBlocker() {}, removeBlocker() {} },
    async exists(p) { return files.has(p) || dirs.has(p) || [...files.keys()].some(k => k.startsWith(p + "/")); },
    async makeDirectory(p) { dirs.add(p); },
    async readJSON(p) { return JSON.parse(await IOUtils.readUTF8(p)); },
    async readUTF8(p) { if (!files.has(p)) throw notFound(p); const v = files.get(p); return v.startsWith("b64:") ? dec.decode(unb64(v)) : v; },
    async read(p) { if (!files.has(p)) throw notFound(p); const v = files.get(p); return v.startsWith("b64:") ? unb64(v) : enc.encode(v); },
    async writeJSON(p, v, o) { putText(p, JSON.stringify(v)); return 1; },
    async writeUTF8(p, v) { putText(p, v); return v.length; },
    async write(p, u8) { putText(p, b64(u8 instanceof Uint8Array ? u8 : new Uint8Array(u8))); return u8.length; },
    async remove(p, o) { for (const k of [...files.keys()]) if (k === p || k.startsWith(p + "/")) files.delete(k); dirs.delete(p); persist(); },
    async copy(a, b) { if (!files.has(a)) throw notFound(a); putText(b, files.get(a)); },
    async move(a, b) { if (files.has(a)) { putText(b, files.get(a)); files.delete(a); persist(); } },
    async stat(p) { if (!files.has(p) && !dirs.has(p)) throw notFound(p); return { size: (files.get(p) || "").length, lastModified: Date.now() - 1e9, type: files.has(p) ? "regular" : "directory" }; },
    async setModificationTime() {},
    async getChildren(p) { const out = new Set(); for (const k of [...files.keys(), ...dirs]) if (k.startsWith(p + "/")) out.add(p + "/" + k.slice(p.length + 1).split("/")[0]); return [...out]; }
  };
  window.__resetHarness = () => { localStorage.removeItem(LS); localStorage.removeItem("easel-harness-prefs"); };
})();
