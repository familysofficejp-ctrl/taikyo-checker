/* 写真の文字を、この端末の中だけで読む。外部への通信はしない(部品は同じ場所の ocr/ から読む)。
   det=文字のある場所を探す / rec=1行ずつ読む。モデルは PP-OCRv6 small(Apache-2.0)、実行は onnxruntime-web(MIT) */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.TaikyoOcr = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var TH = 0.3, BOX = 0.5, UNCLIP = 1.6;

  /* ---- 計算だけの部分(画面なしで試験できる) ---- */
  function hull(p) {
    p.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
    function half(q) {
      var o = [];
      for (var i = 0; i < q.length; i++) {
        while (o.length > 1) {
          var a = o[o.length - 2], b = o[o.length - 1];
          if ((b[0] - a[0]) * (q[i][1] - a[1]) - (b[1] - a[1]) * (q[i][0] - a[0]) <= 0) o.pop(); else break;
        }
        o.push(q[i]);
      }
      o.pop(); return o;
    }
    return p.length < 3 ? p : half(p).concat(half(p.slice().reverse()));
  }
  // 点の集まりを囲む最小の(傾いた)四角
  function minRect(pts) {
    var h = hull(pts), best = null;
    for (var i = 0; i < h.length; i++) {
      var a = h[i], b = h[(i + 1) % h.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!L) continue;
      var ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (var j = 0; j < h.length; j++) {
        var u = h[j][0] * ux + h[j][1] * uy, v = -h[j][0] * uy + h[j][1] * ux;
        if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
      }
      var s = (x1 - x0) * (y1 - y0);
      if (!best || s < best.s) best = { s: s, ux: ux, uy: uy, x0: x0, x1: x1, y0: y0, y1: y1 };
    }
    return best;
  }
  function corners(r, d) {
    var x0 = r.x0 - d, x1 = r.x1 + d, y0 = r.y0 - d, y1 = r.y1 + d;
    var q = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(function (p) {
      return [p[0] * r.ux - p[1] * r.uy, p[0] * r.uy + p[1] * r.ux];
    });
    // 左上・右上・右下・左下の順にそろえる
    q.sort(function (a, b) { return a[0] - b[0]; });
    var l = q.slice(0, 2).sort(function (a, b) { return a[1] - b[1]; }), g = q.slice(2).sort(function (a, b) { return a[1] - b[1]; });
    return [l[0], g[0], g[1], l[1]];
  }
  // 確率の図 → 文字の行の四角(元の図の画素)
  function boxes(prob, W, H) {
    var m = new Uint8Array(W * H), seen = new Uint8Array(W * H), out = [], st = new Int32Array(W * H), x, y, i;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (prob[i = y * W + x] > TH) {
      m[i] = 1; if (x + 1 < W) m[i + 1] = 1; if (y + 1 < H) { m[i + W] = 1; if (x + 1 < W) m[i + W + 1] = 1; }
    }
    for (var s = 0; s < W * H; s++) {
      if (!m[s] || seen[s]) continue;
      var n = 0, lo = {}, hi = {}, k = 0; st[n++] = s; seen[s] = 1;
      while (n) {
        i = st[--n]; x = i % W; y = (i - x) / W; k++;
        if (lo[y] === undefined || x < lo[y]) lo[y] = x;
        if (hi[y] === undefined || x > hi[y]) hi[y] = x;
        for (var dy = -1; dy < 2; dy++) for (var dx = -1; dx < 2; dx++) {
          var X = x + dx, Y = y + dy, q = Y * W + X;
          if (X >= 0 && Y >= 0 && X < W && Y < H && m[q] && !seen[q]) { seen[q] = 1; st[n++] = q; }
        }
      }
      if (k < 12) continue;
      var pts = []; for (y in lo) { pts.push([lo[y], +y]); if (hi[y] !== lo[y]) pts.push([hi[y], +y]); }
      var r = minRect(pts); if (!r) continue;
      var w = r.x1 - r.x0, h = r.y1 - r.y0; if (Math.min(w, h) < 2) continue;
      if (score(prob, W, H, corners(r, 0), r) < BOX) continue;
      out.push(corners(r, w * h * UNCLIP / (2 * (w + h))));
    }
    return out;
  }
  function score(prob, W, H, c, r) {
    var xs = c.map(function (p) { return p[0]; }), ys = c.map(function (p) { return p[1]; }), t = 0, n = 0;
    for (var y = Math.max(0, Math.floor(Math.min.apply(0, ys))); y <= Math.min(H - 1, Math.max.apply(0, ys)); y++)
      for (var x = Math.max(0, Math.floor(Math.min.apply(0, xs))); x <= Math.min(W - 1, Math.max.apply(0, xs)); x++) {
        var u = x * r.ux + y * r.uy, v = -x * r.uy + y * r.ux;
        if (u >= r.x0 - .5 && u <= r.x1 + .5 && v >= r.y0 - .5 && v <= r.y1 + .5) { t += prob[y * W + x]; n++; }
      }
    return n ? t / n : 0;
  }
  // 1行の出力 → 文字と確かさ
  function decode(d, T, C, dict) {
    var last = 0, t = "", s = 0, n = 0;
    for (var i = 0; i < T; i++) {
      var b = 0, v = -1, o = i * C;
      for (var c = 0; c < C; c++) if (d[o + c] > v) { v = d[o + c]; b = c; }
      if (b && b !== last) { t += b > dict.length ? " " : dict[b - 1]; s += v; n++; }
      last = b;
    }
    return { t: t, s: n ? s / n : 0 };
  }

  /* ---- ブラウザの部分 ---- */
  var ready = null, det, rec, dict, home, how, crew = [], slow = {}, turnNo = 0, rest = 0, alone = false;
  // 計算役を増やして読む間だけ印を置く。印が残ったまま開き直されたら、メモリ不足で画面ごと落ちたとみて、次からは計算役1つで読む
  // iPhone のブラウザと Safari は計算役1つ。複数だと画面ごと落ちたことがあり、実機で確かめるまで増やさない
  var APPLE = /^Apple/.test((self.navigator && navigator.vendor) || "");
  var RUN = "taikyo-ocr-run", ONE = "taikyo-ocr-one";
  function note(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) { /* 保存できない時は印なしで動く */ } return null; }
  if (typeof document !== "undefined") {
    if (note(RUN)) { note(ONE, "1"); note(RUN, ""); }
    if (note(ONE)) alone = true;
    self.addEventListener("pagehide", function () { note(RUN, ""); });
  }
  function canvas(w, h) { var c = document.createElement("canvas"); c.width = w; c.height = h; return c; }
  function ctx(c) { var g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; return g; }
  function get(url, on) {
    return limit(fetch(url), NET, "net").then(function (r) {
      if (!r.ok) throw new Error("部品を読めない: " + r.status);
      if (!r.body || !r.body.getReader) return r.arrayBuffer().then(function (b) { on(b.byteLength); return new Uint8Array(b); });
      var rd = r.body.getReader(), a = [], n = 0;
      return (function next() {
        return limit(rd.read(), NET, "net").then(function (x) {
          if (!x.done) { a.push(x.value); n += x.value.length; on(x.value.length); return next(); }
          var o = new Uint8Array(n), p = 0; a.forEach(function (v) { o.set(v, p); p += v.length; }); return o;
        });
      })();
    });
  }
  function script(src) {
    return new Promise(function (ok, ng) {
      if (self.ort) return ok();
      var s = document.createElement("script"); s.src = src; s.onload = function () { ok(); }; s.onerror = function () { s.remove(); ng(new Error("部品を読めない")); };
      document.head.appendChild(s);
    });
  }
  var SIZE = 30.6e6, WAIT = 60000, NET = 30000; // NET=ダウンロードで、次のひとかたまりが届くまで待つ長さ
  // 部品の組み立てが返ってこない時がある(WebKitで1度)。待ちすぎたら失敗にして、次は部品から入れ直す
  function limit(p, ms, why) {
    var t; return Promise.race([p, new Promise(function (ok, ng) { t = setTimeout(function () { ng(Object.assign(new Error("部品から返事がない"), { why: why || "err" })); }, ms || WAIT); })])
      .then(function (v) { clearTimeout(t); return v; }, function (e) { clearTimeout(t); throw e; });
  }
  function done() { note(RUN, ""); }
  // 部品を捨てる。次の load で最初から入れ直す(部品の側でエラーが出た後は、同じ部品を使い続けない)
  function reset() {
    [det, rec].forEach(function (s) { try { var p = s && s.release(); if (p && p.catch) p.catch(function () {}); } catch (e) { /* 壊れた部品は片づけも失敗する */ } });
    if (crew.length) rest = Date.now() + 2000; // 止めた計算役のメモリは、すぐには返らない(WebKitの実測で1.5秒以内)
    crew.splice(0).forEach(function (w) { w.terminate(); });
    det = rec = ready = null; self.ort = null; turnNo++; done();
  }
  // 裏の計算が、エラーも出さずに黙ることがある(WebKit。約200回に1度)。
  // 秒の針を数えて待つ(画面を閉じている間は進まない)。黙ったら裏だけ入れ替え、止まった行から続ける
  // job=1回の読み取り。別の写真に替わった読み取りは、部品に触らずに降りる(新しい読み取りの部品を止めない)
  function ask(who, make, job) {
    function now() { return who === "det" ? det : rec; }
    function again() {
      // 入れ替えた部品が組み上がらない時も、黙ったのと同じ(画面側でもう1周させない)
      return load(home, null, how).catch(function (e) { job.check(); throw Object.assign(e, { mute: true }); }).then(function () { job.check(); return ask(who, make, job); });
    }
    if (!now()) return again();
    var s = now(), t0 = Date.now(), t, n = 0, max = who === "det" ? (slow.det ? Math.max(20, slow.det * 4) : 60) : Math.max(8, slow.rec ? slow.rec * 8 : (slow.det || 10) * 2);
    return Promise.race([s.run(make(s)), new Promise(function (ok, ng) {
      t = setInterval(function () { try { job.check(); } catch (e) { return ng(e); } if (++n > max || s !== now()) ng(Object.assign(new Error("部品から返事がない"), { why: "err", mute: true })); }, 1000);
    })]).then(function (o) {
      clearInterval(t); slow[who] = Math.max(slow[who] || 0, (Date.now() - t0) / 1000); return o[s.outputNames[0]];
    }, function (e) {
      clearInterval(t); job.check();
      var old = s !== now(); // 待つ間に、もう入れ替わっていた
      if (!(e.mute || old) || job.left-- < 1) throw e;
      if (!old) { alone = true; reset(); } // 黙った後は、計算役を1つに戻して続ける
      return again();
    });
  }
  // 部品の用意(1回だけ)。on(0〜1)
  function load(base, on, opt) {
    if (ready) return ready;
    home = base; how = opt; var mine = turnNo;
    var n = 0; function add(k) { n += k; on && on(Math.min(1, n / SIZE)); }
    base = new URL(base, document.baseURI).href;
    ready = limit(script(base + "ort.wasm.min.js"), NET, "net").then(function () {
      return Promise.all([get(base + "ort-wasm-simd-threaded.wasm", add), get(base + "det.onnx", add), get(base + "rec.onnx", add),
        limit(fetch(base + "dict.txt").then(function (r) { if (!r.ok) throw new Error("部品を読めない"); return r.text(); }), NET, "net")]);
    }).then(function (a) {
      // 古い分のメモリが返ってから組み立てる(二重に積むと、画面ごと落ちることがある)
      return new Promise(function (ok) { setTimeout(function () { ok(a); }, Math.max(0, Math.min(2000, rest - Date.now()))); });
    }).then(function (a) {
      // 待つ間に部品が捨てられていたら、古い組み立てはここで終わる(新しい部品を上書きしない)
      function same() { if (mine !== turnNo) throw new Error("部品が入れ替わった"); }
      same(); var E = self.ort.env; E.logLevel = "error";
      E.wasm.wasmBinary = a[0].buffer; E.wasm.wasmPaths = { mjs: base + "ort-wasm-simd-threaded.mjs", wasm: base + "ort-wasm-simd-threaded.wasm" };
      E.wasm.numThreads = self.crossOriginIsolated && !alone && !APPLE ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      if (E.wasm.numThreads > 1) note(RUN, "1");
      E.wasm.proxy = !(opt && opt.noProxy);
      dict = a[3].replace(/\r/g, "").split("\n");
      var o = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
      // 裏で動く計算役を控えておく(黙った時に止めるため)
      var W = self.Worker.from || self.Worker, V = self.Worker = function (u, x) { var w = new W(u, x); crew.push(w); return w; }; V.from = W;
      function back() { if (self.Worker === V) self.Worker = W; }
      return limit(self.ort.InferenceSession.create(a[1], o).then(function (s) { same(); det = s; return self.ort.InferenceSession.create(a[2], o); })).then(function (s) { back(); same(); rec = s; a.length = 0; E.wasm.wasmBinary = undefined; }, function (e) { back(); throw e; });
    });
    var me = ready; me.catch(function () { if (ready === me) ready = null; });
    return me;
  }
  function tensor(c, w, h, W) {
    var p = ctx(c).getImageData(0, 0, w, h).data, n = W * h, f = new Float32Array(3 * n);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var i = (y * w + x) * 4, o = y * W + x;
      f[o] = p[i + 2] / 127.5 - 1; f[n + o] = p[i + 1] / 127.5 - 1; f[2 * n + o] = p[i] / 127.5 - 1;
    }
    return new self.ort.Tensor("float32", f, [1, 3, h, W]);
  }
  function find(img, side, job) {
    var k = Math.min(1, side / Math.max(img.width, img.height));
    var w = Math.max(32, Math.round(img.width * k / 32) * 32), h = Math.max(32, Math.round(img.height * k / 32) * 32);
    var c = canvas(w, h); ctx(c).drawImage(img, 0, 0, w, h);
    return ask("det", function (s) { var f = {}; f[s.inputNames[0]] = tensor(c, w, h, w); return f; }, job).then(function (o) {
      var fx = img.width / w, fy = img.height / h;
      return boxes(o.data, w, h).map(function (b) { return b.map(function (p) { return [p[0] * fx, p[1] * fy]; }); });
    });
  }
  function size(b) {
    return [Math.max(Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]), Math.hypot(b[2][0] - b[3][0], b[2][1] - b[3][1])),
      Math.max(Math.hypot(b[3][0] - b[0][0], b[3][1] - b[0][1]), Math.hypot(b[2][0] - b[1][0], b[2][1] - b[1][1]))];
  }
  function line(img, b, min, job) {
    var z = size(b), w = Math.max(8, Math.min(2400, Math.ceil(48 * z[0] / Math.max(1, z[1])))), c = canvas(w, 48), g = ctx(c);
    // 傾いた四角を、まっすぐな高さ48の帯に写す
    var ax = (b[1][0] - b[0][0]) / w, ay = (b[1][1] - b[0][1]) / w, bx = (b[3][0] - b[0][0]) / 48, by = (b[3][1] - b[0][1]) / 48, D = ax * by - ay * bx;
    if (!D) return Promise.resolve({ t: "", s: 0 });
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, 48);
    g.setTransform(by / D, -ay / D, -bx / D, ax / D, (bx * b[0][1] - by * b[0][0]) / D, (ay * b[0][0] - ax * b[0][1]) / D);
    g.drawImage(img, 0, 0);
    var W = Math.max(min, Math.ceil(w / 32) * 32);
    return ask("rec", function (s) { var f = {}; f[s.inputNames[0]] = tensor(c, w, 48, W); return f; }, job).then(function (t) { return decode(t.data, t.dims[1], t.dims[2], dict); });
  }
  function turn(img, q) {
    var s = q % 2, c = canvas(s ? img.height : img.width, s ? img.width : img.height), g = ctx(c);
    g.translate(c.width / 2, c.height / 2); g.rotate(q * Math.PI / 2); g.drawImage(img, -img.width / 2, -img.height / 2); return c;
  }
  // 大きすぎる写真は縮め、小さい画像は広げてから読む
  function fit(src) {
    var w = src.naturalWidth || src.width, h = src.naturalHeight || src.height, L = Math.max(w, h), k = L > 3200 ? 3200 / L : L < 1600 ? Math.min(3, 1600 / L) : 1;
    var c = canvas(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))), g = ctx(c); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height); return c;
  }
  function read(src, on, opt) {
    opt = opt || {}; var side = opt.side || 1600, min = opt.min || 32, img = fit(src), stop = opt.stop || function () { return false; };
    if (self.ort && self.ort.env.wasm.numThreads > 1) note(RUN, "1"); // 2枚目からは部品の用意を通らないので、読むたびに印を置く
    function tell(v) { on && on(v); }
    function gone() { if (stop()) { var e = new Error("やめた"); e.stopped = true; throw e; } }
    var job = { left: 2, check: gone };
    function tall(bs) { var n = 0; bs.forEach(function (b) { var z = size(b); if (z[1] > z[0] * 1.5) n++; }); return bs.length > 3 && n > bs.length / 2; }
    function widest(bs) { return bs.slice().sort(function (a, b) { var x = size(a), y = size(b); return y[0] / y[1] - x[0] / x[1]; }).filter(function (b) { var z = size(b); return z[0] / z[1] < 14; }).slice(0, 4); }
    var seen = new Map(); // 向きの確認で読んだ行は、本読みで読み直さない
    function once(b) { return seen.has(b) ? Promise.resolve(seen.get(b)) : line(img, b, min, job).then(function (r) { seen.set(b, r); return r; }); }
    function mean(bs) { var t = 0; return bs.reduce(function (p, b) { return p.then(function () { return once(b); }).then(function (r) { t += r.s; }); }, Promise.resolve()).then(function () { return bs.length ? t / bs.length : 1; }); }
    return find(img, side, job).then(function (bs) {
      gone(); tell(.1);
      if (!tall(bs)) return bs;
      img = turn(img, 1); return find(img, side, job);
    }).then(function (bs) {
      // 上下が逆さの写真: 数行を読んで確かさが低い時だけ、回して比べる
      return mean(widest(bs)).then(function (a) {
        gone(); tell(.15);
        if (a > .8) return bs;
        var keep = img; img = turn(img, 2);
        return find(img, side, job).then(function (b2) { return mean(widest(b2)).then(function (b) { if (b > a + .1) return b2; img = keep; return bs; }); });
      });
    }).then(function (bs) {
      bs.sort(function (a, b) { return a[0][1] - b[0][1] || a[0][0] - b[0][0]; });
      var out = [], i = 0;
      return (function next() {
        gone(); tell(.15 + .85 * i / Math.max(1, bs.length));
        if (i >= bs.length) return { w: img.width, h: img.height, items: out, img: img };
        var b = bs[i++];
        return once(b).then(function (r) {
          if (r.t.trim() && r.s >= .5) out.push({ b: b.map(function (p) { return [Math.round(p[0]), Math.round(p[1])]; }), t: r.t, s: Math.round(r.s * 1000) / 1000 });
          return next();
        });
      })();
    });
  }
  return { load: load, read: read, reset: reset, done: done, ready: function () { return !!rec; }, _: { minRect: minRect, corners: corners, boxes: boxes, decode: decode } };
});
