// 写真から明細を読む画面(読み取り中・確かめる・読めなかった時)
// 写真はこのスマホの中だけで読む。読んだ金額と項目は、必ず本人が見て直せる画面をはさんでから計算に渡す。
(function (root) {
  "use strict";
  function make(env) {
    const { kg, ki, kbar, ksafe, kwait, period, C, F, ph, tx, ui, ico, btn, err, esc, yen, flat, go, draw, here, app } = env;
    const OCR = root.TaikyoOcr, PHOTO = root.TaikyoPhoto;
    let R = null, sure = false;
    const one = t => "<span>" + ph(t) + "</span>"; // ボタンの中の文は1つに包む(文節のすき間が空かないように)
    const label = t => flat(F.SHORT[t]);

    // ---------- 写真を選ぶ ----------
    const pick = document.createElement("input");
    pick.type = "file"; pick.accept = "image/*"; pick.hidden = true; pick.id = "photo";
    pick.setAttribute("aria-label", "見積書の写真");
    document.body.appendChild(pick);
    pick.addEventListener("change", () => { const f = pick.files[0]; if (f) start(f); pick.value = ""; });

    function open(file) {
      return new Promise((ok, ng) => {
        const u = URL.createObjectURL(file), im = new Image();
        im.onload = () => ok({ im, u });
        im.onerror = () => { URL.revokeObjectURL(u); ng(Object.assign(new Error("開けない"), { why: "open" })); };
        im.src = u;
      });
    }
    async function start(file) {
      const s = here().s; // 前の写真のうちに見る(新しい R を入れてからだと「離れた」と見なして止まる)
      const me = R = { file, pct: 0, step: 0, rows: [], open: -1 };
      const gone = () => R !== me || me.quit;
      const on = (p, step) => { if (gone()) return; me.pct = Math.max(me.pct, Math.min(99, Math.round(p))); me.at = me.pct; me.step = Math.max(me.step, step); paint(); };
      go("scan", 0, s === "scan" || s === "fail" || s === "read");
      let u = "";
      // 部品の側から知らせが来ない間も、少しずつ進めて「止まった」と思わせない(次の区切りは越えない)
      const tick = setInterval(() => { if (gone()) return clearInterval(tick); const lim = me.step ? Math.min(97, me.at + 7) : 24; if (me.pct < lim) { me.pct++; paint(); } }, 900);
      try {
        if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name || "")) throw Object.assign(new Error("PDF"), { why: "pdf" });
        const o = await open(file); u = o.u;
        let r = null;
        // 部品の側のエラーは写真のせいではない。1回だけ、部品を入れ直して読み直す
        for (let k = 0; !r; k++) {
          try {
            try { await OCR.load("ocr/", p => on(p * 18, 0)); } catch (e) { throw Object.assign(e, { why: e.why || "net" }); }
            if (gone()) return;
            on(19, 1);
            r = await OCR.read(o.im, p => on(19 + p * 79, 1), { stop: gone });
          } catch (e) {
            if (gone()) return;
            console.warn("読み取りの部品: " + (e && e.message || e));
            OCR.reset();
            if (k || e.why === "net" || e.mute) throw e; // mute=中で入れ替えを使い切った。もう1周待たせない
          }
        }
        if (gone()) return;
        on(98, 2);
        const p = PHOTO.parse(r);
        Object.assign(me, { img: r.img, total: p.total, tax: p.tax, state: p.state, rows: p.rows.map(x => Object.assign({ ok: false }, x)) });
        if (p.state === "none") { me.why = "none"; go("fail", 0, true); } else go("read", 0, true);
      } catch (e) {
        if (gone()) return;
        me.why = e && e.why || "err"; go("fail", 0, true);
      } finally { clearInterval(tick); if (R === me || !R) OCR.done(); if (u) URL.revokeObjectURL(u); }
    }

    // ---------- 読み取り中 ----------
    const STEP = [["写真を受け取っています", "写真を受け取りました"], ["文字を読んでいます", "文字を読みました"], ["金額をまとめています", "金額をまとめました"]];
    const LATER = ["写真を受け取る", "文字を読む", "金額をまとめる"];
    const scanBody = () => '<p class="k-pct num">' + R.pct + '<small>%</small></p><div class="k-prog" role="progressbar" aria-label="読み取りの進み" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + R.pct + '"><i style="width:' + R.pct + '%"></i></div>' +
      '<ol class="k-todo">' + STEP.map((s, i) => i < R.step ? '<li class="done">' + s[1] + "</li>" : i === R.step ? '<li class="now">' + s[0] + "</li>" : "<li>" + LATER[i] + "</li>").join("") + "</ol>";
    const paper = '<svg viewBox="0 0 158 206" aria-hidden="true"><use href="#k-doc"/></svg>';
    function paint() { const e = document.getElementById("scan"); if (e && R) e.innerHTML = scanBody(); }

    // ---------- 読んだ行 ----------
    const flag = r => r.out ? "" : !r.type ? "項目を選んで" : !r.amount ? "金額を入れて" : r.check && !met() ? "金額を確かめて" : !r.typeSure ? "項目を確かめて" : "";
    const ask = r => !r.ok && !!flag(r);
    const met = () => PHOTO.met(R.rows, R.total); // 合計が合えば、残りの「金額を確かめて」は消える
    const live = () => R.rows.filter(r => !r.out);
    const sum = () => live().reduce((a, r) => a + (r.amount || 0), 0);
    const nextAsk = from => { const n = R.rows.length; for (let k = 0; k < n; k++) { const j = (from + k + n) % n; if (ask(R.rows[j])) return j; } return -1; };

    function top(asks) { // かぎの一言。合計が合ったか・ちがうか・読めないかを必ず言う
      const s = sum(), n = live().length, t = R.total, say = (face, b, m) => '<div class="k-talk">' + kg(face) + "<p><b>" + ph(b) + "</b>" + tx(m) + "</p></div>";
      if (!n) return "";
      const more = asks ? "「確かめて」が" + asks + "つあります。" : "";
      if (met()) return say("happy", "明細の合計と|見積書の合計が|合いました", "合計" + yen(t) + "円" + (R.tax === "ex" ? "(消費税を足す前)" : "") + "。" + (s === t ? "" : t < s ? "値引きなど" + yen(s - t) + "円は、計算に入れません。" : "このうち" + yen(t - s) + "円は、計算に入れません。") + more);
      if (t) return say("worry", "見積書の|合計と|" + yen(Math.abs(t - s)) + "円|ちがいます", "明細" + yen(s) + "円/見積書" + yen(t) + "円。写真と見比べてください。" + more);
      return say("worry", "合計の行は|読めませんでした", "明細の合計は" + yen(s) + "円です。見積書の合計と同じか見てください。" + more);
    }
    // 写真のその行だけを切り抜く。長い行は左(項目)と右(金額)の2段にして、字が小さくならないようにする
    function crop(r) {
      if (r.pic !== undefined) return r.pic;
      r.pic = "";
      if (R.img && r.at) try { // 名前と金額を、傾きを直して同じ字の大きさで切り出す(入りきらなければ2段)
        const part = bs => {
          if (!bs.length) return null;
          const far = bs.findIndex((q, i) => i && Math.hypot(q[0][0] - bs[i - 1][1][0], q[0][1] - bs[i - 1][1][1]) > 3 * Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]));
          if (far > 0) bs = bs.slice(0, far); // 離れた「数量」などは入れない
          const b = bs.reduce((p, q) => (q[1][0] - q[0][0] > p[1][0] - p[0][0] ? q : p)), a = Math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0]), c = Math.cos(a), n = Math.sin(a);
          const q = [].concat(...bs).map(v => [v[0] * c + v[1] * n, v[1] * c - v[0] * n]), X = q.map(v => v[0]), Y = q.map(v => v[1]);
          const x = Math.min(...X), y = Math.min(...Y), h = Math.max(...Y) - y, m = h * .3;
          return { a, x: x - m, y: y - m, w: Math.max(...X) - x + 2 * m, h: h + 2 * m };
        };
        const ps = r.at.map(part).filter(Boolean), W = 900, k = ps.map(q => Math.min(90 / q.h, W / q.w));
        const one = ps.length < 2 || ps[0].w * k[0] + ps[1].w * k[1] + 40 <= W, hs = ps.map((q, i) => q.h * k[i]);
        const c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = W; c.height = Math.ceil(one ? Math.max(...hs) : hs[0] + hs[1] + 6);
        g.fillStyle = "#fff"; g.fillRect(0, 0, W, c.height);
        ps.forEach((q, i) => {
          const last = i === ps.length - 1 && ps.length > 1, w = q.w * k[i];
          g.save(); g.translate(last ? W - w : 0, last && !one ? hs[0] + 6 : 0);
          g.beginPath(); g.rect(0, 0, w, hs[i]); g.clip();
          g.scale(k[i], k[i]); g.translate(-q.x, -q.y); g.rotate(-q.a); g.drawImage(R.img, 0, 0); g.restore();
        });
        r.pic = c.toDataURL("image/jpeg", .85);
      } catch (e) { r.pic = ""; }
      return r.pic;
    }
    function editor(r, i) {
      const d = R.d, pic = crop(r);
      return '<div class="ed" id="ed">' +
        (pic ? '<div class="crop"><p class="crop__k">' + ui("img") + '写真のこの行</p><img class="crop__img" src="' + pic + '" alt="見積書の写真の、この行の切り抜き"></div>' : "") +
        (r.name ? '<p class="ed__r">' + ph("読んだ名前: |") + esc(r.name) + "</p>" : "") +
        '<label class="fd"><span class="fd__k">項目</span><span class="fd__b">' + ico(d.type || "other") + '<select data-p="type" aria-label="項目"><option value="">選んでください</option>' +
        F.GROUPS.map(g => '<optgroup label="' + esc(flat(g[0])) + '">' + g[1].map(t => '<option value="' + t + '"' + (t === d.type ? " selected" : "") + ">" + esc(label(t)) + "</option>").join("") + "</optgroup>").join("") +
        "</select>" + ui("down") + "</span></label>" +
        '<label class="fd"><span class="fd__k">金額</span><span class="fd__b"><input class="num" data-p="amount" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-label="金額" value="' + esc(d.amount) + '"><i class="fd__y">円</i></span></label>' +
        err(R.err) +
        '<div class="ed__act">' + btn("rrOut", r.out ? "計算に戻す" : "外す", "btn btn--line", i) + (r.out ? "" : btn("rrOk", one("これで|OK"), "btn btn--soft", i)) + "</div></div>";
    }
    function line(r, i) {
      const on = R.open === i, f = r.ok ? "" : flag(r), t = r.type;
      return '<button type="button" class="k-row' + (f ? " ck" : "") + (r.out ? " out" : "") + '" data-a="rr" data-v="' + i + '" aria-expanded="' + on + '"><span class="k-nm"><b>' + (t ? ph(F.SHORT[t]) : ph("項目が|未選択")) + "</b>" +
        (r.name && flat(F.SHORT[t] || "") !== r.name ? '<span class="k-src">' + ph(r.name.replace(/[|\s]+/g, " |").replace(/([ァ-ヴー]{4,})(?=[一-龠々])/g, "$1|")) + "</span>" : "") +
        (r.out ? '<span class="k-src">計算に入れない</span>' : f ? '<span class="k-tagk">' + f + "</span>" : "") + "</span>" +
        '<span class="k-am num">' + (r.amount ? yen(r.amount) + "円" : "—") + "</span>" + (on ? ui("down") : ki("pen")) + "</button>" + (on ? editor(r, i) : "");
    }

    const TIPS = ["明るい所で撮る", "紙の全体を入れる", "まっすぐ上から撮る"];
    const WHY = {
      none: ["うまく|読めませんでした", "次の3つで、読みやすくなります。"],
      open: ["この写真は|開けませんでした", "別の写真か、見積書を画面に出して撮った画像(スクリーンショット)でためしてください。"],
      pdf: ["PDFは|そのままでは|読めません", "PDFを画面に出してスクリーンショットを撮ると、その画像から読めます。"],
      net: ["読み取りの準備が|できませんでした", "電波のよい所で、もう一度ためしてください。写真を送る通信はしていません。"],
      err: ["読み取りが|途中で|止まりました", "写真のせいではありません。ほかのアプリやタブを閉じて、もう一度ためしてください。"],
    };

    const VIEW = {
      scan() {
        return '<div class="k-app k-s2">' + kbar("読み取り中", "", "close") + '<div class="k-scan"><div class="k-paper">' + paper + '<i class="k-beam"></i></div>' + kg("read", "k-k") + '</div><h1 class="k-h2" tabindex="-1">' + ph("見積書を|読んでいます") + '</h1><div id="scan">' + scanBody() + "</div>" +
          '<p class="k-qh">' + ph("待っている間に、|住んだ期間だけ|教えてください") + "</p>" + period() +
          '<p class="k-note">' + ph("このまま|開いて|お待ちください。") + (OCR.ready && OCR.ready() ? "" : "<br>" + ph("最初の1回だけ、|読み取りの部品|(約31MB)を|受け取ります。")) + "</p>" + ksafe() + "</div>";
      },
      read() {
        const asks = R.rows.filter(ask).length, n = live().length, has = env.answered();
        return '<div class="k-app k-s3">' + kbar('<span id="readh">読み取った内容</span>') + top(asks) +
          '<main class="k-sheet"><h1 class="k-shh" tabindex="-1"><span>読めた項目 ' + n + "行</span><small>行を押すと直せます</small></h1>" + R.rows.map(line).join("") +
          '<p class="k-sum"><span>合計' + (R.tax === "ex" ? "(税抜き)" : "") + '</span><b class="num">' + yen(sum()) + "円</b></p>" +
          '<div class="k-ctr">' + btn("rrAdd", "行を足す", "k-txt") + "</div>" +
          (asks && n ? '<div class="k-ctr">' + btn("readGo", ph(sure ? "もう一度押すと、|前の答えを消して|進みます" : "確かめずに進む"), "k-txt") + "</div>" : "") + "</main>" +
          '<div class="k-fix w">' + (!n ? kwait("行を足すと|進めます")
            : asks ? btn("rrNext", one("確かめる|(あと" + asks + "行)"), "k-btn ink")
              : btn("readGo", one(sure && has ? "前の答えを消して|進む" : R.total && !met() ? "合計がちがうまま|進む" : "これで|合っている"), "k-btn ink")) + "</div></div>";
      },
      fail() {
        const k = R && R.why || "none", w = WHY[k], some = k === "none" && R ? R.rows.filter(r => r.amount && !r.out).length : 0;
        return '<div class="k-app k-s6">' + kbar("") + '<div class="k-miss"><div class="k-paper">' + paper + "</div>" + kg("worry", "k-k") + '</div><h1 class="k-h2" tabindex="-1">' + ph(w[0]) + '</h1><p class="k-p">' + tx(w[1]) + "</p>" +
          (k === "none" ? '<ul class="k-tips">' + TIPS.map(t => "<li>" + ki("ok") + "<span>" + t + "</span></li>").join("") + "</ul>" : "") +
          (some ? '<div class="k-ctr">' + btn("some", ph("読めた" + some + "行だけ|見る"), "k-txt") + "</div>" : "") + '<div class="k-grow"></div><div class="k-stack">' +
          (k === "net" || k === "err" ? btn("shootAgain", one("もう一度|ためす"), "k-btn lime") : btn("shoot", ki("cam") + one(k === "none" ? "もう一度|撮る・選ぶ" : "別の写真を|選ぶ"), "k-btn lime")) + btn("start", "手で入れる", "k-btn line") + "</div>" + ksafe() + "</div>";
      },
    };

    function openRow(i) {
      const r = R.rows[i]; R.open = i; R.err = "";
      if (r) R.d = { type: r.type || "", amount: r.amount ? String(r.amount) : "" };
      draw();
      const e = app.querySelector('.k-row[aria-expanded="true"]');
      if (e) { e.scrollIntoView({ block: "start" }); scrollBy(0, -12); e.focus({ preventScroll: true }); }
    }
    const shut = () => { R.open = -1; R.err = ""; sure = false; };

    const ACT = {
      shoot() { pick.click(); },
      shootAgain() { if (R && R.file) start(R.file); else pick.click(); },
      rr(v) { if (R.open === +v) { shut(); draw(); } else openRow(+v); },
      rrOk(v) {
        const r = R.rows[+v]; let a = null;
        try { a = C.intIn(R.d.amount, 1, 1e7, "金額"); } catch (e) { R.err = e.message; return draw(); }
        if (!R.d.type) { R.err = "項目を選んでください"; return draw(); }
        if (a === null) { R.err = "金額を入れてください"; return draw(); }
        Object.assign(r, { type: R.d.type, amount: a, ok: true, typeSure: true, check: false }); shut();
        const n = nextAsk(+v + 1); if (n >= 0) openRow(n); else { draw(); scrollTo(0, 0); }
      },
      rrOut(v) { const r = R.rows[+v]; if (r.add) R.rows.splice(+v, 1); else r.out = !r.out; shut(); draw(); },
      rrAdd() { R.rows.push({ name: "", type: "", typeSure: false, amount: null, check: false, out: false, box: null, add: true, ok: false }); openRow(R.rows.length - 1); },
      rrNext() { const n = nextAsk(R.open + 1); openRow(n); },
      some() { R.rows.forEach(r => { r.check = true; }); go("read", 0, true); },
      readGo() {
        if (env.answered() && !sure) { sure = true; return draw(); }
        sure = false; env.use(toItems(R.rows), R.tax === "ex" ? "ex" : "in");
      },
    };
    app.addEventListener("input", e => { const k = e.target.dataset.p; if (k && R && R.d) R.d[k] = e.target.value; });
    app.addEventListener("change", e => {
      if (e.target.dataset.p !== "type" || !R || !R.d) return;
      R.d.type = e.target.value; R.err = "";
      const u = e.target.parentNode.querySelector("use"); if (u) u.setAttribute("href", "#" + (R.d.type || "other"));
    });
    app.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.target.dataset.p === "amount") { e.preventDefault(); ACT.rrOk(R.open); } });

    return {
      VIEW, ACT, PARENT: { scan: "home", read: "home", fail: "home" },
      // 読み込み直しなどで写真が手元に無いときは入口へ。読み取り中に離れたら止める
      guard(s) {
        if (R && !R.img && !R.why && s !== "scan") R.quit = true;
        if (s === "scan" && (!R || R.quit || R.img || R.why)) return "home";
        if (s === "read" && (!R || !R.img)) return "home";
        return s;
      },
    };
  }
  // 同じ種類の行は1つにまとめる。金額の無い行は、金額を聞く別の項目にする
  function toItems(rows) {
    const out = [], at = {};
    for (const r of rows) {
      if (r.out) continue;
      const t = r.type || "other";
      if (!r.amount) out.push({ type: t });
      else if (at[t]) at[t].amount = String(+at[t].amount + r.amount);
      else out.push(at[t] = { type: t, amount: String(r.amount) });
    }
    return out;
  }
  const api = { make, toItems };
  if (typeof module === "object" && module.exports) module.exports = api; else root.TaikyoShoot = api;
})(typeof globalThis === "object" ? globalThis : this);
