// 読み取りの部品(約30MB)を1回だけ取り、2回目からはスマホの中の物を使う。画面は新しい物を先に取り、電波が無い時だけ保存した物を出す
const PARTS = "taikyo-parts-3", PAGE = "taikyo-page-2", MINE = [PARTS, PAGE];
const SHELL = ["./", "src/calc.js", "src/flow.js", "src/photo.js", "src/ocr.js", "src/shoot.js", "src/zukan.js", "src/app.js", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "manifest.webmanifest", "licenses.txt", "licenses-onnxruntime.txt"];
const OCR = ["det.onnx", "rec.onnx", "dict.txt", "ort.wasm.min.js", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"].map(f => "ocr/" + f);
// 命令として動く部品は、控えの中身が配った物と同じかを毎回確かめる(違えば捨てて取り直す)。部品を入れ替えたら、ここと PARTS の番号を直す(build.js が見る)
const SUM = { "ocr/ort.wasm.min.js": "b8a78c408c40da65fdc8ba0846f7b2948e92a4c6d6b23cc8e4165e428ad95443", "ocr/ort-wasm-simd-threaded.mjs": "156bbd52ff1e5acafb387cdc75b391c2150cf5c98a522e56a2ecaa6c5de36296" };
const same = async (f, res) => !SUM[f] || [...new Uint8Array(await crypto.subtle.digest("SHA-256", await res.clone().arrayBuffer()))].map(b => b.toString(16).padStart(2, "0")).join("") === SUM[f];
const part = async (f, r) => {
  const c = await caches.open(PARTS), h = await c.match(f);
  if (h) { if (await same(f, h)) return h; await c.delete(f); }
  const x = await fetch(r, SUM[f] ? { cache: "no-cache" } : {});
  return x.status === 200 && await same(f, x) ? keep(PARTS, f, x) : x;
};
self.addEventListener("install", e => e.waitUntil(caches.open(PAGE).then(c => c.addAll(SHELL.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith("taikyo-") && !MINE.includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const keep = (name, req, res) => { if (res.status === 200) { const c = res.clone(); caches.open(name).then(k => k.put(req, c)).catch(() => {}); } return res; };
// 読み取りの計算役を増やす許可は、この2つの印が付いたページにだけ出る(置き場所の側では付けられないので、ここで付ける)
const seal = res => { if (!res || !res.status) return res; const h = new Headers(res.headers); h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "require-corp");
  h.set("X-Frame-Options", "DENY"); h.set("X-Content-Type-Options", "nosniff"); // よそのページの枠に入れさせない・種類を取り違えさせない
  return new Response([204, 304].includes(res.status) ? null : res.body, { status: res.status, statusText: res.statusText, headers: h }); };
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url), base = new URL("./", self.location).pathname;
  if (r.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(base)) return;
  // 取っておくのは決まった名前の物だけ。「?」の後ろは名前に入れない(控えを際限なく増やさせない)
  const f = u.pathname.slice(base.length), top = f === "" || f === "index.html", name = top ? "./" : f;
  if (OCR.includes(f)) e.respondWith(part(f, r).then(seal));
  else if (top || SHELL.includes(f)) e.respondWith(fetch(r, { cache: "no-cache" }).then(x => keep(PAGE, name, x)).catch(() => caches.open(PAGE).then(c => c.match(name))).then(h => h || Response.error()).then(seal));
  else if (r.mode === "navigate") e.respondWith(fetch(r).then(seal));
});
