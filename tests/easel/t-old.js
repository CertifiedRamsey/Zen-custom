// A board made by plain Easel must open unchanged with the extras.
const { chromium } = require("playwright");
const assert = require("assert");
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  await p.goto("http://localhost:8767/about-easel"); await p.evaluate(() => window.__resetHarness()); await p.reload();
  await p.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc); await p.waitForTimeout(300);
  await p.keyboard.type("My old board"); await p.keyboard.press("Escape");
  await p.evaluate(() => { const c = document.querySelector("zen-easel").canvas; c.addObjects([window.ZenEaselObjects.createObject("shape", { x: 100, y: 500, w: 200, h: 100, shape: { kind: "rectangle" } })]); });
  await p.evaluate(() => document.querySelector("zen-easel").store.flush());
  const fs = await p.evaluate(() => localStorage.getItem("easel-harness-fs"));
  const before = await p.evaluate(() => JSON.stringify(document.querySelector("zen-easel").canvas.doc.objects.map(o => [o.type, o.x, o.y, o.w, o.text && o.text.fontSize])));
  const p2 = await ctx.newPage();
  await p2.goto("http://localhost:8765/about-easel"); await p2.evaluate(f => { window.__resetHarness(); localStorage.setItem("easel-harness-fs", f); }, fs); await p2.reload();
  await p2.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc); await p2.waitForTimeout(400);
  const after = await p2.evaluate(() => JSON.stringify(document.querySelector("zen-easel").canvas.doc.objects.map(o => [o.type, o.x, o.y, o.w, o.text && o.text.fontSize])));
  const mode = await p2.evaluate(() => [document.querySelector("zen-easel").canvas.doc.canvasMode, document.querySelector("zen-easel").canvas.doc.title, !!window.ZenCustomEasel]);
  assert.strictEqual(after, before); assert.deepStrictEqual(mode, ["verticallyScrolling", "My old board", true]);
  // master switch off = plain Easel
  await p2.evaluate(() => Services.prefs.setBoolPref("zen-custom.easel.extras", false)); await p2.reload();
  await p2.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc); await p2.waitForTimeout(300);
  assert.deepStrictEqual(await p2.evaluate(() => [!!window.ZenCustomEasel, !!document.querySelector("zen-easel").toolbar.querySelector(".zc-grip"), window.__errors]), [false, false, []]);
  console.log("PASS old board opens unchanged; master switch off gives plain Easel");
  await b.close();
})().catch(e => { console.log("FAIL", e.message); process.exit(1); });
