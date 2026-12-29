const { chromium } = require("playwright");
exports.open = async (opts = {}) => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  const p = await ctx.newPage();
  p.on("pageerror", e => console.log("pageerror:", e.message));
  await p.goto("http://localhost:" + (process.env.PORT || 8765) + "/about-easel" + (opts.query || ""));
  if (opts.fresh !== false) { await p.evaluate(() => window.__resetHarness()); await p.reload(); }
  await p.waitForFunction(() => document.querySelector("zen-easel")?.canvas?.doc);
  await p.waitForTimeout(400);
  return { b, p };
};
// screen coordinates (page) of a world point
exports.scr = (p, x, y) => p.evaluate(([x, y]) => {
  const h = document.querySelector("zen-easel"); const c = h.canvas;
  const s = c.toScreen(x, y); const r = h.viewport.getBoundingClientRect();
  return { x: s.x + r.left, y: s.y + r.top };
}, [x, y]);
exports.heading = p => p.evaluate(() => { const c = document.querySelector("zen-easel").canvas; const o = c.titleObject; return o && { id: o.id, x: o.x, y: o.y, w: o.w, h: o.h, fs: o.text.fontSize, content: o.text.content }; });
