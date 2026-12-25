// 画面。計算は calc.js、質問の出し分けは flow.js。ここは表示・保存・コピー・画像だけを受け持つ。
(function () {
  "use strict";
  const C = TaikyoCalc, F = TaikyoFlow, app = document.getElementById("app");
  // よそのページの枠の中では動かさない(見えない枠に重ねて、ボタンを押させる手口を防ぐ)
  if (window.top !== window.self) { app.innerHTML = '<p style="padding:24px"><a href="./" target="_blank" rel="noopener">タイキョンを開く</a></p>'; return; }
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const KEY = "taikyo-v2", YEAR = new Date().getFullYear();
  const TOP_YEAR = { moveIn: YEAR, moveOut: YEAR + 1 }, MIN_YEAR = 1970;

  // ---------- 文字の補助 ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const yen = n => n.toLocaleString("ja-JP");
  // 「|」は折り返してよい所。間は折らない
  const ph = t => esc(t).split("|").map(p => '<span class="p">' + p + "</span>").join("");
  const flat = t => t.split("|").join("");
  // 数字とカタカナの語は途中で折らない
  const tx = t => esc(t).replace(/(?:約|築)?\d[\d,.]*(?:年\d+か月|年|か月|円|%|面|枚|か所|㎡|台|本|つ|行)?|[ァ-ヶー]{2,11}|色落ち|[一-龠々]{2,8}/g, '<span class="nw">$&</span>');
  const ico = (id, cls) => '<svg class="' + (cls || "ico") + '" viewBox="0 0 ' + (id.startsWith("ui-") ? "24 24" : "48 48") + '" aria-hidden="true"><use href="#' + id + '"/></svg>';
  const ui = id => ico("ui-" + id, "ui");
  const btn = (a, html, cls, v) => '<button type="button" class="' + cls + '" data-a="' + a + '"' + (v === undefined ? "" : ' data-v="' + esc(v) + '"') + ">" + html + "</button>";
  const one = t => "<span>" + ph(t) + "</span>"; // ボタンの中の文は1つに包む(文節のあいだにすき間が空かないように)
  const ko = n => n + (n < 10 ? "つ" : "個");
  const span = (y, m) => (y ? y + "年" : "") + (m || !y ? m + "か月" : "");

  // ---------- 保存(このスマホの中だけ) ----------
  const FIELD = { cause: "cause", kind: "amountKind", work: "work", spread: "spread", scope: "scopeMode", age: "ageMode" }, MAX = 50, FULL = "項目は" + MAX + "個までです"; // MAX は計算が受け取る項目の数
  const fresh = () => ({ moveIn: { y: YEAR - 4, m: null }, moveOut: { y: YEAR, m: null }, cleaningClause: "", contract: "", structure: "", tax: "in", items: [], photo: false, todo: {} });
  const okYm = (v, k) => v && Number.isInteger(v.y) && v.y >= MIN_YEAR && v.y <= TOP_YEAR[k] && (v.m === null || (Number.isInteger(v.m) && v.m >= 1 && v.m <= 12));
  // 保存した項目は、決まった答えと正しい数だけを受け取る。ほかは捨てる(壊れた値・書き換えられた値で画面が止まらないように)
  function cleanItem(d) {
    if (!d || typeof d !== "object" || typeof d.type !== "string" || !own(C.ITEMS, d.type)) return null;
    const i = { type: d.type };
    const num = (k, lo, hi, f) => { if (!/^(string|number)$/.test(typeof d[k]) || String(d[k]).length > 12) return; try { const n = f ? f(d[k], "数") / 100 : C.intIn(d[k], lo, hi, "数"); if (n !== null && (n || !f)) i[k] = String(n); } catch (e) { /* 捨てる */ } };
    num("amount", 1, 1e7); num("scopeAmount", 1, 1e7); num("scopeTotal", 0, 0, C.countIn); num("scopeMine", 0, 0, C.countIn); num("ageYears", 0, 100); num("ageMonths", 0, 11);
    for (const q in FIELD) if (typeof d[FIELD[q]] === "string" && (q !== "cause" || Object.keys(C.ITEMS[i.type].causes || {}).length) && F.question(q, i).opts.some(o => o[0] === d[FIELD[q]])) i[FIELD[q]] = d[FIELD[q]];
    if ((F.UNITS[i.type] || []).includes(d.scopeUnit)) i.scopeUnit = d.scopeUnit;
    return i;
  }
  const FIXED = { cleaningClause: ["no", "yes", "unknown"], contract: ["no", "yes", "unknown"], structure: Object.keys(C.STRUCTURES), tax: ["in", "ex"] };
  function load() {
    const s = fresh();
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || "null");
      if (!d) {
        const old = JSON.parse(localStorage.getItem("taikyo-v1") || "null"); // 前の版からは、住んだ期間だけ引き継ぐ
        if (old && old.S) for (const k of ["moveIn", "moveOut"]) {
          const v = old.S[k] && { y: +old.S[k].y, m: +old.S[k].m || null };
          if (okYm(v, k)) s[k] = v;
        }
        if (old) { localStorage.setItem(KEY, JSON.stringify(s)); localStorage.removeItem("taikyo-v1"); } // 新しい方へ書けた後で消す(書けなかった時に、両方なくならないように)
        return s;
      }
      for (const k of ["moveIn", "moveOut"]) if (okYm(d[k], k)) s[k] = { y: d[k].y, m: d[k].m };
      for (const k in FIXED) if (FIXED[k].includes(d[k])) s[k] = d[k];
      if (Array.isArray(d.items)) s.items = d.items.slice(0, MAX).map(d => { try { return cleanItem(d); } catch (e) { return null; } }).filter(Boolean);
      s.photo = d.photo === true;
      if (d.todo && typeof d.todo === "object") F.CHECKLIST.forEach((g, a) => g[1].forEach((x, b) => { if (d.todo[a + "-" + b] === true) s.todo[a + "-" + b] = true; }));
    } catch (e) { /* 保存が使えない・こわれているときは、はじめから */ }
    return s;
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 保存できなくても計算はできる */ } };
  let S = load(), stash = {}, hide = false;
  let V = {}; // その画面だけの一時の状態

  // ---------- 状態を見る ----------
  const done = i => F.steps(i, S).done;
  const blank = () => S.items.findIndex(i => !F.steps(i, S).asked.includes("cause") && !F.steps(i, S).done); // 金額がまだ無い項目
  const months = d => d.y * 12 + d.m;
  const lived = () => months(S.moveOut) - months(S.moveIn);
  const whenOk = () => !!(S.moveIn.m && S.moveOut.m && lived() >= 0);
  const calcOf = items => C.calculate(F.toCalc(Object.assign({}, S, { items })));
  function problem(item) { // その項目だけで計算してみて、直す所があれば文で返す
    try { calcOf([item]); return ""; } catch (e) {
      if (!(e instanceof C.InputError)) throw e;
      return e.message.replace(/^\d+つ目の項目(の|: )/, "");
    }
  }
  function nameOf(idx) { // 同じ項目が2つ以上あるときは番号をつける
    const t = S.items[idx].type, same = S.items.map((x, i) => i).filter(i => S.items[i].type === t);
    return F.SHORT[t] + (same.length > 1 ? " " + (same.indexOf(idx) + 1) : "");
  }

  // ---------- 画面の行き来(スマホの「戻る」でも戻れる) ----------
  const depth = () => history.state && Number.isInteger(history.state.n) ? history.state.n : 0;
  function go(s, i, replace) {
    history[replace ? "replaceState" : "pushState"]({ s, i: i || 0, n: replace ? depth() : depth() + 1 }, "");
    V = {}; draw(true);
  }
  addEventListener("popstate", () => { V = {}; draw(true); });
  const PARENT = { when: "home", pick: "when", q: "pick", result: "pick", guide: "home", about: "home", share: "result" };
  const parent = s => s === "q" && S.items.length && blank() < 0 ? "result" : s === "result" && S.photo ? "home" : PARENT[s] || "home";
  function here() {
    const st = history.state || { s: "home", i: 0 };
    let s = typeof st.s === "string" && own(VIEW, st.s) ? st.s : "home", i = Number.isInteger(st.i) && st.i > 0 ? st.i : 0;
    s = SH.guard(s);
    if (/^(pick|q|result|share)$/.test(s) && !whenOk()) s = "when";
    if (/^(q|result|share)$/.test(s) && !S.items.length) s = "pick";
    if (s === "q" && i >= S.items.length) i = S.items.length - 1;
    if (/^(result|share)$/.test(s) && blank() >= 0) { i = blank(); s = "q"; }
    if (s === "share" && S.items.some(x => done(x) && problem(x))) s = "result";
    return { s, i };
  }

  // ---------- 部品 ----------
  const bar = (title, right, x) => '<header class="bar"><button type="button" class="bar__back" data-a="back" aria-label="' + (x ? "やめる" : "もどる") + '">' + ui(x || "back") + '</button><div class="bar__t">' + title + "</div>" + (right || "") + "</header>";
  const prog = p => '<div class="prog"><i style="width:' + p + '%"></i></div>';
  const dock = (info, b) => '<div class="dock">' + (info ? '<div class="dock__info">' + info + "</div>" : "") + b + "</div>";
  const wait = t => '<div class="btn btn--wait">' + one(t) + "</div>";
  const err = m => '<p class="err" role="alert">' + (m ? tx(m) : "") + "</p>";
  const act = (ic, t, small) => '<span class="act__ic">' + ui(ic) + '</span><span class="act__t">' + ph(t) + "<small>" + ph(small) + "</small></span>" + ui("chev");
  const foot = () => '<footer class="foot"><p>' + tx("入れた内容はこのスマホの中だけで計算します。どこにも送りません。") + "</p><p>" + tx("根拠: 国土交通省「原状回復をめぐるトラブルとガイドライン(再改訂版)」・民法621条") + '</p><p class="foot__a">運営: 福岡グロースパートナー ' + btn("about", "このアプリについて", "ab") + "</p></footer>";

  const ST = { ok: "計算できた", max: "多くても", zero: "0円", na: "金額は出せません" };
  const why = r => { const t = r.basis || r.note, k = t.indexOf("。") + 1; return k ? "<b>" + tx(t.slice(0, k)) + "</b>" + tx(t.slice(k)) : tx(t); }; // 1文目が結論
  function itemCard(r, idx, open) {
    const ok = r.status === "ok", k = !ok ? "na" : r.estimate === 0 ? "zero" : r.bound ? "max" : "ok";
    const more = [!ok && "聞くこと: " + r.ask, r.assume, "国のルール: " + r.ref].filter(Boolean);
    return '<article class="item"><div class="item__h">' + ico(r.type) + "<h3>" + ph(idx < 0 ? "この項目の|目安" : nameOf(idx)) + '</h3><span class="st st--' + k + '">' + ST[k] + "</span></div>" +
      '<div class="item__n"><span class="item__was">請求 <span class="num nw">' + yen(r.amount) + "円</span></span>" +
      (ok ? '<span class="item__now">' + (r.bound ? "多くても" : "目安") + ' <b class="num nw">' + yen(r.estimate) + "</b>円</span>" : "") + "</div>" +
      '<div class="mini mini--' + k + '"><i style="width:' + (ok ? r.estimate / r.amount * 100 : 0) + '%"></i></div><p class="item__why">' + why(r) + "</p>" +
      '<div class="item__b">' + '<button type="button" class="more" data-a="more" data-v="' + idx + '" aria-expanded="' + !!open + '"><span>' + (ok ? "国のルール" : "聞くこと") + "</span>" + ui("down") + "</button>" +
      (idx < 0 ? "" : btn("edit", ui("edit") + "<span>答えを直す</span>", "more", idx)) + "</div>" +
      (open ? '<div class="more__in">' + more.map(m => "<p>" + tx(m) + "</p>").join("") + "</div>" : "") + "</article>";
  }

  // ---------- 画面 ----------
  // ---------- 紫の画面の部品 ----------
  const kg = (face, cls) => '<svg' + (cls ? ' class="' + cls + '"' : "") + ' viewBox="0 0 200 240" aria-hidden="true"><use href="#kagi-' + face + '"/></svg>';
  const ki = id => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><use href="#k-' + id + '"/></svg>';
  const kbar = (title, right, x) => '<header class="k-bar"><button type="button" class="bk" data-a="back" aria-label="' + (x ? "やめる" : "もどる") + '">' + ki(x || "back") + "</button><span>" + title + "</span>" + (right || "") + "</header>";
  const ksafe = () => '<p class="k-safe">' + ki("lock") + one("写真は|外に|送りません") + "</p>";
  const kwait = t => '<div class="k-btn k-wait">' + one(t) + "</div>";
  const kfoot = () => foot().replace('class="foot"', 'class="k-foot"');
  const sels = (k, label) => {
    const d = S[k]; let o = "", m = '<option value="">月</option>';
    for (let y = TOP_YEAR[k]; y >= MIN_YEAR; y--) o += '<option value="' + y + '"' + (y === d.y ? " selected" : "") + ">" + y + "年</option>";
    for (let i = 1; i <= 12; i++) m += '<option value="' + i + '"' + (i === d.m ? " selected" : "") + ">" + i + "月</option>";
    return '<div class="k-sels"><select data-c="year" data-v="' + k + '" aria-label="' + label + 'の年">' + o + '</select><select data-c="month" data-v="' + k + '" aria-label="' + label + 'の月">' + m + "</select></div>";
  };
  // 年月を選んだ時は、選ぶ欄を作り直さず、この下の期間とボタンだけを書き換える(作り直すと iPhone で選ぶ窓がもう一度開く)
  const period = () => '<section class="k-card"><h3>入居した月</h3>' + sels("moveIn", "入居") + '</section><section class="k-card"><h3>退去する月(した月)</h3>' + sels("moveOut", "退去") + '</section><div id="lived">' + livedNote() + "</div>";
  const livedNote = () => (S.moveIn.m && S.moveOut.m && !whenOk() ? '<div class="k-err">' + err("退去の年月が、入居より前になっています") + "</div>" : "") +
    (whenOk() ? '<p class="k-span"><span>住んだ期間</span><b>' + span(Math.floor(lived() / 12), lived() % 12) + "</b></p>" : "");
  // 金額の幅。桁が多いほど字を小さくして、1行に収める
  const range = (lo, hi) => {
    const s = lo === hi ? [yen(hi)] : [yen(lo), yen(hi)], w = s.join("").replace(/,/g, "").length * .64 + (s.join("").match(/,/g) || []).length * .32 + s.length * .52 + (s.length > 1 ? .85 : 0);
    return '<p class="k-range" style="font-size:min(58px,calc((min(100vw,430px) - 48px)/' + w.toFixed(2) + '))">' + s.map(x => x + "<small>円</small>").join("<i>〜</i>") + "</p>";
  };
  // 結果の1項目。押すと金額がすぐ変わる
  function resultRow(row, i) {
    const r = row.calc, type = S.items[i].type, check = row.mode === "check" || row.open, open = !!V["open" + i];
    const norm = F.normalOf(type), causes = C.ITEMS[type].causes || {}, worn = Object.keys(causes).some(k => k !== norm && Object.prototype.hasOwnProperty.call(C.BURDEN_CAUSES, k));
    const on = row.mode === "fine" || S.items[i].cause === norm, words = type === "key" ? ["返した", "なくした"] : norm === "cleaned" ? ["そうじした", "汚した"] : ["古くなった", "傷つけた"];
    const money = check ? "0円〜" + yen(r.amount) + "円" : (r.bound && r.estimate ? "<small>多くても</small> " : "") + yen(r.estimate) + "円";
    const seg = (act, t, y) => '<button type="button"' + (y ? ' class="on"' : "") + ' data-a="' + act + '" data-v="' + i + '" aria-pressed="' + y + '" aria-label="' + esc(nameOf(i)) + "は" + t + '">' + t + "</button>";
    const right = check ? '<button type="button" class="k-fixb" data-a="edit" data-v="' + i + '">' + (row.open ? "答えを直す" : "くわしく答える") + "</button>"
      : norm && worn ? '<div class="k-seg">' + seg("norm", words[0], on) + seg("mine", words[1], !on) + "</div>" : '<button type="button" class="k-fixb" data-a="edit" data-v="' + i + '">答えを直す</button>';
    return '<article class="k-it' + (check ? " ck" : "") + '"><div class="k-l1"><b>' + ph(nameOf(i)) + '</b><span class="k-a">' + money + '</span></div><div class="k-l2"><span class="k-src">見積書 <span class="nw">' + yen(r.amount) + "円</span></span>" + right + "</div>" +
      '<button type="button" class="k-why" data-a="more" data-v="' + i + '" aria-expanded="' + open + '" aria-label="' + esc(nameOf(i)) + 'の理由"><span>理由</span>' + ui("down") + "</button>" +
      (open ? '<div class="k-whyin">' + (row.mode === "check" && F.CONTRACT[C.ITEMS[type].kind] && r.status === "ok" ? "<p><b>契約書に「借りた人が払う」と書いてあれば、払うことがあります。</b>書いていない時は、次のとおりです。</p>" : "") + "<p>" + why(r) + "</p>" + [r.status !== "ok" && r.ask && "聞くこと: " + r.ask, r.assume, "国のルール: " + r.ref].filter(Boolean).map(m => "<p>" + tx(m) + "</p>").join("") + (check || !(norm && worn) ? "" : btn("edit", "くわしく直す", "k-fixb", i)) + "</div>" : "") + "</article>";
  }

  const whenGo = () => {
    const both = S.moveIn.m && S.moveOut.m;
    return whenOk() ? btn("toPick", S.photo && S.items.length ? "結果を見る" : "次へ", "k-btn lime") : kwait(both ? "年月を|直してください" : !S.moveIn.m ? "入居した月を|選んでください" : "退去する月を|選んでください");
  };
  const VIEW = {
    home() {
      const n = S.items.length, began = n || S.moveIn.m;
      return '<div class="k-app k-s1"><div class="k-top">' + kg("normal") + "<span>タイキョン</span></div>" +
        '<h1 class="k-h1" tabindex="-1">' + ph("見積書を|写真に撮ると、") + "<br><u>" + ph("払う目安が|分かる。") + "</u></h1>" +
        '<div class="k-steps"><span>1 撮る</span><span>2 住んだ期間</span><span>3 結果</span></div>' +
        '<div class="k-hero"><div class="k-shutwrap"><button type="button" class="k-shut" data-a="shoot" aria-label="見積書の写真を撮る・選ぶ">' + ki("cam") + "</button>" + kg("normal", "k-peek") + "</div></div>" +
        '<p class="k-shutlb">' + ph("見積書を|撮る・選ぶ") + '</p><div class="k-pills"><span>無料</span><span>登録なし</span></div>' + ksafe() +
        (began ? '<div class="k-stack">' + btn("resume", "つづきから", "k-btn line") + "</div>" : "") + ZU.entry() +
        '<div class="k-ctr">' + btn("start", "手で入れる", "k-txt") + btn("guide", "早見表", "k-txt") + "</div>" +
        (began ? '<div class="k-ctr">' + btn("reset", ph(V.sure ? "もう一度押すと、|答えを消してはじめます" : "新しくはじめる"), "k-txt") + "</div>" : "") + kfoot() + "</div>";
    },

    when() {
      return '<div class="k-app">' + kbar("住んだ期間") + '<h1 class="k-q" tabindex="-1">' + ph("この部屋に、|いつから|いつまで|住みましたか?") + "</h1>" + period() +
        '<div class="k-qk">' + kg("normal") + "<p>" + ph("だいたいで大丈夫。|契約書に|書いてあります。") + '</p></div><div class="k-grow"></div><div class="k-fix v" id="whengo">' + whenGo() + "</div></div>";
    },

    pick() {
      const cnt = t => S.items.filter(i => i.type === t).length, n = S.items.length;
      return bar("見積書の項目", '<span class="bar__n nw">2 / 3</span>') + prog(30) + '<div class="body"><h1 class="h2" tabindex="-1">' + ph("見積書にある項目を、|ぜんぶ選ぶ") + '</h1><p class="lead">' + ph("名前が近いものを|選べば大丈夫です。") + "</p>" +
        F.GROUPS.map(g => '<h2 class="sec">' + esc(g[0]) + '</h2><div class="tiles">' + g[1].map(t => '<button type="button" class="tile" data-a="tile" data-v="' + t + '" aria-pressed="' + !!cnt(t) + '"><span class="tile__ck">' + ui("check") + "</span>" + ico(t) + "<span>" + ph(F.SHORT[t]) + (cnt(t) > 1 ? ' <span class="nw">×' + cnt(t) + "</span>" : "") + "</span></button>").join("") + "</div>").join("") + "</div>" +
        (n ? dock(V.err ? '<span role="alert">' + ph("項目は|" + MAX + "個までです") + "</span>" : '<span><b class="num nw">' + ko(n) + "</b>選んだ</span>", btn("toQ", blank() < 0 ? "結果を見る" : "次へ", "btn btn--pri")) : dock("", wait("1つ以上|選んでください")));
    },

    q(idx) {
      const item = S.items[idx], st = F.steps(item, S), n = S.items.length;
      let asked = st.asked, now = st.done ? null : asked[asked.length - 1];
      if (V.edit && asked.includes(V.edit)) { now = V.edit; asked = asked.slice(0, asked.indexOf(now) + 1); }
      V.now = now;
      const rows = asked.filter(q => q !== now).map(q => '<div class="q q--done"><span class="q__ck">' + ui("check") + '</span><span class="q__k">' + label(q, item) + '</span><span class="q__v">' + answer(q, item) + '</span><button type="button" class="q__edit" data-a="fix" data-v="' + q + '" aria-label="' + label(q, item) + 'を直す">直す</button></div>').join("");
      const bad = now ? "" : problem(item), nx = blank();
      const end = now ? "" : (bad ? err(bad) : itemCard(calcOf([item]).items[0], -1, V.open)) +
        err(V.full) + '<div class="center">' + btn("again", ui("plus") + "<span>" + ph(flat(F.SHORT[item.type]) + "を|もう1つ足す") + "</span>", "link") + btn("drop", ph(V.sure ? "もう一度押すと|消えます" : "この項目を消す"), "link link--quiet") + "</div>";
      const d = now ? (isInput(now, item) ? "" : dock("", wait("1つ選ぶと|進みます")))
        : bad ? dock("", wait("上の答えを|直してください"))
        : dock("", nx < 0 ? btn("toResult", "結果を見る", "btn btn--pri") : btn("nextQ", '<span><span class="btn__s">次へ</span> ' + esc(nameOf(nx)) + "</span>", "btn btn--pri", nx));
      return bar(ico(item.type) + '<h1 class="bar__h" tabindex="-1">' + ph(nameOf(idx)) + "</h1>", '<span class="bar__n nw">' + (idx + 1) + " / " + n + "</span>") + prog(35 + 60 * (idx + (now ? .3 : 1)) / n) +
        '<div class="body body--q">' + rows + (now ? ask(now, item) + '<div class="k-talk">' + kg("normal") + "<p>" + (now === "amount" ? ph("見積書の数字を、|そのまま|入れてください。") : (F.question(now, item).opts || []).some(o => o[0] === "unknown") ? ph("迷ったら|「わからない」で|大丈夫です。") : ph("いちばん近いものを|選んでください。")) + "</p></div>" : "") + end + "</div>" + d;
    },

    result() {
      const bads = S.items.map(i => done(i) ? problem(i) : ""), bi = bads.findIndex(Boolean);
      if (bi >= 0) return bar("結果") + '<div class="body"><h1 class="h2" tabindex="-1">' + ph("答えに、|直す所があります") + '</h1><p class="lead">' + ph(nameOf(bi)) + "</p>" + err(bads[bi]) + "</div>" + dock("", btn("edit", "答えを直す", "btn btn--pri", bi));
      const Q = F.quick(S), r = Q.result, isCheck = x => x.mode === "check" || !!x.open;
      const list = want => Q.rows.map((x, i) => isCheck(x) === want ? resultRow(x, i) : "").join("");
      const sure = Q.rows.length - Q.checks, wide = Q.rows.filter(isCheck).reduce((n, x) => n + x.calc.amount, 0), cons = [...new Set(F.byContract(S.items).map(i => flat(F.SHORT[i.type])))], asks = cons.length;
      const exp = Q.checks ? "「確認が必要」の" + ko(Q.checks) + "を|払うかどうかで、|この幅になります。" : Q.low !== Q.high ? "「多くても」の項目が|あるので、|幅になります。" : Q.assumed ? "傷つけた物が|あれば、|下で選ぶと|金額が変わります。" : "答えた内容で|計算しました。";
      const contract = asks ? '<section class="k-ask"><h2>' + ph("契約書に、|" + cons.map((t, k) => t + (k < cons.length - 1 ? "・" : "")).join("|") + "を|「借りた人が払う」と|書いてありますか?") + '</h2><div class="k-seg k-seg3">' +
        [["no", asks > 1 ? "どれもない" : "ない"], ["yes", "ある"], ["unknown", "わからない"]].map(o => '<button type="button"' + (S.contract === o[0] ? ' class="on"' : "") + ' data-a="contract" data-v="' + o[0] + '" aria-pressed="' + (S.contract === o[0]) + '">' + o[1] + "</button>").join("") + "</div>" +
        (S.contract === "yes" ? '<p class="k-lead">' + ph("金額や範囲が|はっきり書いてあるかで|変わります。|下の「くわしく答える」で|入れてください。") + "</p>" : S.contract === "unknown" ? '<p class="k-lead">' + ph("契約書の|「特約」の所を|見てください。") + "</p>" : "") + "</section>" : "";
      return '<div class="k-app">' + kbar("結果", '<button type="button" class="k-per" data-a="period" aria-label="住んだ期間を変える"><span>住んだ期間 ' + r.monthsLabel + "</span></button>") +
        '<h1 class="k-cond" tabindex="-1"><span>' + ph(Q.assumed ? "ふつうに|住んでいた場合の|目安" : "払う金額の|目安") + "</span><em>参考試算額</em></h1>" + range(Q.low, Q.high) + (Q.fine ? '<p class="k-exp k-pre"><b>' + ph("まだ答えていない" + ko(Q.fine) + "は、|「ふつうに住んだ」と|仮に置いて計算") + "</b></p>" : "") + '<p class="k-exp">' + ph(exp) + "</p>" +
        '<p class="k-cmp"><span>見積書の合計 <span class="nw">(' + Q.rows.length + "項目・" + (S.tax === "ex" ? "税込みに直した額" : "税込み") + ")</span></span><b>" + yen(Q.billed) + "円</b></p>" +
        (Q.checks ? '<div class="k-plus">' + kg("worry") + "<div><b>確認が必要 " + ko(Q.checks) + "</b><span>" + ph("契約書や内訳で|変わります。") + '</span></div><span class="k-amt">' + yen(wide) + "円</span></div>"
          : Q.fine ? '<div class="k-plus">' + kg("normal") + "<div><b>" + ph("まだ、|仮の目安です") + "</b><span>" + ph("自分で傷つけた物が|ないか、|下で確かめてください。") + "</span></div></div>"
          : '<div class="k-plus">' + kg("happy") + "<div><b>" + ph("全部の項目の|目安が出ました") + "</b><span>" + ph("下の文で、|管理会社に|理由を聞けます。") + "</span></div></div>") +
        '<main class="k-sheet">' + contract + (sure ? "<h2><span>目安が出た物 " + ko(sure) + "</span><small>押すと金額が変わります</small></h2>" + '<p class="k-lead">' + ph("ふつうに使って|古くなった分は|「古くなった」。|自分でつけた|傷や汚れは|「傷つけた」を|選びます。") + "</p>" + list(false) + (Q.fine ? '<div class="k-stack">' + btn("allNorm", "ほかに傷・汚れ・無くした物はない", "k-btn line") + "</div>" : "") : "") +
        (Q.checks ? '<h2 class="' + (sure ? "k-sec" : "") + '">確認が必要 ' + ko(Q.checks) + '</h2><p class="k-lead">' + ph("契約書や内訳を|見ないと|決まりません。|上の目安には、|幅として入れています。") + "</p>" + list(true) : "") +
        '<div class="k-ctr">' + btn("pick", "項目を足す・へらす", "k-txt") + "</div>" +
        '<h2 class="k-sec">次にすること</h2><p class="k-lead">' + ph("下のボタンで|文をコピーして、|管理会社への|メールやLINEに|そのまま貼れます。") + "</p>" +
        (V.full ? '<textarea class="letter" readonly rows="12" aria-label="問い合わせ文">' + esc(C.inquiryText(r)) + "</textarea>" : "") + '<button type="button" class="more" data-a="full" aria-expanded="' + !!V.full + '"><span>' + (V.full ? "とじる" : "全文を見る") + "</span>" + ui("down") + "</button>" +
        '<div class="say"><p class="say__k">立会いで言う一言</p><p class="say__v">「' + tx(F.PHRASES[0]) + "」</p></div>" +
        btn("toShare", act("img", "結果を|画像で送る", "家族や友だちに相談するとき。|金額はかくせます"), "act") + btn("guide", act("book", "早見表を見る", "払う・払わないと、|立会いの日にすること"), "act") +
        '<a class="act" href="tel:188">' + act("tel", "こまったら|188に電話", "消費者ホットライン|(局番なし)") + "</a>" +
        '<p class="k-law">' + ph("国のガイドラインを|もとにした目安です。|金額を決めるもの|ではありません。|最後は|契約の内容と|部屋の状態で|決まります。") + "</p>" + kfoot() + "</main>" +
        '<div class="k-fix w">' + btn("copy", V.copied ? ki("ok") + "<span>コピーしました</span>" : one("管理会社に聞く文を|コピー"), "k-btn ink") + "</div></div>";
    },

    share() {
      return bar('<h1 class="bar__h" tabindex="-1">結果の画像</h1>') + '<div class="body body--r"><div class="pic" id="shot"></div>' +
        '<button type="button" class="toggle" data-a="hide" aria-pressed="' + hide + '">' + ui("lock") + "<span>金額をかくす</span><i></i></button>" +
        '<p class="note note--end">' + ph("ボタンが動かないときは、|上の画像を長押しすると|保存できます。") + "</p></div>" + dock("", btn("send", ui("share") + "<span>画像を保存・送る</span>", "btn btn--pri"));
    },

    guide() {
      const side = (k, title, table) => '<section class="group group--' + k + '"><h2 class="group__h"><i></i><span>' + ph(title) + "</span></h2>" + table.map((g, gi) => '<h3 class="group__s">' + esc(flat(g[0])) + "</h3>" + g[1].map((x, i) => {
        const id = k + gi + "-" + i;
        return '<button type="button" class="row" data-a="row" data-v="' + id + '" aria-expanded="' + !!V[id] + '">' + ico(pic(x[0])) + "<span>" + tx(x[0]) + "</span>" + ui("down") + "</button>" + (V[id] ? '<p class="row__why">' + tx(x[1]) + "</p>" : "");
      }).join("")).join("") + "</section>";
      return bar("退去の前に見る") + '<div class="body"><h1 class="h2" tabindex="-1">' + ph("払う・払わないの|早見表") + '</h1><p class="lead">' + ph("押すと理由が開きます。|契約書の書き方で|変わることもあります。") + "</p>" +
        side("no", "払わなくてよい|ことが多い", F.TABLE.owner) + side("yes", "払うことが|多い", F.TABLE.tenant) +
        '<h2 class="sec">やること</h2><section class="todo">' + F.CHECKLIST.map((g, gi) => '<div class="todo__g"><h3 class="todo__k">' + esc(g[0]) + "</h3>" + g[1].map((x, i) => '<button type="button" class="todo__i" role="checkbox" data-a="todo" data-v="' + gi + "-" + i + '" aria-checked="' + !!S.todo[gi + "-" + i] + '"><i>' + ui("check") + "</i><span>" + tx(x) + "</span></button>").join("") + "</div>").join("") + "</section>" +
        '<h2 class="sec">立会いで使える一言</h2>' + F.PHRASES.map(p => '<div class="say"><p class="say__v">「' + tx(p) + "」</p></div>").join("") + foot() + "</div>" +
        dock("", btn(S.items.length ? "resume" : "start", one("見積書を|チェックする"), "btn btn--pri"));
    },
    about() {
      const sec = (h, ...ps) => '<h2 class="sec">' + h + '</h2><section class="todo about">' + ps.map(p => "<p>" + p + "</p>").join("") + "</section>";
      const link = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + "</a>";
      return bar("このアプリについて") + '<div class="body"><h1 class="h2" tabindex="-1">タイキョン</h1><p class="lead">' + ph("退去費用の見積書を見て、|払う目安を計算します。") + "</p>" +
        sec("運営", "福岡グロースパートナー", '<span class="foot__a">' + link("https://www.instagram.com/taikyo_mae_check/", "Instagram(退去まえチェック)") + "</span>") +
        sec("計算のもと", tx("国土交通省「原状回復をめぐるトラブルとガイドライン(再改訂版)」・民法621条"), ph("金額は|目安です。|最後は、|契約の内容と|部屋の状態で|決まります。")) +
        sec("写真と入れた内容", ph("このスマホの中だけで|使います。|どこにも|送りません。")) +
        sec("ソフトの使用条件", '<span class="foot__a">' + link("licenses.txt", "使用条件を見る") + "</span>") + "</div>";
    },
  };

  // 早見表の行の絵。言葉から選ぶ
  const PIC = [[/消毒/, "disinfect"], [/ワックス/, "wax"], [/エアコン/, "acClean"], [/冷蔵庫/, "fridge"], [/日焼け|色落ち/, "sunfade"], [/へこみ/, "dent"], [/画びょう|くぎ|ポスター|照明/, "pin"], [/カギ/, "key"], [/タバコ/, "smoke"], [/ひっかき/, "box"], [/ペット/, "pet"], [/クリーニング/, "cleaning"], [/たたみ/, "tatami"], [/カビ|油|シミ|水あか/, "mold"], [/おふろ/, "bath"], [/設備/, "equip"], [/網戸|ガラス/, "fusuma"], [/落書き/, "cross"]];
  const pic = t => (PIC.find(p => p[0].test(t)) || [0, "other"])[1];

  // ---------- 質問 ----------
  const building = i => C.ITEMS[i.type].kind === "building";
  const label = (q, i) => ({ amount: "金額", cause: i.type === "cleaning" ? "そうじ" : i.type === "key" ? "カギ" : "原因", clause: "特約", kind: "割引", work: "工事", spread: "広がり", scope: "自分の分", structure: "つくり", age: building(i) ? "築年数" : "新しさ" }[q]);
  const valueOf = (q, i) => q === "clause" ? S.cleaningClause : q === "structure" ? S.structure : i[FIELD[q]];
  function put(q, v, i) { if (q === "clause") F.setClause(S, v); else if (q === "structure") S.structure = v; else i[FIELD[q]] = v; }
  function answer(q, i) {
    if (q === "amount") return '<span class="num nw">' + yen(C.intIn(i.amount, 1, 1e7, "金額")) + "円</span>" + (S.tax === "ex" ? '<span class="nw">(税抜き)</span>' : "");
    if (q === "scope" && i.scopeMode === "count") return tx(i.scopeTotal + i.scopeUnit) + "のうち" + tx(i.scopeMine + i.scopeUnit);
    if (q === "scope" && i.scopeMode === "money") return '<span class="num nw">' + yen(C.intIn(i.scopeAmount, 1, 1e7, "金額")) + "円</span>の分";
    if (q === "age" && i.ageMode === "known") return tx(span(+i.ageYears || 0, +i.ageMonths || 0));
    const o = F.question(q, i).opts.find(x => x[0] === valueOf(q, i));
    return o ? ph(o[1]) : "";
  }
  // 数字も入れてもらう選択肢と、その入力欄
  const SUB = { count: ["scopeTotal", "scopeMine"], money: ["scopeAmount"], known: ["ageYears", "ageMonths"] };
  const picked = (q, i) => V.mode || (V.edit === q || SUB[valueOf(q, i)] ? valueOf(q, i) : "");
  const isInput = (q, i) => q === "amount" || !!SUB[picked(q, i)];
  const draft = (k, i) => V.d && k in V.d ? V.d[k] : i[k] == null ? "" : i[k];
  const field = (k, unit, i, name, big) => '<label class="fld' + (big ? " fld--big" : "") + '"><input class="num" inputmode="' + (SUB.count.includes(k) ? "decimal" : "numeric") + '" autocomplete="off" maxlength="12" data-f="' + k + '" value="' + esc(draft(k, i)) + '" aria-label="' + esc(name) + '"><span>' + esc(unit) + "</span></label>";
  const seg = (a, name, list, on) => '<div class="seg" role="group" aria-label="' + name + '">' + list.map(x => '<button type="button" data-a="' + a + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === on) + '">' + x[1] + "</button>").join("") + "</div>";
  function ask(q, i) {
    const Q = F.question(q, i), p = picked(q, i), go = err(V.err) + '<div class="q__go">' + btn("commit", "決める", "btn btn--pri") + "</div>";
    let b;
    if (q === "amount") b = field("amount", "円", i, "見積書の金額", true) + seg("tax", "税の書き方", [["in", "税込み"], ["ex", "税抜き"]], S.tax === "ex" ? "ex" : "in") + go;
    else b = '<div class="opts">' + Q.opts.map(o => {
      const on = p === o[0], u = draft("scopeUnit", i) || (Q.units && Q.units[0]);
      let sub = "";
      if (on && o[0] === "count") sub = '<div class="sub-in">' + (Q.units.length > 1 ? seg("unit", "数え方", Q.units.map(x => [x, x]), u) : "") + '<div class="ln"><span>ぜんぶで</span>' + field("scopeTotal", u, i, "ぜんぶの数") + '</div><div class="ln"><span>自分の分</span>' + field("scopeMine", u, i, "自分の分の数") + "</div>" + go + "</div>";
      if (on && o[0] === "money") sub = '<div class="sub-in"><div class="ln"><span>自分の分</span>' + field("scopeAmount", "円", i, "自分の分の金額") + "</div>" + go + "</div>";
      if (on && o[0] === "known") sub = '<div class="sub-in"><p class="sub-in__k">' + ph(building(i) ? "建ってから|退去まで" : "新しくしてから|退去まで") + '</p><div class="ln">' + field("ageYears", "年", i, "年") + field("ageMonths", "か月", i, "か月") + "</div>" + go + "</div>";
      return '<button type="button" class="opt" data-a="opt" data-v="' + o[0] + '" aria-pressed="' + on + '"><span class="opt__r"></span><span>' + ph(o[1]) + (o[2] ? "<small>" + tx(o[2]) + "</small>" : "") + "</span></button>" + sub;
    }).join("") + "</div>";
    return '<section class="q q--now" id="now"><h2 class="q__t" tabindex="-1">' + ph(Q.title) + "</h2>" + (Q.help ? '<p class="tip"><span>' + tx(Q.help) + "</span></p>" : "") + b + "</section>";
  }

  function check(q, m, i, d) { // 入れた数を確かめて、そろえた形で返す
    const bad = t => { throw new C.InputError(t); };
    if (q === "amount") {
      const a = C.intIn(d("amount"), 1, 1e7, "金額");
      return { amount: String(a === null ? bad("金額を入れてください") : a) };
    }
    if (m === "money") {
      const a = C.intIn(d("scopeAmount"), 1, 1e7, "自分の分の金額");
      if (a === null) bad("自分の分の金額を入れてください");
      if (a > C.intIn(i.amount, 1, 1e7, "金額")) bad("見積書の金額より大きくなっています");
      return { scopeAmount: String(a) };
    }
    if (m === "count") {
      const a = C.countIn(d("scopeTotal"), "ぜんぶの数"), b = C.countIn(d("scopeMine"), "自分の分の数");
      if (a === null || b === null) bad("ぜんぶの数と、自分の分の数を入れてください");
      if (b > a) bad("自分の分の数が、ぜんぶの数より大きくなっています");
      return { scopeTotal: String(a / 100), scopeMine: String(b / 100), scopeUnit: d("scopeUnit") || F.UNITS[i.type][0] };
    }
    const y = C.intIn(d("ageYears"), 0, 100, "年"), mo = C.intIn(d("ageMonths"), 0, 11, "か月");
    if (y === null && mo === null) bad("年数を入れてください");
    return { ageYears: String(y || 0), ageMonths: String(mo || 0) };
  }
  function commit() {
    const i = S.items[here().i], q = V.now, m = picked(q, i);
    try {
      const v = check(q, m, i, k => draft(k, i)), t = Object.assign({}, i, v);
      if (q !== "amount") t[FIELD[q]] = m;
      if (q === "age") { const p = problem(t); if (p) throw new C.InputError(p); } // 築年数と住んだ期間の食い違いは、その場で伝える
      Object.assign(i, t); save(); // 次の画面へ進む前に残す(ここで閉じても消えないように)
    } catch (e) {
      if (!(e instanceof C.InputError)) throw e;
      V.err = e.message; draw();
      const f = app.querySelector("#now input"); if (f) f.focus();
      return;
    }
    if (q === "amount" && V.edit !== "amount") return toNext(); // 金額がそろったら、すぐ結果へ
    advance();
  }
  function advance() { V = {}; save(); draw(); toNow(); }
  function toNow() {
    const el = document.getElementById("now") || app.querySelector(".body--q > .item, .body--q > .err");
    if (!el) return;
    const t = el.querySelector(".q__t"); if (t) t.focus({ preventScroll: true });
    scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + scrollY - 130), behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
  }

  // ---------- 結果の画像 1080x1350 ----------
  const marks = {};
  function mark(face) { // 送る画像に入れる、かぎの絵(顔は結果の画面とそろえる)
    if (marks[face]) return marks[face];
    const el = id => document.getElementById(id), css = [...document.querySelectorAll("svg style")].map(x => x.textContent).join("");
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="400" height="480" viewBox="0 0 200 240"><style>' + css + "</style><defs>" + new XMLSerializer().serializeToString(el("kagi-body")) + "</defs>" + el("kagi-" + face).innerHTML + "</svg>";
    return (marks[face] = new Promise(ok => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); }));
  }
  async function picture() {
    const Q = F.quick(S), r = Q.result, im = await mark(Q.checks ? "worry" : Q.fine ? "normal" : "happy");
    const cv = document.createElement("canvas"); cv.width = 1080; cv.height = 1350;
    const c = cv.getContext("2d"), css = getComputedStyle(document.documentElement), col = k => css.getPropertyValue(k).trim(), fam = getComputedStyle(document.body).fontFamily;
    const text = (s, x, y, size, w, fill, o) => { // o.max をこえるときは小さくして収める
      o = o || {}; c.fillStyle = fill; c.textAlign = o.right ? "right" : "left";
      do { c.font = w + " " + size + "px " + fam; size -= 2; } while (o.max && size > 20 && c.measureText(s).width > o.max);
      c.fillText(s, x, y); return c.measureText(s).width;
    };
    const box = (x, y, w, h, rad, fill) => { rad = Math.min(rad, w / 2, h / 2); c.fillStyle = fill; c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad); c.fill(); };
    const barAt = (y, p, fill) => { box(116, y, 848, 40, 20, col("--mute")); if (p > 0) box(116, y, Math.max(40, 848 * p), 40, 20, fill); };
    const ink = col("--ink"), sub = col("--sub"), pri = col("--vio-d"), pct = v => { const n = Q.billed ? v / Q.billed * 100 : 0; return n > 0 && n < 1 ? "1%未満" : Math.round(n) + "%"; };
    c.fillStyle = col("--vio"); c.fillRect(0, 0, 1080, 1350);
    if (im) c.drawImage(im, 790, 151, 220, 264);
    text("タイキョン|退去費用をパッと確認", 64, 122, 38, 800, "#fff");
    text("退去の見積書、", 64, 250, 78, 800, "#fff"); text("チェックしてみた。", 64, 352, 78, 800, "#fff");
    box(64, 412, 952, 668, 48, "#fff");
    text("見積書の合計", 116, 510, 38, 700, sub);
    if (!hide) text(yen(Q.billed) + "円", 964, 512, 56, 700, ink, { right: 1, max: 420 });
    barAt(540, 1, "#B9AFE0");
    text(Q.assumed ? "ふつうに住んでいた場合の目安" : "払う金額の目安", 116, 662, 44, 800, ink);
    const f = hide ? pct : v => yen(v) + "円";
    if (hide) text("見積書の", 116, 730, 40, 700, sub);
    text(Q.low === Q.high ? f(Q.high) : f(Q.low) + "〜" + f(Q.high), 116, 840, 128, 800, pri, { max: 848 });
    barAt(882, Q.billed ? Q.high / Q.billed : 0, col("--key"));
    c.fillStyle = col("--line"); c.fillRect(116, 954, 848, 3);
    text("住んだ期間", 116, 1034, 40, 700, ink);
    text(r.monthsLabel, 964, 1036, 60, 800, ink, { right: 1, max: 560 });
    const memo = ["国のガイドラインをもとにした目安です。", "決まった金額ではありません。"].concat(Q.fine ? "答えていない項目は、ふつうに住んだと仮に置いた額です。" : []);
    memo.forEach((s, k) => text(s, 64, (Q.fine ? 1136 : 1150) + k * (Q.fine ? 48 : 56), Q.fine ? 34 : 40, 700, "#fff", { max: 952 }));
    text("@taikyo_mae_check のリンクから無料", 64, Q.fine ? 1300 : 1280, 40, 700, "#fff", { max: 952 });
    return cv;
  }
  let blob = null, drawNo = 0;
  async function shot() {
    const no = ++drawNo; blob = null;
    const cv = await picture(), el = document.getElementById("shot");
    if (no !== drawNo || !el) return;
    el.innerHTML = '<img alt="結果の画像" width="1080" height="1350" src="' + cv.toDataURL("image/png") + '">';
    cv.toBlob(b => { if (no === drawNo) blob = b; }, "image/png"); // 押した直後に送れるよう、先に作っておく
  }
  async function send() {
    if (!blob) return;
    const file = typeof File === "function" ? new File([blob], "taikyo-check.png", { type: "image/png" }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    const a = document.createElement("a"), u = URL.createObjectURL(blob);
    a.href = u; a.download = "taikyo-check.png"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 4000);
  }

  async function copyText(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
      const t = document.createElement("textarea");
      t.value = text; t.readOnly = true; t.style.cssText = "position:fixed;top:0;left:0;opacity:0"; document.body.append(t); t.select(); t.setSelectionRange(0, 99999);
      try { ok = document.execCommand("copy"); } catch (x) { /* 下で全文を開く */ }
      t.remove();
    }
    return ok;
  }
  async function copy() {
    const ok = await copyText(C.inquiryText(F.quick(S).result));
    if (here().s !== "result") return;
    const v = V;
    if (ok) { v.copied = true; draw(); setTimeout(() => { if (V === v) { v.copied = false; draw(); } }, 2500); }
    else { v.full = true; draw(); const t = app.querySelector("textarea.letter"); t.scrollIntoView({ block: "center" }); t.focus(); t.select(); }
  }

  // ---------- 押したとき ----------
  const flip = k => { V[k] = !V[k]; draw(); };
  const toNext = () => { const n = blank(); if (n < 0) go("result"); else go("q", n); };
  const ACT = {
    back() { if (depth() > 0) history.back(); else go(parent(here().s), 0, true); },
    start() { S.photo = false; save(); go(whenOk() ? "pick" : "when"); },
    resume() { if (!whenOk()) go("when"); else if (!S.items.length) go("pick"); else toNext(); },
    reset() { if (!V.sure) return flip("sure"); S = Object.assign(fresh(), { todo: S.todo }); stash = {}; save(); go("when"); },
    guide() { go("guide"); }, about() { go("about"); },
    toPick() { if (S.photo && S.items.length) toNext(); else go("pick"); },
    pick() { go("pick"); }, period() { go("when"); },
    tile(t) {
      const mine = S.items.filter(i => i.type === t);
      V.err = "";
      if (mine.length) { stash[t] = mine; S.items = S.items.filter(i => i.type !== t); }
      else {
        const add = stash[t] || [{ type: t }]; // 押し直したら、前の答えを戻す
        if (S.items.length + add.length > MAX) V.err = FULL; else S.items = S.items.concat(add);
      }
      save(); draw();
    },
    toQ: toNext, nextQ(v) { go("q", +v); }, edit(v) { go("q", +v); }, toResult() { go("result"); },
    contract(v) { F.setContract(S, v); save(); draw(); },
    allNorm() { F.quick(S).rows.forEach((x, k) => { if (x.mode === "fine") S.items[k].cause = F.normalOf(S.items[k].type); }); save(); draw(); },
    norm(v) { S.items[v].cause = F.normalOf(S.items[v].type); save(); draw(); },
    mine(v) { // 「自分が傷めた」。理由が1つに決まる項目は、次の問いから始める
      const i = S.items[v], b = Object.keys(C.ITEMS[i.type].causes || {}).filter(k => Object.prototype.hasOwnProperty.call(C.BURDEN_CAUSES, k));
      if (b.length === 1 && i.cause !== b[0]) { i.cause = b[0]; save(); }
      go("q", +v);
    },
    fix(q) { V = { edit: q }; draw(); toNow(); },
    opt(v) {
      const i = S.items[here().i], q = V.now;
      if (!SUB[v]) { put(q, v, i); return advance(); }
      V = { edit: V.edit, mode: v, d: V.d }; draw();
      const f = app.querySelector("#now .sub-in input"); if (f) f.focus();
    },
    unit(u) { V.d = Object.assign({}, V.d, { scopeUnit: u }); draw(); },
    tax(v) { S.tax = v; save(); draw(); },
    commit,
    again() { const i = here().i; if (S.items.length >= MAX) { V.full = FULL; return draw(); } S.items.splice(i + 1, 0, { type: S.items[i].type }); save(); go("q", i + 1); },
    drop() { if (!V.sure) return flip("sure"); S.items.splice(here().i, 1); save(); go("pick", 0, true); },
    more(v) { flip(+v < 0 ? "open" : "open" + v); }, row: flip, full() { flip("full"); },
    todo(v) { S.todo[v] = !S.todo[v]; save(); draw(); },
    copy, toShare() { go("share"); }, hide() { hide = !hide; draw(); }, send,
  };
  const SH = TaikyoShoot.make({ kg, ki, kbar, ksafe, kwait, period, whenOk, C, F, ph, tx, ui, ico, btn, bar, dock, err, esc, yen, flat, go, draw, here, app, own, ko, MAX,
    // 前の答え(金額だけでも)があるか。same は「この写真から入れたまま、まだ何も答えていない」時の中身
    answered: same => S.items.some(i => i.amount || i.cause || i.scopeMode || i.ageMode) && JSON.stringify(S.items) !== same,
    use(items, tax) { S.items = items; S.tax = tax; S.photo = true; stash = {}; save(); if (whenOk()) toNext(); else go("when"); },
  });
  Object.assign(VIEW, SH.VIEW); Object.assign(ACT, SH.ACT); Object.assign(PARENT, SH.PARENT);
  const ZU = TaikyoZukan.make({ kg, ki, kbar, ph, ui, btn, esc, go, draw, here, copyText, back: () => ACT.back() });
  Object.assign(VIEW, ZU.VIEW); Object.assign(ACT, ZU.ACT); Object.assign(PARENT, ZU.PARENT);

  app.addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (b && own(ACT, b.dataset.a)) ACT[b.dataset.a](b.dataset.v); });
  app.addEventListener("change", e => { const c = e.target.dataset.c, d = S[e.target.dataset.v]; if (c === "year") d.y = +e.target.value; else if (c === "month") d.m = +e.target.value || null; else return;
    save();
    [["lived", livedNote], ["whengo", whenGo]].forEach(([id, f]) => { const x = document.getElementById(id); if (x) x.innerHTML = f(); });
  });
  app.addEventListener("input", e => { const f = e.target.dataset.f; if (f) V.d = Object.assign({}, V.d, { [f]: e.target.value }); });
  app.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing && e.target.dataset.f) { e.preventDefault(); commit(); } });

  let last = "";
  function draw(top) {
    const h = here(), f = document.activeElement, keep = f && f.dataset && f.dataset.a ? f.dataset : null; // 選ぶ欄には当て直さない(iPhone で窓が開く)
    const k = keep && [keep.a, keep.v];
    app.innerHTML = VIEW[h.s](h.i);
    document.body.classList.toggle("hand", !app.querySelector(".k-app"));
    const key = h.s + h.i + (V.now || "");
    app.classList.toggle("still", last === key); last = key; // 同じ問いを描き直すだけのときは、入場の動きをしない
    if (h.s === "share") shot();
    if (top) { scrollTo(0, 0); const t = app.querySelector("h1"); if (t) t.focus({ preventScroll: true }); }
    else if (k) { const el = [...app.querySelectorAll("[data-a]")].find(x => x.dataset.a === k[0] && x.dataset.v === k[1]); if (el) el.focus({ preventScroll: true }); }
  }
  if (!history.state || typeof history.state.s !== "string" || !own(VIEW, history.state.s)) history.replaceState({ s: "home", i: 0, n: 0 }, "");
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  draw(true);
  // 初めて開いた時だけ、読み取りを速くする印(sw.js)を付けるために1回開き直す。何か触った後・途中の人は開き直さない
  let touched = false; ["pointerdown", "keydown"].forEach(t => addEventListener(t, () => { touched = true; }, { once: true, capture: true }));
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (self.crossOriginIsolated || /^Apple/.test(navigator.vendor || "") || touched || depth() || S.items.length || S.moveIn.m) return;
    try { if (sessionStorage.getItem("taikyo-again")) return; sessionStorage.setItem("taikyo-again", "1"); } catch (e) { return; }
    location.reload();
  });
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => { /* 保存できなくても使える */ }));
})();
