// Test harness: serves Zen Easel's page outside Firefox with shims for the privileged APIs.
const http = require("http"), fs = require("fs"), path = require("path");
const EASEL = process.env.EASEL;
if (!EASEL) { console.error("set EASEL to a Zen Easel folder"); process.exit(1); }
const SHIM = path.join(__dirname, "shim");
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".json": "application/json", ".xhtml": "application/xhtml+xml" };
function rewrite(s) { return s.split("chrome://sine/content/zen-easel/").join("/e/"); }
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  let file, text = true;
  if (u.pathname === "/about-easel") {
    let x = fs.readFileSync(path.join(EASEL, "page/easel.xhtml"), "utf8");
    x = x.replace(/<meta http-equiv="Content-Security-Policy"[\s\S]*?\/>/, "");
    x = x.replace('<script src="chrome://sine', '<script src="/shim/shims.js"/>\n  <script src="chrome://sine');
    res.writeHead(200, { "content-type": "application/xhtml+xml" });
    return res.end(rewrite(x));
  }
  if (u.pathname.startsWith("/e/")) file = path.join(EASEL, decodeURIComponent(u.pathname.slice(3)));
  else if (u.pathname.startsWith("/shim/")) file = path.join(SHIM, u.pathname.slice(6));
  else { res.writeHead(404); return res.end(); }
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end("nf"); }
  const ext = path.extname(file);
  if (ext === ".ttf") text = false;
  res.writeHead(200, { "content-type": types[ext] || "application/octet-stream", "cache-control": "no-store" });
  const buf = fs.readFileSync(file);
  res.end(text ? rewrite(buf.toString("utf8")) : buf);
}).listen(+process.env.PORT || 8765, () => console.log("up"));
