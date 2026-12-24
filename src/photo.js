// 写真から読んだ「文字と枠」を、見積書の明細に組み立てる。文字の読み取りそのものは ocr.js。
// 決まり: 金額を推測で埋めない。確かめられない行は check を立てて、本人に見てもらう。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaikyoPhoto = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- 文字をそろえる ----------
  // 読み取りの部品は中国の字に寄ることがあるので、日本の字に戻す
  const HAN = {};
  "贴貼 贵貴 费費 计計 额額 数数 单単 單単 价価 價価 项項 项項 税税 消消 间間 関関 关関 閣関 關関 属関 国国 國国 扫掃 播掃 清清 换換 换換 换換 张張 廊廊 门門 处処 處処 叠畳 疊畳 毁毀 坏壊 环環 复復 恢回 设設 备備 级級 详詳 细細 别別 洁潔 诸諸 经経 經経 净浄 淨浄 场場 台台 档檔 气気 氣気 贮貯 搬搬 运運 养養 旗施 冈岡 涂塗 补補 灭天 樘棟 污汚 内内 参参 锁鎖 键鍵 键鍵 钥鑰 厨厨 盖蓋 镜鏡 灯灯 电電 机機 实実 對対 对対 见見 积積 書書 书書 总総 總総 请請 预預 数数 敷敷 贷貸 赁賃 违違 约約 剂剤 剥剥 墙壁 漢項 兩両 两両 围囲 厅庁 广広 缮繕 缝縫 损損 伤傷 样様 發発 发発 强張 封替 管替 银替 警替 针計 針計 负負 层扇 赞替".split(" ").forEach(p => { const c = Array.from(p); if (c[0] !== c[1]) HAN[c[0]] = c[1]; });
  const nfkc = s => String(s).normalize("NFKC");
  function fold(s) {
    s = nfkc(s).replace(/[\s·・,、。.，:：;"“”'‘’*※]/g, "").replace(/./gu, c => HAN[c] || c);
    return s.replace(/([ァ-ヶー])[口囗]|[口囗](?=[ァ-ヶー])/g, (m, a) => (a || "") + "ロ").replace(/([ァ-ヶ])[一\-—]/g, "$1ー").replace(/力(?=[ァ-ヶー])/g, "カ").replace(/二(?=[ァ-ヶー])/g, "ニ").replace(/工(?=[ァ-ヶー])/g, "エ");
  }

  // ---------- 数を読む ----------
  const LOOK = { O: 0, o: 0, D: 0, Q: 0, l: 1, I: 1, "|": 1, i: 1, B: 8, S: 5, s: 5, Z: 2, z: 2, G: 6, b: 6, q: 9, g: 9 };
  // 返す物: {v, money, fixed} または null。「1.500」は 1,500(読み取りは「,」を「.」と読むことが多い)
  function number(raw) {
    let t = nfkc(raw).replace(/\s/g, "").replace(/[。、，]/g, ","), neg = false, yenMark = false, fixed = false;
    if (/^[▲△\-−(]/.test(t) && /\d/.test(t)) { neg = true; t = t.replace(/^[▲△\-−(]+/, "").replace(/\)$/, ""); }
    if (/^[¥￥\\]/.test(t)) { yenMark = true; t = t.slice(1); }
    if (/^[▲△\-−]/.test(t)) { neg = true; t = t.slice(1); }
    if (/(円|\.-|,-|-|也)$/.test(t)) { yenMark = yenMark || /円$|-$/.test(t); t = t.replace(/(円|[.,]?-|也)+$/, ""); }
    t = t.replace(/[,.]+$/, "");
    if (!/\d/.test(t) || t.length > 12) return null;
    if (/[^\d.,]/.test(t)) {
      const d = t.replace(/[^\d]/g, "").length;
      if (d * 2 < t.replace(/[.,]/g, "").length || /[^\d.,OoDQlI|iBSsZzGbqg]/.test(t)) return null;
      t = t.replace(/[^\d.,]/g, c => LOOK[c]); fixed = true;
    }
    let v, sep = false;
    if (/^\d{1,3}([.,]\d{3})+$/.test(t)) { v = +t.replace(/[.,]/g, ""); sep = true; }
    else if (/^\d+$/.test(t)) v = +t;
    else if (/^\d{1,4}\.\d{1,2}$/.test(t)) return { v: +t, money: false, dec: true, fixed };
    else return null;
    if (/^0\d/.test(t)) return null;
    return { v: neg ? -v : v, money: sep || yenMark || v >= 100, sep: sep || yenMark, fixed };
  }

  // ---------- 項目に当てはめる ----------
  // 上から順に見る。前の物ほど優先
  const RULES = [
    ["acClean", /エアコン.*(洗浄|清掃|掃除|クリーニング|分解)|(洗浄|清掃|クリーニング).*エアコン/],
    ["key", /鍵|カギ|キー(交換|作成|代)|シリンダ|錠/],
    ["disinfect", /消毒|殺菌|除菌|害虫|駆除|抗菌|消臭|防虫/],
    ["wax", /ワックス/],
    ["cfloor", /クッションフロア|Cフロア|CF|ＣＦ|長尺シート|塩ビシート|床シート/i],
    ["tatami", /畳|たたみ|タタミ/],
    ["fusuma", /襖|ふすま|フスマ|障子|網戸/],
    ["carpet", /カーペット|絨毯|じゅうたん/],
    ["floorPart", /(フローリング|床).*(補修|リペア|部分|キズ|傷)|リペア.*床/],
    ["floorFull", /フローリング|フロア(タイル|ー)|床(材)?(張|貼|上張)/],
    ["cross", /クロス|壁紙|天井(張|貼)/],
    ["cleaning", /クリーニング|清掃|掃除|洗浄|美装|ヤニ/],
    ["pillar", /柱|建具|ドア|扉|巾木|幅木|枠/],
    ["bath", /浴槽|バスタブ|ユニットバス|浴室/],
    ["toilet", /便器|便座|トイレ|洗面|ウォシュレット|洗浄便座/],
    ["sink", /流し|シンク|キッチン|台所/],
    ["equip", /エアコン|コンロ|換気扇|レンジフード|カーテン|給湯|インターホン|照明|水栓|蛇口|リモコン|火災報知|警報/],
    ["fee", /諸経費|諸費|経費|管理費|出張|交通費|運搬|処分|廃材|残材|養生|搬|残置|手数料|撤去費|駐車/],
  ];
  // 読み違いを含む語は、手がかりの語とのあいまい一致で拾う
  const WORDS = { cross: ["クロス張替", "クロス貼替", "壁クロス", "天井クロス"], cleaning: ["ハウスクリーニング", "ルームクリーニング", "クリーニング"], floorFull: ["フローリング"], cfloor: ["クッションフロア"], acClean: ["エアコン洗浄", "エアコンクリーニング"], carpet: ["カーペット"], fee: ["諸経費", "廃材処分費"], key: ["シリンダー交換", "鍵交換"], tatami: ["畳表替え"] };
  function near(s, w) { // s の中で w に一番近い所の、字の一致の割合
    const n = w.length; let prev = new Array(n + 1), best = n;
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= s.length; i++) {
      const cur = [0];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j - 1] + (s[i - 1] === w[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
      best = Math.min(best, cur[n]); prev = cur;
    }
    return 1 - best / n;
  }
  const PLACE = "(?:玄関|廊下|台所|LDK|DK|LD|居間|リビング|ダイニング|キッチン|洋室|和室|寝室|洗面所?|脱衣所?|浴室|トイレ|各?居室|各?部屋|全室|共通|室内|美装|収納|押入|ロフト|その他|[0-9]階)", ROOM = new RegExp("^(?:" + PLACE + "[0-9A-Za-z一二三①-⑨]?(?:等|内)?[・·、,･/&]?)+(?:\\s+|の)(?=\\S)");
  function typeOf(name) {
    // 「洗面・浴室 壁クロス」の、先頭の部屋の名前は項目の手がかりにしない
    const s = fold(nfkc(name).replace(/./gu, c => HAN[c] || c).trim().replace(ROOM, ""));
    for (const r of RULES) if (r[1].test(s)) return { type: r[0], sure: true };
    if (/ク.?ス|[^ァ-ヶ]ロス|クロ/.test(s)) return { type: "cross", sure: false };
    let b = null, bs = 0;
    for (const t in WORDS) for (const w of WORDS[t]) { const k = near(s, w); if (k > bs) { bs = k; b = t; } }
    return bs >= 0.6 ? { type: b, sure: false } : { type: "", sure: false };
  }

  // ---------- 行の種類 ----------
  const TOTAL = /合[計針]|総計|総額|請求金?額|見積金?額|御?請求額|お支払|精算額|税込計/, SUB = /小計|税抜(合計|計|額)|税別|工事計|負担額?計|小計/, TAX = /消費税|内税|外税|^税額?$|税\(?\d+%/;
  const NOTFIX = /敷金|保証金|預り|預かり|家賃|賃料|共益|返金|返還|振込|口座|前払|日割|違約金/;
  const HEAD = /^(金額|合計金額|金額\(?税[込抜別]\)?|価格|計)$/;
  const UNIT = /^(㎡|m2|m²|m|mi|ml|平米|式|枚|個|台|本|箇所|[ヶケかカ]所|所|面|室|部屋|畳|日|回|人工|セット|組|帖|戸)$/i;

  // ---------- 傾きを直して、同じ高さにそろえる ----------
  function level(items, w, h) {
    const B = items.map(it => {
      const b = it.b, cx = (b[0][0] + b[1][0] + b[2][0] + b[3][0]) / 4, cy = (b[0][1] + b[1][1] + b[2][1] + b[3][1]) / 4;
      const wd = Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]), ht = Math.hypot(b[3][0] - b[0][0], b[3][1] - b[0][1]);
      return { t: it.t, s: it.s, b, cx, cy, wd, ht, sl: (b[1][1] - b[0][1]) / Math.max(1, b[1][0] - b[0][0]) };
    }).filter(o => o.wd > 0 && o.ht > 0);
    if (!B.length) return { B, hh: 1 };
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], hh = med(B.map(o => o.ht));
    const wide = B.filter(o => o.wd > 3 * o.ht), base = wide.length > 2 ? med(wide.map(o => o.sl)) : 0;
    const P = B.length > 160 ? B.filter((o, i) => i % Math.ceil(B.length / 160) === 0) : B, sg = 0.28 * hh;
    let best = -1, A = base, K = 0;
    const score = (a, k) => {
      const y = P.map(o => o.cy - (a + k * (o.cy / h - .5)) * (o.cx - w / 2)); let s = 0;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const d = Math.abs(y[i] - y[j]); if (d < 2.5 * sg && Math.abs(P[i].cx - P[j].cx) > 2 * hh) s += Math.exp(-(d * d) / (sg * sg));
      }
      return s - Math.abs(a - base) * 40 - Math.abs(k) * 20;
    };
    for (let i = -10; i <= 10; i++) for (let j = -5; j <= 5; j++) { const a = base + i * .004, k = j * .012, s = score(a, k); if (s > best) { best = s; A = a; K = k; } }
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const a = A + i * .001, k = K + j * .003, s = score(a, k); if (s > best + 1e-9) { best = s; A = a; K = k; } }
    for (const o of B) o.y = o.cy - (A + K * (o.cy / h - .5)) * (o.cx - w / 2);
    return { B, hh, A, K };
  }

  // 1つの枠に「名前 数量 金額」が続けて入っているときは分ける
  function split(o) {
    const parts = nfkc(o.t).trim().split(/\s+/), out = [], n = nfkc(o.t).length || 1, x0 = o.cx - o.wd / 2; let at = 0;
    const push = (t, p) => { const l = t.length / n * o.wd, x = x0 + p / n * o.wd; out.push({ t, s: o.s, y: o.y, l: x, r: x + l, ht: o.ht, b: o.b }); };
    for (const p of parts) {
      const m = /^(.*[^\d¥￥,.\-▲△(])([¥￥▲△\-]*\d{1,3}(?:[,.]\d{3})+円?|[¥￥]\d+|\d{3,}円)$/.exec(p);
      if (m && !number(p)) { push(m[1], at); push(m[2], at + m[1].length); } else push(p, at);
      at += p.length + 1;
    }
    return out;
  }

  const near1 = (a, b) => Math.abs(a - b) <= 1;
  const okMul = (q, p, a) => near1(Math.abs(q * p), Math.abs(a)) || Math.floor(q * p) === a;

  // 「32㎡」「1式」のように単位の付いた数量。検算(数量×単価)に使う
  const ONLY = /^\d{1,4}(?:\.\d{1,2})? ?(?:㎡|m2|mi|ml|m|π|平米|式|枚|個|台|本|箇所|[ヶケかカ]所|所|面|室|部屋|回|人工|セット|組)$/i, TAIL = /(?:^|\s)(\d{1,4}(?:\.\d{1,2})?) ?(?:㎡|m2|mi|ml|m|π|平米|式|枚|個|台|本|箇所|[ヶケかカ]所|所|面|室|部屋|回|人工|セット|組)$/i;
  const qty = t => { const m = TAIL.exec(nfkc(t).trim()); return m && +m[1] ? { v: +m[1], money: false } : null; };

  // ---------- 本体 ----------
  function parse(input) {
    const w = input.w, h = input.h, L = level((input.items || []).filter(i => i && i.t && i.s >= .3), w, h), hh = L.hh;
    const T = [].concat(...L.B.map(split)).map(o => Object.assign(o, { n: number(o.t), f: fold(o.t) }));
    const money = T.filter(o => o.n && o.n.money && Math.abs(o.n.v) <= 1e7);
    // 金額の列をさがす(右端がそろった数の並び。いちばん右を優先し、見出しと検算で確かめる)
    const cols = [];
    for (const o of money.filter(o => o.n.sep || o.n.v >= 1000)) {
      const c = cols.find(c => { const q = c.a[c.a.length - 1]; return Math.abs(c.r - o.r) < 2.2 * hh || (Math.min(q.r, o.r) - Math.max(q.l, o.l) > .4 * Math.min(q.r - q.l, o.r - o.l)); });
      if (c) { c.a.push(o); c.r = c.a.reduce((s, x) => s + x.r, 0) / c.a.length; } else cols.push({ r: o.r, a: [o] });
    }
    const heads = T.filter(o => HEAD.test(o.f));
    const rowsOf = c => {
      const a = c.a.slice().sort((p, q) => p.y - q.y), rows = [];
      for (const o of a) { const l = rows[rows.length - 1]; if (l && o.y - l.y < .45 * hh) { if (o.s > l.m.s) l.m = o; } else rows.push({ y: o.y, m: o, k: [] }); }
      const gaps = rows.slice(1).map((r, i) => r.y - rows[i].y).sort((x, y) => x - y), pitch = gaps.length ? gaps[gaps.length >> 1] : 2 * hh, lim = Math.min(.62 * pitch, 1.6 * hh);
      const free = [];
      for (const o of T) {
        if (c.a.includes(o)) continue;
        let b = null; for (const r of rows) if (!b || Math.abs(r.y - o.y) < Math.abs(b.y - o.y)) b = r;
        if (b && Math.abs(b.y - o.y) <= lim) b.k.push(o); else free.push(o);
      }
      return { rows: rows.map(r => build(r.k.sort((p, q) => p.l - q.l), r.m, r.y)), free, pitch };
    };
    // 金額の左にある字を名前に、数を数量・単価に分ける
    function build(k, m, y) {
      const left = m ? k.filter(o => o.r < m.r - .3 * (m.r - m.l)) : k, ns = left.filter(o => o.n), nums = ns.length > 1 ? ns : left.map(o => o.n ? o : { n: qty(o.t) }).filter(o => o.n), names = [];
      let seen = false;
      for (const o of left) { // 数量より右の字(単位・備考)は名前に入れない
        if (o.n && (o.n.dec || o.n.sep) && names.length) { seen = true; continue; }
        if (o.n || UNIT.test(nfkc(o.t)) || seen || (names.length && ONLY.test(nfkc(o.t).trim()))) continue;
        if (/^[\d\-/.()¥￥%]+$/.test(nfkc(o.t))) continue;
        names.push(o);
      }
      const r = { y, src: m, own: k.concat(m || []), name: names.map(o => o.t).join(" ").trim(), f: names.map(o => o.f).join(""), amount: m ? m.n.v : null, score: m ? m.s : 0, fixed: !!(m && m.n.fixed), mul: null, want: null,
        ns: names.length ? names.reduce((s, o) => s + o.s, 0) / names.length : 0, box: hull([m].concat(names).filter(Boolean)), at: [names.map(o => o.b), m ? [m.b] : []] };
      for (let i = 0; i < nums.length; i++) for (let j = i + 1; j < nums.length; j++) {
        const q = nums[i].n, p = nums[j].n; if (!p.money && !q.money) continue;
        const v = Math.round(q.v * p.v);
        if (m && okMul(q.v, p.v, m.n.v)) { r.mul = true; }
        else if (r.mul === null && v >= 100 && v <= 1e7) r.want = v;
      }
      if (r.mul) r.want = null; else if (r.want !== null) r.mul = false;
      return r;
    }
    function hull(a) { const p = [].concat(...a.map(o => o.b)); return p.length ? [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))] : null; }

    let pick = null;
    for (const c of cols) {
      const g = rowsOf(c), mul = g.rows.filter(r => r.mul).length;
      const st = settle(g.rows, T, money), head = heads.some(o => Math.abs(o.r - c.r) < 4 * hh || (o.l < c.r && o.r > c.r - 6 * hh));
      const sc = c.a.length + 2 * mul + (head ? 2 : 0) + (st.match ? 8 : 0) + c.r / w * 1.5;
      if (!pick || sc > pick.sc) pick = Object.assign({ sc, c, g }, st);
    }
    if (!pick) return { rows: [], sum: 0, total: null, tax: "", state: "none" };
    // 金額が読めなかった行も、項目だと分かるなら出す(抜けに気づけるように)
    const lost = [], fr = pick.g.free.filter(o => !o.n && typeOf(o.t).sure && o.f.length >= 3 && o.f.length <= 24 && !TOTAL.test(o.f) && !NOTFIX.test(o.f));
    const ys = pick.lines.map(r => r.y), lo = Math.min(...ys), hi = Math.max(...ys);
    for (const o of fr) if (ys.length > 1 && o.y > lo - 1.2 * pick.g.pitch && o.y < hi + 1.2 * pick.g.pitch && o.l < pick.c.r && !lost.some(x => Math.abs(x.y - o.y) < .6 * hh)) lost.push(build([o], null, o.y));

    const rows = pick.lines.concat(pick.match ? [] : lost).sort((a, b) => a.y - b.y).map(r => {
      const t = typeOf(r.name), out = NOTFIX.test(r.f) || (r.amount !== null && r.amount <= 0);
      const sure = r.amount !== null && (pick.match || r.mul === true); // 合計も検算も合わない金額は、読み取りの点数が高くても本人に確かめてもらう
      return { name: tidy(r.name), type: t.type, typeSure: t.sure, amount: r.amount, check: !sure, want: r.want, out, box: r.box, at: r.at };
    });
    const sum = rows.reduce((s, r) => s + (r.amount || 0), 0);
    return { rows, sum, total: pick.total, tax: pick.tax, state: !rows.some(r => r.type) ? "none" : pick.match ? "match" : pick.total !== null ? "differ" : "nototal", slope: L.A };
  }

  // 明細を足すと見積書の合計になるか。値引きなど計算に入れない行も、足した形で見る
  function met(rows, total) {
    const add = a => a.reduce((s, r) => s + (r.amount || 0), 0);
    return !!total && (add(rows.filter(r => !r.out)) === total || add(rows) === total);
  }

  // 後ろの数量は落とす(㎡ は「m」「π」と読み違えやすく、出すと誤字に見える)。部屋の広さ(6畳など)は残す
  const QTY = /(\S) \d+(?:\.\d+)? ?(?:㎡|m2|mi|ml|m|π|平米|式|枚|個|台|本|箇所|[ヶケかカ]所|所|面|室|部屋|回|人工|セット|組)$/i;
  const tidy = s => nfkc(s).replace(/./gu, c => HAN[c] || c).replace(/^[\s\d\-_.·・|“”"'()]+(?=\D)/, "").replace(/·/g, "・").replace(/\s+/g, " ").trim().replace(QTY, "$1").slice(0, 40);

  // 合計・小計・消費税の行を分けて、明細の足し算と突き合わせる
  function settle(all, T, money) {
    const lines = [], subs = [], taxes = [], totals = [];
    for (const r of all) {
      if (TAX.test(r.f) && !TOTAL.test(r.f)) taxes.push(r); else if (SUB.test(r.f)) subs.push(r); else if (TOTAL.test(r.f)) totals.push(r); else lines.push(r);
    }
    // 「合った」と言えるのは、合計を明細の行とは別の数字から読めたときだけ。明細の行の中の数字は、合計の候補に入れない
    // (いちばん下の名前の無い行だけは、名前を読めなかった合計のことがあるので残す)
    const named = lines.filter(r => r.f), low = named.length ? Math.max(...named.map(r => r.y)) : Infinity;
    const mine = lines.filter(r => r.f || r.y < low), src = new Set(mine.map(r => r.src)), own = new Set([].concat(...mine.map(r => r.own)));
    const stated = new Set(subs.concat(totals).map(r => r.amount));
    for (const o of T) if (!o.n && TOTAL.test(o.f)) for (const m of money) if (Math.abs(m.y - o.y) < 1.2 * o.ht && m.l > o.l && !src.has(m)) stated.add(m.n.v);
    for (const m of money) if (!own.has(m) && /^[¥￥]|円$|-$/.test(nfkc(m.t)) && m.n.v >= 1000) stated.add(m.n.v);
    const S = a => a.reduce((s, r) => s + r.amount, 0), big = stated.size ? Math.max(...stated) : null;
    const test = a => {
      if (a.length < 1) return null; const s = S(a);
      for (const v of stated) if (v === s && (a.length > 1 || totals.length + subs.length > 0)) {
        const tx = Math.floor(s * .1 + 1e-6), t = [...stated].find(x => x > s && (near1(x, s + tx) || taxes.some(r => near1(x, s + r.amount))));
        return { total: v, tax: t || taxes.some(r => r.amount > 0 && r.amount < s * .11 && stated.has(s + r.amount)) ? "ex" : subs.some(r => r.amount === s) && !totals.some(r => r.amount === s) ? "ex" : "in" };
      }
      // 小計が無く、税だけ足して合計になる形
      for (const r of taxes) if (stated.has(s + r.amount)) return { total: s, tax: "ex" };
      for (const v of stated) if (a.length > 1 && near1(v, Math.floor(s * 1.1 + 1e-6))) return { total: s, tax: "ex" };
      return null;
    };
    let hit = test(lines), use = lines;
    if (!hit) { // 下の名前の無い行は、名前を読めなかった 小計・税・合計 のことがある
      for (let n = 1; n <= 3 && !hit && n < lines.length - 1; n++) {
        const tail = lines.slice(-n), a = lines.slice(0, -n), s = S(a);
        if (!tail.every(r => r.f.length < 5 && !typeOf(r.name).sure)) break;
        if (tail.some(r => r.amount === s) || (n > 1 && near1(tail[n - 1].amount, s + tail[n - 2].amount) && near1(tail[n - 2].amount, Math.floor(s * .1 + 1e-6)))) { use = a; hit = { total: s, tax: n > 1 ? "ex" : "in" }; }
      }
    }
    if (!hit) { // 1か所だけ読み違えていて、数量×単価に直すと合計まで合うときだけ直す
      const bad = lines.filter(r => r.mul === false && r.want);
      for (const r of bad) { const old = r.amount; r.amount = r.want; hit = test(lines); if (hit) { r.mul = true; break; } r.amount = old; }
    }
    if (hit) return { lines: use, match: true, total: hit.total, tax: hit.tax };
    // 合わなかったとき: 明細が税抜きなら、比べる合計も税を足す前の額にそろえる(差に消費税が混ざらないように)
    const ex = (taxes.length || subs.length) && !taxes.some(r => /うち|内/.test(r.f)), sub = subs.length ? Math.max(...subs.map(r => r.amount)) : 0;
    const cut = taxes.find(r => big && near1(r.amount, Math.floor((big - r.amount) * .1 + 1e-6)));
    return { lines: use, match: false, total: !ex || big === null ? big : sub && sub < big ? sub : cut ? big - cut.amount : big, tax: ex ? "ex" : "" };
  }

  // 同じ種類の行は1つの項目にまとめる(部屋ごとの壁紙8行を、8回聞かない)
  function toItems(rows) {
    const m = new Map();
    for (const r of rows) if (!r.out && r.type && r.amount > 0) { const o = m.get(r.type) || { type: r.type, amount: 0, n: 0 }; o.amount += r.amount; o.n++; m.set(r.type, o); }
    return [...m.values()];
  }

  return { parse, met, number, fold, typeOf, toItems, level };
});
