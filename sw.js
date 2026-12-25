// 読み取りの部品(約30MB)を1回だけ取り、2回目からはスマホの中の物を使う。画面は新しい物を先に取り、電波が無い時だけ保存した物を出す
const PARTS = "taikyo-parts-3", PAGE = "taikyo-page-1", MINE = [PARTS, PAGE];
const SHELL = ["./", "src/calc.js", "src/flow.js", "src/photo.js", "src/ocr.js", "src/shoot.js", "src/zukan.js", "src/app.js", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "manifest.webmanifest", "licenses.txt", "licenses-onnxruntime.txt"];
self.addEventListener("install", e => e.waitUntil(caches.open(PAGE).then(c => c.addAll(SHELL.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith("taikyo-") && !MINE.includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const keep = (name, req, res) => { if (res.status === 200) { const c = res.clone(); caches.open(name).then(k => k.put(req, c)).catch(() => {}); } return res; };
// 読み取りの計算役を増やす許可は、この2つの印が付いたページにだけ出る(置き場所の側では付けられないので、ここで付ける)
const seal = res => { if (!res || !res.status) return res; const h = new Headers(res.headers); h.set("Cross-Origin-Opener-Policy", "same-origin"); h.set("Cross-Origin-Embedder-Policy", "require-corp");
  return new Response([204, 304].includes(res.status) ? null : res.body, { status: res.status, statusText: res.statusText, headers: h }); };
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url), base = new URL("./", self.location).pathname;
  if (r.method !== "GET" || u.origin !== self.location.origin || !u.pathname.startsWith(base)) return;
  const f = u.pathname.slice(base.length);
  if (f.startsWith("ocr/")) e.respondWith(caches.open(PARTS).then(c => c.match(r)).then(h => h || fetch(r).then(x => keep(PARTS, r, x))).then(seal));
  else if (r.mode === "navigate" || SHELL.includes(f)) e.respondWith(fetch(r, { cache: "no-cache" }).then(x => keep(PAGE, r, x)).catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match("./"))).then(seal));
});
