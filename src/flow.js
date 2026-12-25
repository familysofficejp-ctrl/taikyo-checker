// 質問の出し分け・やさしい言い方・早見表の中身。見た目は持たない。ブラウザと Node の両方で読む。
// 計算の決まりは calc.js。ここは「次に何を聞くか」と「答えを計算の言葉に直す」だけを受け持つ。
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./calc.js"));
  else root.TaikyoFlow = factory(root.TaikyoCalc);
})(typeof self !== "undefined" ? self : this, function (C) {
  "use strict";
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // 選ぶ画面の並び(よく出る順のまとまり)と、短い名前。「|」は折り返してよい所
  const GROUPS = [
    ["壁・床・たたみ", ["cross", "floorPart", "floorFull", "cfloor", "carpet", "tatami", "fusuma", "pillar"]],
    ["そうじ・カギ", ["cleaning", "acClean", "wax", "disinfect", "key"]],
    ["設備・水まわり", ["equip", "sink", "toilet", "bath"]],
    ["そのほか", ["fee", "other"]],
  ];
  const SHORT = {
    cross: "壁紙", floorPart: "フローリング|一部の補修", floorFull: "フローリング|全部の張替え", cfloor: "クッション|フロア", carpet: "カーペット",
    tatami: "たたみ", fusuma: "ふすま・|障子", pillar: "柱・ドア", equip: "エアコン・|コンロなど", sink: "流し台", toilet: "トイレ・|洗面台", bath: "おふろ|(浴槽)",
    cleaning: "ハウス|クリーニング", acClean: "エアコンの|洗浄", wax: "ワックス", disinfect: "消毒", key: "カギの交換", fee: "諸経費・|出張費", other: "そのほか",
  };

  const NORMAL = "ふつうに住んでいて|古くなった", TENANT = "自分が汚した・|傷つけた";
  // 原因の例(別表1の条件つきの語を落とさない)
  const EX = {
    cross: ["日焼け、冷蔵庫の後ろの黒ずみ、画びょうの穴、ポスターの跡", "タバコのヤニ、落書き、ペットの傷、結露を放置して広がったカビ"],
    cfloor: ["家具を置いたへこみ、日焼け", "こぼして手入れしなかったシミ、放置した冷蔵庫下のサビ跡、引っ越しの傷"],
    carpet: ["家具を置いたへこみ、日焼け", "こぼして手入れしなかったシミやカビ、引っ越しの傷"],
    floorPart: ["家具を置いたへこみ、日焼けや雨もりの色落ち", "引っ越しのひっかき傷、窓を閉め忘れた雨の色落ち、ペットの傷"],
    floorFull: ["家具を置いたへこみ、日焼けや雨もりの色落ち", "引っ越しのひっかき傷、窓を閉め忘れた雨の色落ち、ペットの傷"],
    tatami: ["日焼けの変色、破れていないけれど次の人のために替える", "こぼして手入れしなかったシミやカビ、破れ、引っ越しの傷"],
    fusuma: ["日焼けの変色", "破れ、落書き、ペットの傷"],
    pillar: ["日焼けの変色", "ペットのひっかき傷、落書き、ぶつけた傷"],
    equip: ["寿命で動かなくなった", "水もれを放置して腐らせた、手入れ不足の油汚れ、使い方が悪くて壊した"],
    sink: ["寿命や年数の傷み", "手入れ不足の水あか・カビ・油汚れ、物を落とした傷"],
    toilet: ["寿命や年数の傷み", "手入れ不足の水あか・カビ、物を落とした割れ"],
    bath: ["寿命や年数の傷み、壊れていないけれど次の人のために替える", "手入れ不足の水あか・カビ、物を落とした割れ"],
  };
  const CLAUSE = ["契約書に「借りた人が|払う」と書いてある", ""];
  const UNKNOWN = ["わからない", ""];
  const CAUSE = {
    cleaning: { cleaned: ["ふつうの|そうじはした", "タバコやペットの、においや汚れは無い"], notCleaned: ["そうじを|していない所がある", ""], smoke: ["タバコやペットの、|におい・汚れがある", ""], unknown: UNKNOWN },
    acClean: { normal: ["ふつうに|使っていた", "タバコなどのにおいは無い"], trouble: ["タバコなどの|においがついた", ""], clause: CLAUSE, unknown: UNKNOWN },
    wax: { normal: ["ふつうに|使っていた", ""], trouble: ["床を|ひどく汚した", ""], clause: CLAUSE, unknown: UNKNOWN },
    disinfect: { normal: ["次の人のための|ふつうの消毒", "台所やトイレなど"], trouble: ["ペットのにおいなど、|自分に理由がある", ""], clause: CLAUSE, unknown: UNKNOWN },
    key: { normal: ["なくしても|こわしてもいない", "契約書にも「借りた人が払う」と書いていない"], lost: ["なくした", "1本でも足りないとき"], broken: ["こわした", ""], clause: CLAUSE, unknown: UNKNOWN },
  };
  const UNITS = { cross: ["面", "㎡"], cfloor: ["㎡", "部屋"], carpet: ["㎡", "部屋"], floorPart: ["か所", "㎡"], floorFull: ["㎡", "部屋"], tatami: ["枚"], fusuma: ["枚"], pillar: ["か所", "本"], equip: ["台"], sink: ["台"], toilet: ["台"], bath: ["台"] };

  // その項目で聞くこと。答えが足りない所で止まる。done なら聞き終わり
  // item: {type, amount, cause, amountKind, work, spread, scopeMode, scopeTotal, scopeMine, scopeUnit, scopeAmount, ageMode, ageYears, ageMonths}
  // shared: {cleaningClause, structure}(部屋で1回だけ聞く物)
  function steps(item, shared) {
    shared = shared || {};
    const d = C.ITEMS[item.type], out = [];
    const ask = (q, answered) => { out.push(q); return answered; };
    const end = done => ({ asked: out, done });
    if (!ask("amount", filled(item.amount))) return end(false);
    if (d.kind === "other") return end(true);
    if (!ask("cause", has(d.causes, item.cause))) return end(false);
    if (d.kind === "cleaning" && (item.cause === "cleaned" || item.cause === "notCleaned")) {
      if (!ask("clause", !!shared.cleaningClause)) return end(false);
      if (shared.cleaningClause !== "no") return end(true);
    }
    if (!has(C.BURDEN_CAUSES, item.cause)) return end(true);
    const aged = d.kind === "dep" || d.kind === "building";
    if (aged) {
      if (!ask("kind", has(C.AMOUNT_KINDS, item.amountKind))) return end(false);
      if (item.amountKind !== "gross") return end(true);
    }
    if (item.type === "tatami") { if (!ask("work", !!item.work)) return end(false); if (item.work !== "omote") return end(true); }
    if (item.type === "floorFull") { if (!ask("spread", !!item.spread)) return end(false); if (item.spread !== "wide") return end(true); }
    if (!ask("scope", scopeDone(item))) return end(false);
    if (!aged) return end(true);
    if (d.kind === "building" && !ask("structure", has(C.STRUCTURES, shared.structure))) return end(false);
    return end(ask("age", item.ageMode === "new" || item.ageMode === "unknown" || (item.ageMode === "known" && (filled(item.ageYears) || filled(item.ageMonths)))));
  }
  const filled = v => String(v == null ? "" : v).trim() !== "";
  function scopeDone(i) {
    if (i.scopeMode === "all" || i.scopeMode === "unknown") return true;
    if (i.scopeMode === "count") return filled(i.scopeTotal) && filled(i.scopeMine);
    return i.scopeMode === "money" && filled(i.scopeAmount);
  }

  // 質問の文と選択肢 [値, 見出し, 補足]
  function question(q, item) {
    const d = C.ITEMS[item.type], building = d.kind === "building", t = item.type;
    if (q === "amount") return { title: "見積書の金額は?" };
    if (q === "cause") {
      const m = CAUSE[t] || { normal: [NORMAL, EX[t][0]], tenant: [TENANT, EX[t][1]], unknown: UNKNOWN };
      return { title: t === "cleaning" ? "出るときの|そうじは?" : t === "key" ? "カギは|どうした?" : t === "disinfect" ? "何のための|消毒?" : t === "wax" || t === "acClean" ? "どんなふうに|使っていた?" : "どうして|傷んだ?",
        opts: Object.keys(d.causes).map(k => [k, m[k][0], m[k][1]]) };
    }
    if (q === "clause") return { title: "契約書に「クリーニング代は|借りた人が払う」と|書いてある?", help: "契約書の「特約」という所を見てください",
      opts: [["no", "書いていない", ""], ["yes", "書いてある", ""], ["unknown", "わからない", ""]] };
    if (q === "kind") return { title: "この行に「負担割合」や|「%」は書いてある?", help: "例: クロス張替え 60,000円 負担割合50%",
      opts: [["gross", "書いていない", "書いてあるけれど、割り引く前の金額を入れたときもこちら"], ["reduced", "割り引いた後の|金額を入れた", ""], ["unknown", "わからない", ""]] };
    if (q === "work") return { title: "たたみの、|どんな工事?", opts: [["omote", "表替え・裏返し", "表面のござだけを替える"], ["new", "新調", "たたみを丸ごと新しくする"], ["unknown", "わからない", ""]] };
    if (q === "spread") return { title: "傷や汚れは、|どれくらい|広がっている?", opts: [["wide", "部屋の|あちこちにある", ""], ["spot", "一部だけ", ""], ["unknown", "わからない", ""]] };
    if (q === "scope") {
      const all = { cleaning: "部屋ぜんぶ", key: "カギの交換|だけの金額" }[t] || "見積もりの|ぜんぶ";
      const o = [["all", all, ""]];
      if (UNITS[t]) o.push(["count", "数で分ける", { cross: "例: 4面のうち1面。小さな傷でも、その面は1面と数えます" }[t] || "例: " + ({ tatami: "6枚のうち1枚", fusuma: "4枚のうち1枚", floorPart: "3か所のうち1か所", pillar: "3か所のうち1か所" }[t] || (UNITS[t][0] === "台" ? "2台のうち1台" : "12㎡のうち3㎡"))]);
      o.push(["money", t === "key" ? "ほかの作業も|入っている" : "金額で分ける", "自分の分の金額を入れます"]);
      o.push(["unknown", "わからない", "ぜんぶ自分の分だとして「多くても」を出します"]);
      return { title: t === "cleaning" ? "そうじが|足りなかったのは?" : t === "key" ? "その金額に|入っているのは?" : "そのうち、|自分が傷めた分は?", opts: o, units: UNITS[t] || [] };
    }
    if (q === "structure") return { title: "建物の|つくりは?", help: "契約書や、部屋を借りたときのチラシに書いてあります",
      opts: [["wood", "木造", ""], ["steel", "鉄骨", "S造"], ["rc", "鉄筋|コンクリート", "RC造・SRC造"], ["mortar", "木骨モルタル", ""], ["brick", "れんが・石・|ブロック", ""], ["unknown", "わからない", ""]] };
    return building
      ? { title: "建物は、|築何年?", opts: [["new", "住みはじめたとき|新築だった", ""], ["known", "築年数を|知っている", ""], ["unknown", "わからない", "「多くても」を出します"]] }
      : { title: "住みはじめたとき、|新しかった?", help: "古い物ほど、払う分は少なくなります",
        opts: [["new", "新品だった", ""], ["known", "何年前の物か|知っている", "住んでいる間に新しくしたときもこちら"], ["unknown", "前からあった・|わからない", "「多くても」を出します"]] };
  }

  // 画面の答えを計算の入力に直す(聞いていない古い答えは渡さない)
  function toCalc(state) {
    return {
      moveIn: state.moveIn.y + "-" + state.moveIn.m, moveOut: state.moveOut.y + "-" + state.moveOut.m,
      cleaningClause: state.cleaningClause || "unknown", tax: state.tax === "ex" ? "ex" : "in",
      items: state.items.map(i => {
        const a = steps(i, state).asked, o = { type: i.type, amount: i.amount };
        if (a.includes("cause")) o.cause = i.cause;
        if (a.includes("kind")) o.amountKind = i.amountKind;
        if (a.includes("work")) o.work = i.work;
        if (a.includes("spread")) o.spread = i.spread;
        if (a.includes("scope")) {
          if (i.scopeMode === "all") o.scopeAll = true;
          else if (i.scopeMode === "unknown") o.scopeUnknown = true;
          else if (i.scopeMode === "count") { o.scopeTotal = i.scopeTotal; o.scopeMine = i.scopeMine; o.scopeUnit = i.scopeUnit || UNITS[i.type][0]; }
          else o.scopeAmount = i.scopeAmount;
        }
        if (a.includes("structure")) o.structure = state.structure;
        if (a.includes("age")) { o.ageMode = i.ageMode; if (i.ageMode === "known") { o.ageYears = i.ageYears; o.ageMonths = i.ageMonths; } }
        return o;
      }),
    };
  }

  // 先に目安を出す計算。まだ答えていない項目は「ふつうに住んでいた・ふつうのそうじはした」として置く。
  // 契約書の約束(特約)で変わる項目(クリーニング・洗浄・消毒・カギなど)は、本人が答えるまで決めつけず、幅の上の側に全額を入れる。
  // rows[].mode: fine=0円と置いた / check=確認が要る(0円〜全額) / done=本人が答えた / blank=金額がまだ無い
  const normalOf = t => (has(C.ITEMS[t].causes || {}, "normal") ? "normal" : has(C.ITEMS[t].causes || {}, "cleaned") ? "cleaned" : "");
  const CONTRACT = { cleaning: 1, service: 1, key: 1 };
  const byContract = items => items.filter(i => CONTRACT[C.ITEMS[i.type].kind]);
  function setContract(state, v) { state.contract = v; state.cleaningClause = v; }
  // くわしい質問でクリーニングの約束だけ答えた時。結果の3択と食い違わないようにそろえる
  function setClause(state, v) {
    const only = byContract(state.items).every(i => C.ITEMS[i.type].kind === "cleaning");
    if (only || (state.contract === "no" && v !== "no")) setContract(state, v); else state.cleaningClause = v;
  }
  function quick(state) {
    const rows = state.items.map(i => {
      if (!filled(i.amount)) return { mode: "blank" };
      if (steps(i, state).done) {
        // カギ・洗浄などは、本人が「ふつう」と答えていても、契約書に約束が「ある・わからない」なら0円と言い切らない
        const k = C.ITEMS[i.type].kind, may = CONTRACT[k] && k !== "cleaning" && i.cause === normalOf(i.type) && state.contract !== "no";
        return { mode: may ? "check" : "done", item: i };
      }
      const t = i.type, n = normalOf(t);
      // 「自分が傷めた」と答えた途中の項目は、ふつうの傷みとは置かない
      if (i.cause && i.cause !== n) return { mode: "check", item: { type: t, amount: i.amount, cause: "unknown" } };
      // 契約書に約束が「書いていない」と答えた後は、特約で変わる項目もふつうの扱いにする
      const kind = C.ITEMS[t].kind, free = kind === "cleaning" ? state.cleaningClause === "no" : state.contract === "no";
      return { mode: CONTRACT[kind] && !free ? "check" : "fine", item: { type: t, amount: i.amount, cause: n } };
    });
    const put = rows.filter(r => r.item);
    if (!put.length) return { rows, result: null, low: 0, high: 0, billed: 0, checks: 0, assumed: 0, fine: 0, blanks: rows.length };
    const result = C.calculate(toCalc(Object.assign({}, state, { items: put.map(r => r.item) })));
    let low = 0, high = 0;
    put.forEach((r, k) => {
      const c = r.calc = result.items[k];
      if (r.mode === "done" && c.status !== "ok") r.open = true;
      if (r.mode === "fine" && c.status !== "ok") r.mode = "check"; // 諸経費など、置いても金額を出せない項目
      r.high = r.mode === "check" || c.status !== "ok" ? c.amount : c.estimate;
      r.low = r.mode === "check" || c.status !== "ok" || c.bound === "max" ? 0 : c.estimate;
      low += r.low; high += r.high;
    });
    return { rows, result, low, high, billed: result.totals.billed, checks: put.filter(r => r.mode === "check" || r.open).length,
      assumed: put.filter(r => r.mode !== "done").length, fine: put.filter(r => r.mode === "fine").length, blanks: rows.length - put.length };
  }

  // 早見表(別表1)。[見出し, 理由]
  const TABLE = {
    owner: [
      ["壁・天井", [
        ["壁紙の日焼け", "日光による変色は、ふつうに住んでいても起こるため"],
        ["冷蔵庫・テレビの後ろの黒ずみ", "電気ヤケ。生活に必要な家電を置いてできる物のため"],
        ["画びょうやピンの穴", "下地ボードの張り替えがいらない程度なら、ふつうの使い方のうち"],
        ["ポスターやカレンダーの跡", "はがした跡の変色は、主に日光によるもののため"],
        ["自分のエアコンをつけたビス穴", "エアコンは生活に必要な物で、取りつけの穴はふつうの使い方のうち"],
      ]],
      ["床・たたみ", [
        ["家具を置いたへこみ", "家具を置くのは、ふつうの暮らしのうち"],
        ["日焼け・雨もりの色落ち", "日光や建物の不具合が原因で、住む人のせいではないため"],
        ["ワックスがけ", "次に住む人のための手入れのため"],
        ["破れていないたたみの裏返し・表替え", "次に住む人を迎えるための取り替えのため"],
      ]],
      ["そうじ・設備", [
        ["部屋ぜんぶのクリーニング", "ふつうの掃除をしていた場合。ただし契約書に「借りた人が払う」という特約があると変わる"],
        ["エアコンの内部洗浄", "タバコなどのにおいがついていない場合"],
        ["台所・トイレの消毒", "次に住む人のための作業のため"],
        ["なくしていないカギの交換", "住む人が入れ替わる時の、大家さん側の管理のため。特約があると変わる"],
        ["寿命で壊れた設備", "古くなって壊れるのは、使い方のせいではないため"],
        ["壊れていないおふろの取り替え", "次に住む人のための取り替えのため"],
      ]],
      ["窓・網戸", [
        ["破れていない網戸の張り替え", "次に住む人のための取り替えのため"],
        ["地震で割れたガラス", "自然の災害で、住む人のせいではないため"],
        ["自然に割れた網入りガラス", "ガラスのつくりが原因で起こるため"],
      ]],
    ],
    tenant: [
      ["壁・天井", [
        ["タバコのヤニ・におい", "壁紙が変色したり、においがついたりしている場合"],
        ["くぎ・ネジの穴", "重い物をかけるための穴で、下地ボードの張り替えが必要な程度の場合"],
        ["結露を放置して広がったカビ", "大家さんに知らせず、ふき取りもせずに、壁などを傷めた場合"],
        ["落書き", "わざとつけた汚れのため"],
        ["天井に直接つけた照明の跡", "あらかじめ用意された照明用の器具を使わなかった場合"],
        ["手入れ不足の台所の油汚れ", "使った後の手入れが悪く、ススや油がついている場合"],
      ]],
      ["床・たたみ", [
        ["こぼしたままのシミ・カビ", "飲み物などをこぼした後の手入れが足りなかった場合"],
        ["放置した冷蔵庫下のサビ跡", "サビをそのままにして、床を汚した場合"],
        ["引っ越しのひっかき傷", "家具を運ぶときに傷つけた場合"],
        ["吹きこんだ雨の色落ち", "窓の閉め忘れなど、不注意が原因の場合"],
      ]],
      ["そうじ・設備", [
        ["ペットの傷・におい", "柱や壁紙などに、傷やにおいがついている場合"],
        ["ガスコンロ・換気扇の油汚れ", "手入れが足りず、油やススがついた場合"],
        ["おふろ・トイレの水あか・カビ", "掃除や手入れをしなかったためについた場合"],
        ["水もれを放置したエアコンまわりの腐れ", "水もれに気づいても放置して、壁などを腐らせた場合"],
        ["なくしたカギ・こわしたカギ", "なくしたり、まちがった使い方で壊したりした場合"],
        ["使い方が悪くて壊した設備", "手入れや使い方が原因で壊れた場合"],
        ["一戸建ての庭の雑草", "草取りをせずに伸ばした場合"],
      ]],
    ],
  };
  const CHECK_LIST = [
    ["立会いの前", ["入居したときの写真と、契約書の「特約」を手もとに用意する", "ふつうの掃除をして、部屋の写真をとる(壁・床・水まわり・日付つき)", "カギは、もらった本数を全部そろえる"]],
    ["立会いの日", ["傷や汚れを一緒に見て、場所ごとに写真をとる", "自分の負担と言われたら、場所と理由を聞いてメモする", "金額に納得できないときは、その場でサインせずに持ち帰る"]],
    ["見積書が届いたら", ["「一式」とだけ書かれた行は、場所・数・単価を聞く", "このアプリで目安を出す", "話が進まないときは、消費者ホットライン188に相談する"]],
  ];
  const PHRASES = [
    "この費用は、どの場所の、どんな傷や汚れの分ですか?",
    "国のガイドラインでは、年数も考えるとあります。この金額は、住んだ年数を考えた後の金額ですか?",
    "内容を確認したいので、サインは持ち帰ってからでもいいですか?",
    "場所ごとの数と単価がわかる見積書をもらえますか?",
  ];

  return { GROUPS, SHORT, UNITS, TABLE, CHECKLIST: CHECK_LIST, PHRASES, steps, question, toCalc, quick, normalOf, CONTRACT, byContract, setContract, setClause };
});
