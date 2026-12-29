const { chromium } = require("playwright");
const assert = require("assert");
const PORT = process.env.PORT || 8765;
const URL = `http://localhost:${PORT}/about-easel`;
const results = [];
async function test(name, fn) {
  try { await fn(); results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name, e.message.replace(/\s+/g," ").slice(0,300)]); }
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  const pageErrors = [];
  p.on("pageerror", e => pageErrors.push(e.message));
  const boot = async (setup) => {
    await p.goto(URL);
    await p.evaluate(s => { window.__resetHarness(); if (s) for (const [k, v] of Object.entries(s)) { const m = JSON.parse(localStorage.getItem("easel-harness-prefs") || "{}"); m[k] = v; localStorage.setItem("easel-harness-prefs", JSON.stringify(m)); } }, setup || null);
    await p.reload();
    await p.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc);
    await p.waitForTimeout(300);
  };
  const reload = async () => { await p.evaluate(() => document.querySelector("zen-easel").store.flush()); await p.reload(); await p.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc); await p.waitForTimeout(300); };
  const E = (fn, arg) => p.evaluate(fn, arg);
  const heading = () => E(() => { const c = document.querySelector("zen-easel").canvas; const o = c.titleObject; return o && { x: o.x, y: o.y, w: o.w, h: o.h, fs: o.text.fontSize }; });
  const scr = (x, y) => p.evaluate(([x, y]) => { const h = document.querySelector("zen-easel"); const s = h.canvas.toScreen(x, y); const r = h.viewport.getBoundingClientRect(); return { x: s.x + r.left, y: s.y + r.top }; }, [x, y]);
  const selectHeading = async () => { await p.keyboard.press("Escape"); await p.waitForTimeout(100); const h = await heading(); const c = await scr(h.x + h.w / 2, h.y + h.h / 2); await p.mouse.click(c.x, c.y); await p.waitForTimeout(100); return h; };
  const drag = async (from, to, mods = []) => { for (const m of mods) await p.keyboard.down(m); await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move(to.x, to.y, { steps: 8 }); await p.mouse.up(); for (const m of mods) await p.keyboard.up(m); await p.waitForTimeout(150); };
  const pref = (k) => E(k2 => window.__prefs.get(k2), k);

  await boot();
  await test("extras loaded, no wraps skipped", async () => {
    const s = await E(() => window.ZenCustomEasel && window.ZenCustomEasel.skipped);
    assert.deepStrictEqual(s, []);
  });
  await test("new board: heading is H1 (80px), board starts infinite", async () => {
    const h = await heading(); assert.strictEqual(h.fs, 80);
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.canvasMode), "infinite");
  });
  await test("corner drag inwards shrinks heading lettering (bottom-right)", async () => {
    const h = await selectHeading();
    await drag(await scr(h.x + h.w, h.y + h.h), await scr(h.x + h.w * 0.5, h.y + h.h));
    const a = await heading();
    assert(a.fs < 45 && a.fs > 35, "fs " + a.fs); assert.strictEqual(Math.round(a.x), Math.round(h.x)); assert.strictEqual(Math.round(a.y), Math.round(h.y));
  });
  await test("undo puts the size back", async () => {
    await p.keyboard.press("Control+z"); await p.waitForTimeout(100);
    assert.strictEqual((await heading()).fs, 80);
    await p.keyboard.press("Control+y"); await p.waitForTimeout(100);
    assert((await heading()).fs < 45);
  });
  await test("shrunk size survives reopening the board", async () => {
    const before = (await heading()).fs; await reload();
    assert.strictEqual((await heading()).fs, before);
  });
  await test("top-left corner drag outwards grows it, bottom-right stays pinned", async () => {
    const h = await selectHeading();
    await drag(await scr(h.x, h.y), await scr(h.x - h.w, h.y));
    const a = await heading();
    assert(a.fs > h.fs * 1.8, `fs ${h.fs} -> ${a.fs}`);
    assert(Math.abs((a.x + a.w) - (h.x + h.w)) < 1.5 && Math.abs((a.y + a.h) - (h.y + h.h)) < 1.5, "opposite corner moved");
  });
  await test("right edge handle changes wrap width only", async () => {
    const h = await selectHeading();
    await drag(await scr(h.x + h.w, h.y + h.h / 2), await scr(h.x + h.w * 0.6, h.y + h.h / 2));
    const a = await heading(); assert.strictEqual(a.fs, h.fs); assert(a.w < h.w);
  });
  await test("Alt + corner keeps Easel's wrap-only behaviour", async () => {
    const h = await selectHeading();
    await drag(await scr(h.x + h.w, h.y + h.h), await scr(h.x + h.w * 0.8, h.y + h.h), ["Alt"]);
    const a = await heading(); assert.strictEqual(a.fs, h.fs);
  });
  await test("Ctrl+Shift+, and . step the size", async () => {
    await selectHeading();
    const f0 = (await heading()).fs;
    await p.keyboard.press("Control+Shift+Comma"); await p.waitForTimeout(80);
    const f1 = (await heading()).fs; assert(f1 < f0);
    await p.keyboard.press("Control+Shift+Period"); await p.keyboard.press("Control+Shift+Period"); await p.waitForTimeout(80);
    assert((await heading()).fs > f0);
  });
  await test("size menu lists Tiny and Small", async () => {
    const labels = await E(() => window.ZenEaselObjects.TEXT_STYLES.map(s => s.label));
    assert.deepStrictEqual(labels, ["Tiny", "Small", "Body", "H2", "H1", "H0", "Ultra"]);
  });
  await test("corner scaling a group with a text box and a rectangle", async () => {
    await E(() => { const h = document.querySelector("zen-easel"); const c = h.canvas; const O = window.ZenEaselObjects;
      const r = O.createObject("shape", { x: 100, y: 500, w: 200, h: 100, shape: { kind: "rectangle" } }); c.addObjects([r]); c.selectAll(); });
    const box = await E(() => { const c = document.querySelector("zen-easel").canvas; return window.ZenEaselObjects.unionBounds(c._selected()); });
    const fs0 = (await heading()).fs;
    await drag(await scr(box.x + box.w, box.y + box.h), await scr(box.x + box.w * 0.75, box.y + box.h * 0.75));
    const fs1 = (await heading()).fs; assert(fs1 < fs0, `${fs0} -> ${fs1}`);
  });

  // ------------------------------------------------ toolbar
  await test("toolbar has grip, hand, fold and settings", async () => {
    const r = await E(() => { const t = document.querySelector("zen-easel").toolbar; return { grip: !!t.querySelector(".zc-grip"), hand: !!t.querySelector('[data-tool="hand"]'), fold: !!t.querySelector(".zc-fold"), gear: !!t.querySelector(".zc-gear"), dock: t.dataset.zcDock }; });
    assert.deepStrictEqual(r, { grip: true, hand: true, fold: true, gear: true, dock: "bottom-left" });
  });
  const barRect = () => E(() => { const r = document.querySelector("zen-easel").toolbar.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  const gripAt = () => E(() => { const r = document.querySelector("zen-easel").toolbar.querySelector(".zc-grip").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await test("drag the grip to the top centre docks it there", async () => {
    await drag(await gripAt(), { x: 700, y: 90 }); await p.waitForTimeout(300);
    assert.strictEqual(await pref("zen-custom.easel.toolbar-dock"), "top");
    const r = await barRect(); assert(r.y < 120 && Math.abs(r.x + r.w / 2 - 700) < 3, JSON.stringify(r));
  });
  await test("drag to the left edge makes it vertical", async () => {
    await drag(await gripAt(), { x: 30, y: 450 }); await p.waitForTimeout(300);
    assert.strictEqual(await pref("zen-custom.easel.toolbar-dock"), "left");
    const r = await barRect(); assert(r.h > r.w, JSON.stringify(r));
  });
  await test("colour popup opens beside a left toolbar and stays on screen", async () => {
    await E(() => document.querySelector("zen-easel").toolbar.querySelector(".easel-color-button").click());
    await p.waitForTimeout(250);
    const r = await E(() => { const pop = document.querySelector("zen-easel").shadowRoot.querySelector(".easel-popup"); const v = document.querySelector("zen-easel").viewport.getBoundingClientRect(); const a = pop.getBoundingClientRect(); const bar = document.querySelector("zen-easel").toolbar.getBoundingClientRect(); return { inside: a.top >= v.top - 1 && a.bottom <= v.bottom + 1 && a.left >= v.left && a.right <= v.right, beside: a.left >= bar.right }; });
    assert.deepStrictEqual(r, { inside: true, beside: true });
    await p.keyboard.press("Escape");
  });
  await test("position is remembered after reopening", async () => {
    await reload();
    assert.strictEqual(await E(() => document.querySelector("zen-easel").toolbar.dataset.zcDock), "left");
  });
  await test("\\ folds the toolbar and a click opens it again", async () => {
    await E(() => document.querySelector("zen-easel").viewport.focus());
    await p.keyboard.press("Backslash"); await p.waitForTimeout(250);
    const folded = await barRect(); assert(await pref("zen-custom.easel.toolbar-collapsed") === true);
    await p.mouse.click(folded.x + folded.w / 2, folded.y + folded.h - 12); await p.waitForTimeout(250);
    assert(await pref("zen-custom.easel.toolbar-collapsed") === false);
    const open = await barRect(); assert(open.h > folded.h * 2, `${folded.h} vs ${open.h}`);
  });
  await test("settings: hide the triangle tool and move Pen first-after-Select", async () => {
    await E(() => document.querySelector("zen-easel").toolbar.querySelector(".zc-gear").click()); await p.waitForTimeout(200);
    await E(() => { const li = document.querySelector("zen-easel").shadowRoot.querySelector('.zc-items li[data-id="triangle"] input'); li.click(); });
    await p.waitForTimeout(100);
    for (let i = 0; i < 7; i++) { await E(() => { const b = document.querySelector("zen-easel").shadowRoot.querySelector('.zc-items li[data-id="pen"] button[title="Move up"]'); if (b && !b.disabled) b.click(); }); }
    const order = await E(() => [...document.querySelector("zen-easel").toolbar.querySelectorAll(".easel-tool-group [data-tool]")].map(b => b.dataset.tool));
    assert(!order.includes("triangle"), order.join()); assert.strictEqual(order[0], "pointer"); assert.strictEqual(order[1], "pen", order.join());
    assert(await E(() => !!document.querySelector("zen-easel").shadowRoot.querySelector(".zc-settings")), "panel stayed open");
  });
  await test("shortcut T still works for a tool that is hidden? (Y triangle)", async () => {
    await E(() => { const h = document.querySelector("zen-easel"); h.shadowRoot.querySelector(".zc-settings .zc-head button").click(); h.viewport.focus(); });
    await p.keyboard.press("y"); assert.strictEqual(await E(() => document.querySelector("zen-easel").tools.active), "triangle");
    await p.keyboard.press("Escape");
  });
  await test("extra buttons: switch on Undo and it undoes", async () => {
    await E(() => document.querySelector("zen-easel").toolbar.querySelector(".zc-gear").click()); await p.waitForTimeout(150);
    await E(() => document.querySelector("zen-easel").shadowRoot.querySelector('.zc-items li[data-id="undo"] input').click()); await p.waitForTimeout(100);
    await E(() => document.querySelector("zen-easel").shadowRoot.querySelector(".zc-settings .zc-head button").click());
    const n0 = await E(() => document.querySelector("zen-easel").canvas.doc.objects.length);
    await E(() => { const c = document.querySelector("zen-easel").canvas; c.addObjects([window.ZenEaselObjects.createObject("shape", { x: 900, y: 600, w: 80, h: 80, shape: { kind: "ellipse" } })]); });
    await E(() => document.querySelector("zen-easel").toolbar.querySelector('[data-tool="undo"]').click());
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), n0);
  });
  await test("hand tool: H then drag pans the board", async () => {
    await E(() => document.querySelector("zen-easel").viewport.focus());
    await p.keyboard.press("h");
    assert.strictEqual(await E(() => document.querySelector("zen-easel").tools.active), "hand");
    const v0 = await E(() => ({ ...document.querySelector("zen-easel").canvas.view }));
    const n0 = await E(() => document.querySelector("zen-easel").canvas.selection.size);
    await drag({ x: 900, y: 500 }, { x: 700, y: 350 });
    const v1 = await E(() => ({ ...document.querySelector("zen-easel").canvas.view }));
    assert(Math.abs(v1.panX - v0.panX) > 50 && Math.abs(v1.panY - v0.panY) > 50, JSON.stringify([v0, v1]));
    await p.keyboard.press("v");
  });
  await test("reset to defaults puts the toolbar back", async () => {
    await E(() => document.querySelector("zen-easel").toolbar.querySelector(".zc-gear").click()); await p.waitForTimeout(150);
    await E(() => document.querySelector("zen-easel").shadowRoot.querySelector(".zc-foot button").click()); await p.waitForTimeout(250);
    const r = await E(() => { const t = document.querySelector("zen-easel").toolbar; return { dock: t.dataset.zcDock, order: [...t.querySelectorAll(".easel-tool-group [data-tool]")].map(b => b.dataset.tool).join() }; });
    assert.deepStrictEqual(r, { dock: "bottom-left", order: "pointer,hand,image,text,ellipse,rectangle,triangle,line,arrow,pen" });
  });
  await test("right-click menu has Easel settings and restore", async () => {
    await E(() => document.querySelector("zen-easel").shadowRoot.querySelector(".zc-settings .zc-head button")?.click());
    await p.mouse.click(1100, 700, { button: "right" }); await p.waitForTimeout(200);
    const labels = await E(() => [...document.querySelector("zen-easel").shadowRoot.querySelectorAll(".easel-menu .easel-menu-label")].map(s => s.textContent));
    assert(labels.includes("Easel settings…") && labels.includes("Restore an earlier version…"), labels.join("|"));
    await p.keyboard.press("Escape");
  });
  await test("bad toolbar-items pref falls back safely", async () => {
    await E(() => Services.prefs.setStringPref("zen-custom.easel.toolbar-items", "{nope"));
    await E(() => document.querySelector("zen-easel").tools.render());
    const n = await E(() => document.querySelector("zen-easel").toolbar.querySelectorAll(".easel-tool-group [data-tool]").length);
    assert.strictEqual(n, 10);
    await E(() => Services.prefs.clearUserPref("zen-custom.easel.toolbar-items"));
  });

  // ------------------------------------------------ backups
  await test("backup then restore brings the board back", async () => {
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    await E(() => document.querySelector("zen-easel").store.flush());
    const name = await E(id => window.ZenCustomEasel.Backups.take(id), id);
    assert(name, "no backup taken");
    const count = await E(() => document.querySelector("zen-easel").canvas.doc.objects.length);
    await E(() => { const c = document.querySelector("zen-easel").canvas; c.selectAll(); c.removeObjects([...c.selection]); });
    await E(() => document.querySelector("zen-easel").store.flush());
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), 0);
    await E(n => window.ZenCustomEasel.Backups.restore(document.querySelector("zen-easel"), n), name);
    await p.waitForTimeout(200);
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), count);
    const list = await E(id => window.ZenCustomEasel.Backups.list(id), id);
    assert(list.some(n => n.endsWith("-before-restore.json")), list.join());
    await reload();
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), count, "restore not saved");
  });
  await test("backups keep only the newest N", async () => {
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    await E(() => Services.prefs.setIntPref("zen-custom.easel.backups", 3));
    for (let i = 0; i < 5; i++) { await E(id => window.ZenCustomEasel.Backups.take(id), id); await p.waitForTimeout(1050); }
    assert.strictEqual((await E(id => window.ZenCustomEasel.Backups.list(id), id)).length, 3);
  });
  await test("automatic backup happens after an edit", async () => {
    await boot({ "zen-custom.easel.backup-minutes": 1 });
    await p.keyboard.press("Escape");
    await E(() => { const c = document.querySelector("zen-easel").canvas; c.addObjects([window.ZenEaselObjects.createObject("shape", { x: 50, y: 600, w: 80, h: 80, shape: { kind: "rectangle" } })]); });
    await p.waitForTimeout(2600);
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    assert.strictEqual((await E(id => window.ZenCustomEasel.Backups.list(id), id)).length, 1);
  });

  // ------------------------------------------------ new-board settings
  await test("heading 'none' gives a board with no heading, even after reopening", async () => {
    await boot({ "zen-custom.easel.heading": "none" });
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), 0);
    await E(() => { const c = document.querySelector("zen-easel").canvas; c.addObjects([window.ZenEaselObjects.createObject("shape", { x: 50, y: 600, w: 80, h: 80, shape: { kind: "rectangle" } })]); });
    await reload();
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.filter(o => o.type === "text").length), 0);
  });
  await test("heading 'h0' keeps Easel's original size; start-infinite off keeps Arc mode", async () => {
    await boot({ "zen-custom.easel.heading": "h0", "zen-custom.easel.start-infinite": false });
    assert.strictEqual((await heading()).fs, 120);
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.canvasMode), "verticallyScrolling");
  });
  await test("an untouched new board is still thrown away on close", async () => {
    await boot();
    assert.strictEqual(await E(() => document.querySelector("zen-easel").store.isPristine()), true);
  });

  await test("restoring the oldest copy when the list is full works", async () => {
    await boot();
    await p.keyboard.press("Escape");
    await E(() => Services.prefs.setIntPref("zen-custom.easel.backups", 2));
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    const add = n => E(n => { const c = document.querySelector("zen-easel").canvas; for (let i = 0; i < n; i++) c.addObjects([window.ZenEaselObjects.createObject("shape", { x: 50 + i * 90, y: 600, w: 80, h: 80, shape: { kind: "rectangle" } })]); return document.querySelector("zen-easel").store.flush(); }, n);
    await add(1); await E(id => window.ZenCustomEasel.Backups.take(id), id); await p.waitForTimeout(1050);
    await add(1); await E(id => window.ZenCustomEasel.Backups.take(id), id); await p.waitForTimeout(1050);
    const list = await E(id => window.ZenCustomEasel.Backups.list(id), id);
    const oldest = list[list.length - 1];
    const want = await E(([id, n]) => IOUtils.readJSON(`/profile/zen-easels/zen-custom-backups/${id}/${n}`).then(d => d.objects.length), [id, oldest]);
    await add(3);
    await E(n => window.ZenCustomEasel.Backups.restore(document.querySelector("zen-easel"), n), oldest);
    assert.strictEqual(await E(() => document.querySelector("zen-easel").canvas.doc.objects.length), want);
    const after = await E(id => window.ZenCustomEasel.Backups.list(id), id);
    assert(after.includes(oldest) && after.some(n => n.includes("before-restore")), after.join());
  });
  await test("pictures a copy uses come back on restore", async () => {
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    await E(id => { const c = document.querySelector("zen-easel").canvas; const O = window.ZenEaselObjects;
      window.__fs.set(`/profile/zen-easels/assets/${id}/pic-1.png`, "b:" + "x".repeat(10));
      const o = O.createObject("shape", { x: 10, y: 10, w: 10, h: 10, shape: { kind: "rectangle" } }); o.image = { asset: "pic-1.png" };
      c.doc.objects.push(o); c._invalidateIndex?.(); return document.querySelector("zen-easel").store.flush(); }, id);
    const raw = await E(id => window.__fs.get(`/profile/zen-easels/easels/${id}.json`), id);
    // simulate the saved board naming the picture, as Easel's own image objects do
    await E(([id, r]) => { const d = JSON.parse(r); d.objects.push({ ...d.objects[0], id: "11111111-1111-1111-1111-111111111111", image: { asset: "pic-1.png" } }); window.__fs.set(`/profile/zen-easels/easels/${id}.json`, JSON.stringify(d)); }, [id, raw]);
    await p.waitForTimeout(1050);
    const name = await E(id => window.ZenCustomEasel.Backups.take(id, { force: true }), id);
    assert(await E(id => window.__fs.has(`/profile/zen-easels/zen-custom-backups/${id}/assets/pic-1.png`), id), "not pooled");
    await E(id => window.__fs.delete(`/profile/zen-easels/assets/${id}/pic-1.png`), id);
    await E(n => window.ZenCustomEasel.Backups.restore(document.querySelector("zen-easel"), n), name);
    assert(await E(id => window.__fs.has(`/profile/zen-easels/assets/${id}/pic-1.png`), id), "picture not put back");
  });
  await test("a failed restore leaves the board able to save", async () => {
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    const list = await E(id => window.ZenCustomEasel.Backups.list(id), id);
    const r = await E(async n => { const w = IOUtils.write; let k = 0; IOUtils.write = async (p, ...a) => { if (/easels\/[^/]+\.json$/.test(p)) throw new Error("locked"); return w(p, ...a); };
      let err = null; try { await window.ZenCustomEasel.Backups.restore(document.querySelector("zen-easel"), n); } catch (e) { err = e.message; } IOUtils.write = w; return [err, document.querySelector("zen-easel").store._frozen]; }, list[0]);
    assert.deepStrictEqual(r, ["locked", false]);
  });
  await test("restore still keeps a safety copy when backups are off", async () => {
    await E(() => Services.prefs.setIntPref("zen-custom.easel.backups", 0));
    const id = await E(() => document.querySelector("zen-easel").store.current.id);
    const before = (await E(id => window.ZenCustomEasel.Backups.list(id), id)).length;
    const list = await E(id => window.ZenCustomEasel.Backups.list(id), id);
    await p.waitForTimeout(1050);
    await E(n => window.ZenCustomEasel.Backups.restore(document.querySelector("zen-easel"), n), list[0]);
    assert((await E(id => window.ZenCustomEasel.Backups.list(id), id)).some(n => n.includes("before-restore")));
    await E(() => Services.prefs.clearUserPref("zen-custom.easel.backups"));
  });
  await test("Ctrl+Shift+. works while typing in a text box", async () => {
    await E(() => { const c = document.querySelector("zen-easel").canvas; c.startEditing(c.titleObject.id); });
    await p.waitForTimeout(150);
    const f0 = (await heading()).fs;
    await p.keyboard.press("Control+Shift+Period"); await p.waitForTimeout(100);
    const f1 = (await heading()).fs;
    await p.keyboard.press("Escape");
    assert(f1 > f0, `${f0} -> ${f1}`);
  });
  await test("no page errors", async () => { assert.deepStrictEqual(pageErrors, []); });
  await test("no console errors", async () => { const e = await E(() => window.__errors.filter(x => !/thumbnail/i.test(x))); assert.deepStrictEqual(e, []); });

  for (const r of results) console.log(r.join("  "));
  console.log(`${results.filter(r => r[0] === "PASS").length}/${results.length} passed`);
  await b.close();
})();
