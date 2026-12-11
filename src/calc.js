// 退去費用チェッカー v0 の計算(手入力のみ)。ブラウザと Node の両方で読む。
// 正本: 国土交通省「原状回復をめぐるトラブルとガイドライン(再改訂版・平成23年8月)」別表1・2・4、
//       民法621条、減価償却資産の耐用年数等に関する省令 別表第一(住宅用)。
// 方針: 断定しない。判定に必要な情報(原因・範囲・使われていた期間)が足りない項目は金額を出さず「未判定」にする。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TaikyoCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MAX_AMOUNT = 10000000;

  const CAUSES_DAMAGE = {
    normal: "ふつうの使用・年数による劣化(日焼け・家具の跡・冷蔵庫の後ろの黒ずみ等)",
    tenant: "借主の不注意・わざと(タバコ・ペット・落書き・物をぶつけた・結露の放置等)",
    unknown: "分からない",
  };
  const CAUSES_CLEANING = {
    cleaned: "ふつうの掃除はした(タバコ・ペットの臭いや汚れは無い)",
    smoke: "タバコ・ペット等の臭いや汚れが残っている",
    notCleaned: "ふつうの掃除をしていない所がある",
    unknown: "分からない",
  };
  const CAUSES_KEY = {
    lost: "鍵をなくした",
    broken: "使い方が悪くて壊した(この版では計算しない)",
    normal: "なくしても壊してもいない(次の入居者のための交換)。契約書に鍵交換代の特約は無い",
    clause: "なくしても壊してもいないが、契約書に「鍵交換代は借主負担」と書いてある",
    unknown: "分からない",
  };

  // 借主の負担になりうる原因(このとき「範囲の金額」を必ず確かめる)
  const BURDEN_CAUSES = { tenant: 1, notCleaned: 1, lost: 1 };

  const ITEMS = {
    cross: { name: "壁紙(クロス)の張替え", kind: "dep", life: 6, causes: CAUSES_DAMAGE,
      scopeLabel: "そのうち、自分が傷めた範囲の張替え費用", scopeAllLabel: "請求の全部が、自分が傷めた範囲",
      ref: "ガイドライン別表2「壁(クロス)」: 経過年数を考慮し、6年で残存価値1円となる。借主の負担は㎡単位が望ましいが、傷めた所を含む一面分まではやむを得ないとされる。喫煙等で居室全体が汚れた場合は、居室全体の張替え費用が借主負担になることがある" },
    cfloor: { name: "クッションフロアの張替え", kind: "dep", life: 6, causes: CAUSES_DAMAGE,
      scopeLabel: "そのうち、自分が傷めた範囲の張替え費用", scopeAllLabel: "請求の全部が、自分が傷めた範囲",
      ref: "ガイドライン別表2「床(クッションフロア)」: 6年で残存価値1円となる。借主の負担は傷めた部分。傷が複数箇所に及ぶ場合は居室全体" },
    carpet: { name: "カーペットの張替え", kind: "dep", life: 6, causes: CAUSES_DAMAGE,
      scopeLabel: "そのうち、自分が傷めた範囲の張替え費用", scopeAllLabel: "請求の全部が、自分が傷めた範囲",
      ref: "ガイドライン別表2「床(カーペット)」: 6年で残存価値1円となる。借主の負担は傷めた部分。傷が複数箇所に及ぶ場合は居室全体" },
    floorPart: { name: "フローリングの部分補修", kind: "flat", causes: CAUSES_DAMAGE,
      scopeLabel: "そのうち、自分が傷めた所の補修費用(全面張替えの請求なら、項目で「フローリングの全面張替え」を選んでください)", scopeAllLabel: "請求の全部が、傷めた所だけの部分補修",
      ref: "ガイドライン別表2「床(フローリング)」: 部分補修は経過年数を考慮しない。借主の負担は原則㎡単位、傷が複数箇所に及ぶ場合は居室全体。全面の張替えはこの版では計算しない" },
    floorFull: { name: "フローリングの全面張替え(この版では計算しない)", kind: "other", causes: {},
      ref: "ガイドライン別表2「床(フローリング)」: 全体を張り替える場合は建物の耐用年数で考える。建物の構造と傷の広がりで大きく変わるため、この版では計算しない" },
    equip: { name: "備え付けの設備(エアコン・冷蔵庫・ガスコンロ・インターホン)", kind: "dep", life: 6, causes: CAUSES_DAMAGE,
      scopeLabel: "そのうち、自分が壊した設備の修理・交換費用", scopeAllLabel: "請求の全部が、自分が壊した設備の費用",
      ref: "ガイドライン別表2「主な設備の耐用年数」: 冷暖房用機器(エアコン等)・電気冷蔵庫・ガス機器・インターホンは6年。浴槽・便器・給湯器などはこの版では扱いません" },
    cleaning: { name: "ハウスクリーニング", kind: "cleaning", causes: CAUSES_CLEANING,
      scopeLabel: "そのうち、掃除が足りなかった所の清掃費用", scopeAllLabel: "部屋全体の清掃が必要なほど、掃除をしていなかった",
      ref: "ガイドライン別表1・2「クリーニング」: 借主がふつうの清掃をしていれば、業者による全体のクリーニングは貸主負担。していない場合は、その部位(または住戸全体)の清掃費用相当分が借主負担(経過年数は考慮しない)" },
    key: { name: "鍵の交換", kind: "key", causes: CAUSES_KEY,
      scopeLabel: "そのうち、鍵(シリンダー)の交換そのものの費用", scopeAllLabel: "請求の全部が、鍵の交換そのものの費用",
      ref: "ガイドライン別表1・2「鍵」: 紛失した場合は、シリンダーの交換費用相当分が借主負担(経過年数は考慮しない)。入居者の入れ替えによる交換は貸主負担。壊した場合は直し方で費用が変わるため、この版では計算しない" },
    other: { name: "その他の項目(この版では計算しない)", kind: "other", causes: {},
      ref: "この版では扱っていない項目です(フローリングの全面張替え・浴槽・便器・給湯器・襖・畳など)" },
  };

  // この金額は何の金額か(割り引く前の工事の金額だけを計算する)
  const AMOUNT_KINDS = {
    gross: "工事の金額(年数で割り引く前)",
    reduced: "借主負担額(既に年数などで割り引かれた金額)",
    paid: "支払い済み・前払いの金額",
    unknown: "分からない",
  };

  class InputError extends Error {}

  function parseMonth(s, label) {
    const m = /^(\d{4})-(\d{1,2})$/.exec(String(s == null ? "" : s));
    if (!m) throw new InputError(label + "を選んでください");
    const y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12 || y < 1950 || y > 2100) throw new InputError(label + "が正しくありません");
    return y * 12 + (mo - 1);
  }

  const toHalf = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/，/g, ",");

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

  function fmtYM(months) {
    const y = Math.floor(months / 12), m = months % 12;
    return (y ? y + "年" : "") + (m ? m + "か月" : (y ? "" : "0か月"));
  }

  // 残存の割合(定額法の直線)。耐用年数を過ぎたら 0
  function residual(ageMonths, lifeYears) {
    return Math.max(1 - ageMonths / (lifeYears * 12), 0);
  }

  function undetermined(base, note) {
    return Object.assign(base, { status: "undetermined", estimate: null, note });
  }
  function ok(base, estimate, basis) {
    return Object.assign(base, { status: "ok", estimate, basis });
  }

  function calcItem(raw, ctx, idx) {
    raw = raw && typeof raw === "object" ? raw : {};
    const label = (idx + 1) + "つ目の項目";
    const def = Object.prototype.hasOwnProperty.call(ITEMS, raw.type) ? ITEMS[raw.type] : null;
    if (!def) throw new InputError(label + ": 項目の種類を選んでください");
    const amount = intIn(raw.amount, 1, MAX_AMOUNT, label + "の金額");
    if (amount === null) throw new InputError(label + ": 見積書の金額を入れてください");
    const base = { type: raw.type, name: def.name, amount, ref: def.ref };

    if (def.kind === "other") return undetermined(base, "この版では計算していません。契約書と見積書の内訳を確認してください");
    const kind = raw.amountKind;
    if (!Object.prototype.hasOwnProperty.call(AMOUNT_KINDS, kind)) throw new InputError(label + ": この金額が何の金額かを選んでください");
    if (kind === "reduced") return undetermined(base, "既に年数などで割り引かれた「借主負担額」は、もう一度計算すると二重に割り引いてしまうため計算していません。割り引く前の工事の金額が分かれば、その金額で入れ直してください");
    if (kind === "paid") return undetermined(base, "支払い済み・前払いの金額は、この版では計算していません");
    if (kind === "unknown") return undetermined(base, "何の金額か分からないため計算していません。割り引く前の工事の金額か、既に割り引かれた借主負担額かで計算が変わります");

    const cause = raw.cause;
    if (!cause || !Object.prototype.hasOwnProperty.call(def.causes, cause)) throw new InputError(label + ": 原因を選んでください");
    base.cause = cause;
    if (cause === "unknown") return undetermined(base, "原因が分からないため計算していません。借主の不注意か、ふつうの使用による劣化かで負担が大きく変わります");
    if (cause === "clause") return undetermined(base, "契約書に鍵交換代の特約があるため、この版では計算していません。金額がはっきり書かれ、説明を受けた特約は有効とされた裁判例があります(ガイドライン事例36)");
    if (cause === "broken") return undetermined(base, "壊した場合は、直し方(補修か交換か)で費用が変わるため、この版では計算していません");
    if (cause === "smoke") return undetermined(base, "タバコ・ペット等の臭いや汚れが居室全体に及ぶ場合は、清掃費が借主負担になることがあるため、この版では計算していません");

    if (def.kind === "cleaning" && ctx.cleaningClause !== "no") {
      return undetermined(base, ctx.cleaningClause === "yes"
        ? "契約書にクリーニング代の特約があるため、この版では計算していません"
        : "契約書のクリーニング代の特約の有無が分からないため計算していません。契約書の「特約」の欄を確かめてください");
    }

    if (!BURDEN_CAUSES[cause]) {
      const why = def.kind === "cleaning" ? "ふつうの清掃をしていた場合、全体のクリーニングは貸主負担とされています"
        : def.kind === "key" ? "入居者の入れ替えによる交換は、原則として貸主負担とされています(契約に個別の特約がある場合は、その内容によります)"
        : "ふつうの使用や年数による劣化は、原則として貸主の負担とされています(民法621条。契約に個別の特約がある場合は、その内容によります)";
      return ok(base, 0, why);
    }

    // 借主の負担になりうる原因: 範囲の金額を必ず確かめる
    let scope;
    if (raw.scopeAll === true) scope = amount;
    else {
      scope = intIn(raw.scopeAmount, 1, MAX_AMOUNT, label + "の範囲の金額");
      if (scope === null) return undetermined(base, "借主の負担は傷めた(掃除が足りなかった)範囲の分だけです。「" + def.scopeLabel + "」を入れるか、「" + def.scopeAllLabel + "」に印を付けてください");
      if (scope > amount) throw new InputError(label + ": 範囲の金額が見積書の金額を超えています");
    }
    base.scope = scope;
    const scopeText = scope === amount ? "" : "(範囲 " + scope.toLocaleString("ja-JP") + "円)";

    if (def.kind === "cleaning") return ok(base, scope, "ふつうの清掃をしていない所の清掃費用は、借主負担とされています(経過年数は考慮しない)" + scopeText);
    if (def.kind === "key") return ok(base, scope, "紛失した場合の鍵の交換費用は、借主負担とされています(経過年数は考慮しない)" + scopeText);
    if (def.kind === "flat") {
      return ok(base, scope, "部分補修は経過年数を考慮せず、傷めた所の補修費用が借主負担とされています" + scopeText);
    }

    // 年数で割り引く項目: 使われていた期間を必ず確かめる
    let ageMonths, ageNote;
    if (raw.ageMode === "new") { ageMonths = ctx.months; ageNote = "入居時に新しかった前提で、住んだ期間" + fmtYM(ctx.months); }
    // known = 設置・張替えから退去までの合計の期間
    else if (raw.ageMode === "known") {
      const y = intIn(raw.ageYears, 0, 80, label + "の使われていた年数");
      const m = intIn(raw.ageMonths, 0, 11, label + "の使われていた月数");
      if (y === null && m === null) throw new InputError(label + ": 使われていた期間(年・か月)を入れてください");
      ageMonths = (y || 0) * 12 + (m || 0); ageNote = "設置・張替えから退去まで" + fmtYM(ageMonths);
    } else if (raw.ageMode === "unknown") {
      return undetermined(base, "入居する前から使われていた期間が分からないため計算していません。古い物ほど借主の負担は小さくなります");
    } else throw new InputError(label + ": その物が使われていた期間を選んでください");

    const lifeYears = def.life; ageNote += "、耐用年数" + lifeYears + "年";
    const r = residual(ageMonths, lifeYears);
    if (r === 0) {
      return undetermined(base, "耐用年数を過ぎているため、物の価値は残存価値(1円)とされます。ただし、まだ使えた物を借主が壊した場合などは、工事費(人件費等)が借主負担になることがあるため、この版では計算していません");
    }
    // 円の丸めは整数で最後に1回(scope × 残り月数 ÷ 耐用月数 を四捨五入)
    const total = lifeYears * 12, remain = total - ageMonths;
    const est = Math.max(Math.floor((2 * scope * remain + total) / (2 * total)), 1);
    base.ratio = r;
    return ok(base, est, ageNote + "。残る価値の割合 約" + Math.round(r * 1000) / 10 + "% × 範囲 " + scope.toLocaleString("ja-JP") + "円");
  }

  function calculate(input) {
    input = input && typeof input === "object" ? input : {};
    const start = parseMonth(input.moveIn, "入居した年月");
    const end = parseMonth(input.moveOut, "退去する年月");
    if (end < start) throw new InputError("退去する年月が、入居した年月より前になっています");
    const ctx = { months: end - start, cleaningClause: input.cleaningClause || "unknown" };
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
    return { months: ctx.months, monthsLabel: fmtYM(ctx.months), items, totals };
  }

  // 管理会社への確認文(問い合わせの形だけ。結論や金額の主張は書かない)
  function inquiryText(result) {
    const lines = result.items.map(i => "・" + i.name.replace(/\(この版では計算しない\)/, "") + "(" + i.amount.toLocaleString("ja-JP") + "円)");
    return [
      "お世話になっております。退去費用のお見積りについて、内容を確認させてください。",
      "",
      "対象の項目:",
      ...lines,
      "",
      "それぞれの項目について、次の点を教えていただけますでしょうか。",
      "1. 借主の負担とした理由(どの汚れ・傷によるものか)",
      "2. 工事の範囲(㎡数・面数・箇所)",
      "3. 経過年数を考慮した場合は、適用した耐用年数と負担割合",
      "",
      "国土交通省「原状回復をめぐるトラブルとガイドライン」も参考にしながら確認したいと考えております。お手数をおかけしますが、よろしくお願いいたします。",
    ].join("\n");
  }

  return { ITEMS, AMOUNT_KINDS, BURDEN_CAUSES, calculate, inquiryText, InputError, residual };
});
