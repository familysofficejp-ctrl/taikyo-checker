// 退去費用チェッカーの計算(手入力のみ)。ブラウザと Node の両方で読む。
// 正本: 国土交通省「原状回復をめぐるトラブルとガイドライン(再改訂版・平成23年8月)」別表1・2・4、
//       民法621条、減価償却資産の耐用年数等に関する省令 別表第一(住宅用)。
// 方針: 断定しない。判定に必要な情報(原因・範囲・何の金額か)が足りない項目は金額を出さず「未判定」にする。
//       新しさ・建物の構造・範囲が分からないだけのときは、いちばん高くなる置き方で計算し bound:"max"(多くても)を付ける。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaikyoCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_AMOUNT = 10000000;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const yen = n => n.toLocaleString("ja-JP") + "円";

  const DAMAGE = { normal: 1, tenant: 1, unknown: 1 };
  const SERVICE = { normal: 1, trouble: 1, clause: 1, unknown: 1 };

  // 借主の負担になりうる原因(このとき範囲を必ず確かめる)
  const BURDEN_CAUSES = { tenant: 1, notCleaned: 1, lost: 1 };

  // 建物の耐用年数(住宅用)。分からないときは、いちばん長い(=負担が高くなる)年数で置く
  const STRUCTURES = {
    wood: { name: "木造", life: 22 },
    mortar: { name: "木骨モルタル造", life: 20 },
    steel: { name: "鉄骨造", life: 34, max: true }, // 鉄の厚みで 19/27/34 年。厚みは入居者に分からない
    rc: { name: "鉄筋コンクリート造(RC・SRC)", life: 47 },
    brick: { name: "れんが・石・ブロック造", life: 38 },
    unknown: { name: "構造が分からない建物", life: 47, max: true },
  };

  // kind: dep=年数で割り引く / building=建物の年数で割り引く / flat=年数を考えない / cleaning / key / service=ふつうは貸主 / other=計算しない
  const ITEMS = {
    cross: { name: "壁紙(クロス)の張替え", kind: "dep", life: 6, causes: DAMAGE, unit: "面",
      ref: "壁紙は年数を考え、6年で残る価値が1円になる。借主の負担は㎡単位が望ましいが、傷めた所を含む一面分まではやむを得ない。タバコのヤニや臭いが部屋全体についた場合は、その部屋全体の張替えが借主負担になることがある(別表2)" },
    cfloor: { name: "クッションフロアの張替え", kind: "dep", life: 6, causes: DAMAGE, unit: "㎡",
      ref: "クッションフロアは6年で残る価値が1円になる。傷が何か所にも及ぶ場合は、その部屋全体が範囲になる(別表2)" },
    carpet: { name: "カーペットの張替え", kind: "dep", life: 6, causes: DAMAGE, unit: "㎡",
      ref: "カーペットは6年で残る価値が1円になる。傷が何か所にも及ぶ場合は、その部屋全体が範囲になる(別表2)" },
    floorPart: { name: "フローリングの部分補修", kind: "flat", causes: DAMAGE, unit: "か所",
      ref: "フローリングの部分補修は年数を考えない。借主の負担は原則㎡単位(別表2)" },
    floorFull: { name: "フローリング全体の張替え", kind: "building", causes: DAMAGE, unit: "㎡",
      ref: "フローリング全体を張り替える場合は、建物の耐用年数で残る価値を考える。傷が一部だけなら、原則は㎡単位の部分補修(別表2)" },
    tatami: { name: "畳(表替え・裏返し・新調)", kind: "flat", causes: DAMAGE, unit: "枚",
      ref: "畳の表(おもて)は消耗品に近いので年数を考えない。借主の負担は原則1枚単位。破れていない畳の裏返し・表替えは貸主負担(別表1・2)" },
    fusuma: { name: "ふすま・障子の張替え", kind: "flat", causes: DAMAGE, unit: "枚",
      ref: "ふすま紙・障子紙は消耗品なので年数を考えない。借主の負担は1枚単位(別表2)" },
    pillar: { name: "柱・ドアなど建具の補修", kind: "flat", causes: DAMAGE, unit: "か所",
      ref: "ふすま・障子などの建具の部分と柱は年数を考えない。借主の負担は、建具は1枚単位、柱は1本単位(別表2)" },
    equip: { name: "エアコン・ガスコンロ・冷蔵庫・インターホン", kind: "dep", life: 6, causes: DAMAGE, unit: "台",
      ref: "エアコンなどの冷暖房機器・冷蔵庫・ガス機器(ガスレンジ)・インターホンは6年で残る価値が1円になる。機器の寿命による故障は貸主負担(別表1・2)" },
    sink: { name: "流し台", kind: "dep", life: 5, causes: DAMAGE, unit: "台",
      ref: "流し台は5年で残る価値が1円になる(別表2)" },
    toilet: { name: "便器・洗面台など", kind: "dep", life: 15, causes: DAMAGE, unit: "台",
      ref: "便器・洗面台などの給排水・衛生設備は15年で残る価値が1円になる(別表2)" },
    bath: { name: "浴槽・ユニットバス", kind: "building", causes: DAMAGE, unit: "台",
      ref: "ユニットバス・浴槽は、建物の耐用年数で残る価値を考える。壊れていない浴槽の取替えは貸主負担(別表1・2)" },
    cleaning: { name: "ハウスクリーニング", kind: "cleaning", causes: { cleaned: 1, notCleaned: 1, smoke: 1, unknown: 1 }, unit: "か所",
      ref: "借主がふつうの掃除をしていれば、業者による全体のクリーニングは貸主負担。していない場合は、その場所(または部屋全体)の清掃費用が借主負担で、年数は考えない(別表1・2)" },
    acClean: { name: "エアコンの内部洗浄", kind: "service", causes: SERVICE,
      ref: "エアコンの内部洗浄は、タバコなどの臭いがついていなければ貸主負担(別表1)" },
    wax: { name: "床のワックスがけ", kind: "service", causes: SERVICE,
      ref: "フローリングのワックスがけは貸主負担(別表1)" },
    disinfect: { name: "消毒", kind: "service", causes: SERVICE,
      ref: "台所・トイレの消毒は貸主負担(別表1)" },
    key: { name: "カギの交換", kind: "key", causes: { normal: 1, lost: 1, broken: 1, clause: 1, unknown: 1 },
      ref: "カギをなくした場合は、シリンダーの交換費用が借主負担で、年数は考えない。なくしても壊してもいないなら貸主負担(別表1・2)" },
    fee: { name: "諸経費・出張費", kind: "other", causes: {},
      ref: "ガイドラインに諸経費の決まりは無い。どの工事のための費用かで負担が変わる" },
    other: { name: "それ以外の項目", kind: "other", causes: {},
      ref: "このアプリで計算の決まりを持っていない項目(給湯器・照明・網戸・壁の下地・庭など)" },
  };

  // この金額は何の金額か(年数で割り引く項目は、割り引く前の工事の金額だけを計算する)
  const AMOUNT_KINDS = { gross: 1, reduced: 1, paid: 1, unknown: 1 };

  class InputError extends Error {}

  function parseMonth(s, label) {
    const m = /^(\d{4})-(\d{1,2})$/.exec(String(s == null ? "" : s));
    if (!m) throw new InputError(label + "を選んでください");
    const y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12 || y < 1950 || y > 2100) throw new InputError(label + "が正しくありません");
    return y * 12 + (mo - 1);
  }

  const toHalf = s => s.replace(/[０-９．]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/，/g, ",");

  // 整数の入力。許す書き方は「60000」「60,000」「60,000円」だけ(空白・小数・指数は不可)
  function intIn(v, lo, hi, label) {
    if (v === null || v === undefined) return null;
    let s = toHalf(String(v)).trim();
    if (s === "") return null;
    s = s.replace(/円$/, "");
    if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(s)) throw new InputError(label + "は数字だけで入れてください(例 60000 または 60,000)");
    const n = Number(s.replace(/,/g, ""));
    if (n < lo || n > hi) throw new InputError(label + "は" + lo.toLocaleString("ja-JP") + "〜" + hi.toLocaleString("ja-JP") + "で入れてください");
    return n;
  }

  // 面・枚・㎡の数(小数第2位まで)。計算は100倍の整数で行う
  function countIn(v, label) {
    const s = toHalf(String(v == null ? "" : v)).trim();
    if (s === "") return null;
    if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) throw new InputError(label + "は数字で入れてください(例 4 または 12.5)");
    const n = Math.round(Number(s) * 100);
    if (n < 1) throw new InputError(label + "は0より大きい数で入れてください");
    return n;
  }

  function fmtYM(months) {
    const y = Math.floor(months / 12), m = months % 12;
    return (y ? y + "年" : "") + (m ? m + "か月" : (y ? "" : "0か月"));
  }

  // 残存の割合(定額法の直線)。耐用年数を過ぎたら 0
  function residual(ageMonths, lifeYears) {
    return Math.max(1 - ageMonths / (lifeYears * 12), 0);
  }
  const roundDiv = (a, b) => Math.floor((2 * a + b) / (2 * b));

  function undetermined(base, note, ask) {
    return Object.assign(base, { status: "undetermined", estimate: null, note, ask });
  }
  function ok(base, estimate, basis) {
    return Object.assign(base, { status: "ok", estimate, basis });
  }

  function calcItem(raw, ctx, idx) {
    raw = raw && typeof raw === "object" ? raw : {};
    const label = (idx + 1) + "つ目の項目";
    const def = has(ITEMS, raw.type) ? ITEMS[raw.type] : null;
    if (!def) throw new InputError(label + ": 項目の種類を選んでください");
    const tax = n => ctx.tax === "ex" ? Math.floor(n * 110 / 100) : n;
    const entered = intIn(raw.amount, 1, MAX_AMOUNT, label + "の金額");
    if (entered === null) throw new InputError(label + ": 見積書の金額を入れてください");
    const amount = tax(entered);
    const base = { type: raw.type, name: def.name, amount, ref: def.ref };

    if (raw.type === "fee") return undetermined(base, "どの工事のための費用かで、負担する人が変わります", "諸経費・出張費の内訳と、どの工事のための費用か");
    if (def.kind === "other") return undetermined(base, "国のガイドラインだけでは金額を出せない項目です。理由と内訳を聞いてみてください", "借主の負担とした理由と、金額の内訳");

    const cause = raw.cause;
    if (!cause || !has(def.causes, cause)) throw new InputError(label + ": 原因を選んでください");
    base.cause = cause;
    if (raw.amountKind === "paid") return undetermined(base, "支払い済み・前払いの金額は計算していません", "何のための支払いか");
    if (cause === "unknown") return undetermined(base, "原因で負担する人が変わります。どの汚れ・傷のことかを聞くと、計算できるようになります", "どの汚れ・傷(またはどんな理由)による費用か");
    if (cause === "clause") return undetermined(base, "契約書に約束(特約)があるので、特約の中身で決まります。金額がはっきり書かれ、説明を受けた特約は有効とされた裁判例があります", "契約書のどの条文にもとづく費用か");
    if (cause === "broken") return undetermined(base, "壊した場合は、直し方(修理か交換か)で費用が変わります", "修理でなく交換が必要な理由");
    if (cause === "smoke" || cause === "trouble") return undetermined(base, "汚れや臭いの広がりしだいで、借主の負担になることがあります", "どこに、どんな汚れ・臭いがあったか");

    if (def.kind === "cleaning" && ctx.cleaningClause !== "no") {
      return ctx.cleaningClause === "yes"
        ? undetermined(base, "契約書にクリーニング代の約束(特約)があるので、特約の中身で決まります。金額がはっきり書かれ、説明を受けた特約は有効とされた裁判例があります", "契約書のどの条文にもとづく金額か")
        : undetermined(base, "契約書にクリーニング代の約束(特約)があるかで変わります。契約書の「特約」の欄を見てください", "クリーニング代の特約があるか、あるならどの条文か");
    }

    if (!BURDEN_CAUSES[cause]) {
      return ok(base, 0, def.kind === "cleaning" ? "ふつうの掃除をしていれば、全体のクリーニングは貸主の負担とされています"
        : def.kind === "key" ? "なくしても壊してもいないカギの交換は、貸主の負担とされています"
        : def.kind === "service" ? "次に住む人のための作業で、貸主の負担とされています"
        : "ふつうに住んでいてできた汚れや傷みは、貸主の負担とされています(民法621条)");
    }

    // 年数で割り引く項目だけ、二重に割り引かないよう「何の金額か」を確かめる
    const aged = def.kind === "dep" || def.kind === "building";
    const kind = raw.amountKind === undefined && !aged ? "gross" : raw.amountKind;
    if (!has(AMOUNT_KINDS, kind)) throw new InputError(label + ": この金額が何の金額かを選んでください");
    if (kind === "reduced") return undetermined(base, "すでに年数などで割り引かれた金額なので、もう一度計算すると二重に割り引いてしまいます。割り引く前の金額が分かれば入れ直してください", "割り引く前の工事の金額と、使った耐用年数・負担割合");
    if (kind === "unknown") return undetermined(base, "割り引く前の金額か、割り引いた後の金額かで計算が変わります", "年数で割り引く前の金額か、割り引いた後の金額か");

    if (raw.type === "tatami" && raw.work !== "omote") {
      if (raw.work !== "new" && raw.work !== "unknown") throw new InputError(label + ": 畳の工事の種類を選んでください");
      return undetermined(base, raw.work === "new"
        ? "畳を丸ごと新しくする工事は、表(おもて)と中の床(とこ)で年数の考え方が違います。表だけの替えで足りないかを聞いてみてください"
        : "表(おもて)だけ替えるのか、丸ごと新しくするのかで計算が変わります", "表替えでなく新調が必要な理由と、畳表・畳床それぞれの金額");
    }
    if (raw.type === "floorFull" && raw.spread !== "wide") {
      if (raw.spread !== "spot" && raw.spread !== "unknown") throw new InputError(label + ": 傷の広がりを選んでください");
      return undetermined(base, raw.spread === "spot"
        ? "傷が一部だけなら、原則は傷んだ所だけの補修です。部分補修の見積もりを出してもらうと計算できます"
        : "傷が一部だけか、部屋全体に及ぶかで計算が変わります", "全体の張替えが必要な理由と、部分補修にした場合の金額");
    }

    // 範囲: 全部 / 数で割る / 金額 / 分からない(全部として「多くても」)
    let scope, scopeText = "", max = [];
    if (raw.scopeAll === true) scope = amount;
    else if (raw.scopeUnknown === true) { scope = amount; max.push("見積もりの全部が自分の傷めた範囲だとして"); }
    else if (raw.scopeTotal !== undefined || raw.scopeMine !== undefined) {
      const t = countIn(raw.scopeTotal, label + "の全部の数"), m = countIn(raw.scopeMine, label + "の自分の分の数");
      if (t === null || m === null) throw new InputError(label + ": 全部の数と、自分の分の数を入れてください");
      if (m > t) throw new InputError(label + ": 自分の分の数が、全部の数を超えています");
      scope = Math.max(roundDiv(amount * m, t), 1);
      const u = has(SCOPE_UNITS, raw.scopeUnit) ? raw.scopeUnit : (def.unit || "");
      scopeText = t / 100 + u + "のうち" + m / 100 + u + "の分 " + yen(scope) + (u === "㎡" ? "" : "(どれも同じくらいの費用だとして)");
    } else {
      scope = intIn(raw.scopeAmount, 1, MAX_AMOUNT, label + "の範囲の金額");
      if (scope === null) return undetermined(base, "借主の負担は、自分が傷めた(掃除が足りなかった)範囲の分だけです。その範囲が分かると計算できます", "工事の範囲(㎡数・面数・か所)と、そのうち借主の負担とした範囲");
      scope = tax(scope);
      if (scope > amount) throw new InputError(label + ": 範囲の金額が見積書の金額を超えています");
      if (scope < amount) scopeText = "自分の範囲の分 " + yen(scope);
    }
    base.scope = scope;
    const finish = (est, text) => {
      if (max.length) { base.bound = "max"; base.assume = max.join("、") + "計算しました"; }
      return ok(base, est, text);
    };
    const tail = scopeText ? "。" + scopeText : "";

    if (def.kind === "cleaning") return finish(scope, "ふつうの掃除をしていない所の清掃費用は、借主の負担とされています(年数は考えません)" + tail);
    if (def.kind === "key") return finish(scope, "なくしたカギの交換費用は、借主の負担とされています(年数は考えません)" + tail);
    if (def.kind === "flat") return finish(scope, "自分が傷めた所の費用は、年数で割り引かずに借主の負担とされています" + tail);

    // 使われていた期間(建物の年数で見る項目は築年数)
    const building = def.kind === "building";
    let lifeYears = def.life, st = null;
    if (building) {
      st = has(STRUCTURES, raw.structure) ? STRUCTURES[raw.structure] : null;
      if (!st) throw new InputError(label + ": 建物の構造を選んでください");
      lifeYears = st.life;
      if (st.max) max.push(raw.structure === "steel" ? "鉄骨のいちばん長い34年で" : "いちばん長い47年の建物(鉄筋コンクリート)として");
    }
    let ageMonths, ageNote;
    if (raw.ageMode === "new" || raw.ageMode === "unknown") {
      ageMonths = ctx.months;
      ageNote = "住んだ期間 " + fmtYM(ctx.months);
      if (raw.ageMode === "unknown") max.push(building ? "住みはじめたとき新築だったとして" : "住みはじめたとき新品だったとして");
    } else if (raw.ageMode === "known") { // 設置・張替え(建物は新築)から退去までの合計
      const y = intIn(raw.ageYears, 0, 100, label + "の年数");
      const m = intIn(raw.ageMonths, 0, 11, label + "の月数");
      if (y === null && m === null) throw new InputError(label + ": 使われていた期間(年・か月)を入れてください");
      ageMonths = (y || 0) * 12 + (m || 0);
      // 築年数は「築4年」のように切り捨てで言うので、住んだ期間より1年以上短いときだけ止める
      if (building && ageMonths + 12 <= ctx.months) throw new InputError(label + ": 築年数が、住んだ期間より短くなっています");
      if (building && ageMonths < ctx.months) ageMonths = ctx.months;
      ageNote = (building ? "築" : "新しくしてから ") + fmtYM(ageMonths);
    } else throw new InputError(label + ": その物が使われていた期間を選んでください");

    const total = lifeYears * 12, remain = total - ageMonths;
    if (remain <= 0) {
      base.over = true;
      return undetermined(base, lifeYears + "年を過ぎているので、物の価値は1円とされます。ただし、まだ使えた物を壊した場合は、工事費(職人さんの手間など)が借主の負担になることがあります", "材料費と工事費の内訳と、耐用年数を過ぎた物の扱い");
    }
    // 円の丸めは整数で最後に1回(scope × 残り月数 ÷ 耐用月数 を四捨五入)
    const est = Math.max(roundDiv(scope * remain, total), 1);
    base.ratio = residual(ageMonths, lifeYears);
    return finish(est, ageNote + "、" + (building ? "建物の耐用年数" : "耐用年数") + lifeYears + "年。残る価値 約" + Math.round(base.ratio * 1000) / 10 + "% × " + (scopeText || yen(scope)));
  }
  const SCOPE_UNITS = { "面": 1, "枚": 1, "㎡": 1, "か所": 1, "台": 1, "本": 1, "部屋": 1 };

  function calculate(input) {
    input = input && typeof input === "object" ? input : {};
    const start = parseMonth(input.moveIn, "入居した年月");
    const end = parseMonth(input.moveOut, "退去する年月");
    if (end < start) throw new InputError("退去する年月が、入居した年月より前になっています");
    const ctx = { months: end - start, cleaningClause: input.cleaningClause || "unknown", tax: input.tax === "ex" ? "ex" : "in" };
    const rows = Array.isArray(input.items) ? input.items : [];
    if (!rows.length) throw new InputError("見積書の項目を1つ以上入れてください");
    if (rows.length > 50) throw new InputError("項目は50個までです");
    const items = rows.map((r, i) => calcItem(r, ctx, i));
    const okItems = items.filter(i => i.status === "ok");
    const und = items.filter(i => i.status === "undetermined");
    const sum = a => a.reduce((s, x) => s + x, 0);
    const totals = {
      count: okItems.length,
      billed: sum(items.map(i => i.amount)),
      okBilled: sum(okItems.map(i => i.amount)),
      estimate: sum(okItems.map(i => i.estimate)),
      undeterminedBilled: sum(und.map(i => i.amount)),
    };
    totals.difference = totals.okBilled - totals.estimate;
    return { months: ctx.months, monthsLabel: fmtYM(ctx.months), items, totals, hasMax: okItems.some(i => i.bound === "max") };
  }

  // 計算できた項目について聞くこと
  function askOf(i) {
    if (i.ask) return i.ask;
    if (i.estimate === 0) return "借主の負担とした理由";
    const k = ITEMS[i.type].kind;
    return k === "dep" || k === "building" ? "工事の範囲と、経過年数を考えた負担割合" : "工事の範囲(枚数・か所)と、単価";
  }

  // 管理会社への確認文(問い合わせの形だけ。結論や金額の主張は書かない)
  function inquiryText(result) {
    const lines = [];
    result.items.forEach((i, n) => { lines.push((n + 1) + ". " + i.name + "(" + yen(i.amount) + ")", "  → " + askOf(i)); });
    return [
      "お世話になっております。退去費用のお見積りについて、内容を確認させてください。",
      "次の項目について、矢印の点を教えていただけますでしょうか。",
      "",
      ...lines,
      "",
      "国土交通省「原状回復をめぐるトラブルとガイドライン」も参考にしながら確認したいと考えております。お手数をおかけしますが、よろしくお願いいたします。",
    ].join("\n");
  }

  return { ITEMS, AMOUNT_KINDS, BURDEN_CAUSES, STRUCTURES, calculate, inquiryText, askOf, InputError, residual, intIn, countIn };
});
