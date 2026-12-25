// 請求モンスター図鑑: 退去の見積書によく出てくる請求を、クイズで覚える遊び
// 画面の組み立てだけを持つ。計算(calc.js / flow.js)には触れない。文の「|」は、行を変えてよい所
(function (root) {
  "use strict";
  // who: o = 大家さんが払うことが多い / j = 自分が払うことが多い。row = flow.js の早見表(TABLE)の行名
  // 並びは出題の順。答えが続いて先が読めないように、混ぜてある
  const LIST = [
    { id: "housekurin", name: "クリーニョン", what: "ハウスクリーニング", who: "o", row: "部屋ぜんぶのクリーニング",
      q: "ふつうの|掃除をして|出る。|部屋ぜんぶの|業者クリーニング代は?", why: "次に住む人の|ための掃除と|考えられて|いるため",
      but: "契約書に|「借りた人が払う」|という特約が|ある時", now: "契約書の|「特約」を|見る" },
    { id: "kabegamin", name: "カベガミン", what: "壁紙の日焼け", who: "o", row: "壁紙の日焼け",
      q: "日光で|壁紙の色が|変わった。|張り替え代は?", why: "日光による|変色は、|ふつうに|住んでいても|起こるため",
      but: "タバコの|ヤニ・においや|落書きが|ある時", now: "入居した時の|写真を|さがす" },
    { id: "yanimoku", name: "ヤニモク", what: "タバコのヤニ", who: "j", row: "タバコのヤニ・におい",
      q: "タバコで|壁紙が変色し、|においも|ついた。|張り替え代は?", why: "ふつうの|使い方を|こえた汚れと|されるため",
      but: "壁紙は、|住んだ年数が|長いほど|払う目安が|下がる|ことが多い", now: "住んだ年数を|確かめる" },
    { id: "kagikaeru", name: "カギカエル", what: "カギの交換", who: "o", row: "なくしていないカギの交換",
      q: "カギは|なくして|いない。|交換代は?", why: "住む人が|入れ替わる時の、|大家さん側の|管理のため",
      but: "カギを|なくした・|壊した時、|特約がある時", now: "もらった|本数を全部|そろえる" },
    { id: "hikkaki", name: "ヒッカキー", what: "引っ越しの傷", who: "j", row: "引っ越しのひっかき傷",
      q: "家具を|運ぶ時、|床を|ひっかいた。|直す代金は?", why: "運ぶ時に|傷つけたため",
      but: "直す範囲は、|原則として|傷つけた所だけ|(㎡単位)", now: "運ぶ前に|床に布や|段ボールを|しく" },
    { id: "hekomin", name: "ヘコミン", what: "家具のへこみ", who: "o", row: "家具を置いたへこみ",
      q: "ベッドを|置いた床が|へこんだ。|直す代金は?", why: "家具を置くのは、|ふつうの|暮らしの|うち",
      but: "運ぶ時に|ひっかいて|傷つけた時", now: "家具を|どけて|写真をとる" },
    { id: "denkiyaken", name: "デンキヤケン", what: "電気ヤケ", who: "o", row: "冷蔵庫・テレビの後ろの黒ずみ",
      q: "冷蔵庫の|後ろの壁が|黒ずんだ。|張り替え代は?", why: "生活に必要な|家電を置いて|できる物の|ため",
      but: "床は別。|冷蔵庫の下の|サビを放置して|汚した時は、|自分が払う|ことが多い", now: "冷蔵庫の下も|見ておく" },
    { id: "kabimoko", name: "カビモコ", what: "結露のカビ", who: "j", row: "結露を放置して広がったカビ",
      q: "結露を|大家さんに|知らせず、|ふき取りも|せずに|放置して、|壁を傷めた。|直す代金は?", why: "知らせず、|手入れも|しなかったため",
      but: "ふき取りを|して、|大家さんに|知らせていた|時は、|話が変わる|ことがある", now: "今ある結露は|ふいて、|大家さんに|知らせる" },
    { id: "gabyon", name: "ガビョン", what: "画びょうの穴", who: "o", row: "画びょうやピンの穴",
      q: "カレンダーを|とめた|画びょうの穴。|下地ボードの|張り替えは|いらない程度。|直す代金は?", why: "ふつうの|使い方の|うち",
      but: "くぎ・|ネジの穴で、|下地ボードの|張り替えが|必要な|程度の時", now: "穴の写真を|とる" },
    { id: "aburagin", name: "アブラギン", what: "コンロの油汚れ", who: "j", row: "ガスコンロ・換気扇の油汚れ",
      q: "コンロと|換気扇を|手入れせず、|油とススが|ついた。|掃除代は?", why: "手入れが|足りなかった|ため",
      but: "ふつうに|掃除を|していた時", now: "出る前に|コンロと|換気扇を|ふく" },
    { id: "araguma", name: "アラウグマ", what: "エアコンの内部洗浄", who: "o", row: "エアコンの内部洗浄",
      q: "タバコなどの|においは無い。|エアコンの|内部洗浄代は?", why: "ふつうの|暮らしで|誰もがする|手入れとまでは|言えないため",
      but: "においが|ついている時、|特約がある時", now: "契約書の|「特約」を|見る" },
    { id: "shiminoko", name: "シミノコ", what: "こぼしたシミ", who: "j", row: "こぼしたままのシミ・カビ",
      q: "飲み物を|こぼしたまま、|手入れをせず|シミに|なった。|直す代金は?", why: "こぼした後の|手入れが|足りなかった|ため",
      but: "床の種類と|住んだ年数で、|払う目安が|下がることが|ある", now: "こぼしたら、|すぐふく" },
  ];
  const WHO = { o: "大家さん", j: "自分" };
  const KEY = "taikyo-zukan-1", ALL = LIST.length, plain = t => t.replace(/\|/g, "");
  // 仲間の記録。壊れた値・知らない名前・同じ名前の重なりは捨てる
  function parse(raw) {
    try { const a = JSON.parse(raw); return Array.isArray(a) ? LIST.map(m => m.id).filter(id => a.includes(id)) : []; } catch (e) { return []; }
  }

  function make(env) {
    const { kg, ki, kbar, ph, ui, btn, esc, go, draw, here, copyText } = env;
    let mine = [], fresh = null, said = ""; // fresh = 今のクイズの答え {i, right, add}。開き直すと消える
    try { mine = parse(localStorage.getItem(KEY)); } catch (e) { /* 保存できない設定でも遊べる */ }
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch (e) { /* 同上 */ } };
    const has = m => mine.includes(m.id), at = i => (LIST[i] ? +i : 0);
    const next = from => { for (let k = 1; k <= ALL; k++) if (!has(LIST[(from + k) % ALL])) return (from + k) % ALL; return -1; };
    const art = m => '<svg viewBox="0 0 200 200" aria-hidden="true"><use href="#m-' + m.id + '"/></svg>';
    const pill = () => '<div class="k-per"><span>仲間 ' + mine.length + " / " + ALL + "</span></div>";
    const talk = (face, t) => '<div class="k-talk">' + kg(face) + "<p>" + ph(t) + "</p></div>";

    // 最初の画面の入口
    const entry = () => '<button type="button" class="z-entry" data-a="zukan"><span class="trio">' + ["kabegamin", "kagikaeru", "gabyon"].map(id => art({ id })).join("") +
      '</span><span class="tx"><b>請求モンスター図鑑</b><small>' + (mine.length ? "仲間 " + mine.length + " / " + ALL : "クイズで仲間を集める") + "</small></span>" + ui("chev") + "</button>";

    const VIEW = {
      zukan() {
        const n = mine.length, full = n === ALL;
        return '<div class="k-app z-s2">' + kbar("請求モンスター図鑑") + '<div class="z-head"><div class="l"><h1 class="z-count" tabindex="-1"><b>' + n + "</b><span>/ " + ALL + (full ? " ぜんぶ仲間!" : " が仲間") + '</span></h1><div class="z-prog"><i style="width:' + (n / ALL * 100).toFixed(1) + '%"></i></div></div>' + kg("happy") + "</div>" +
          '<div class="k-sheet z-list"><ul class="z-grid">' + LIST.map((m, i) => {
            const y = has(m);
            return '<li><button type="button" class="z-card' + (y ? "" : " yet") + '" data-a="meet" data-v="' + i + '" aria-label="' + m.name + (y ? "(仲間・" + WHO[m.who] + "が払うことが多い)" : "(まだ・クイズへ)") + '">' + art(m) + "<b>" + m.name + '</b><i class="z-tag ' + (y ? m.who : "q") + '">' + (y ? WHO[m.who] : "まだ") + "</i></button></li>";
          }).join("") + "</ul>" + (full ? btn("zhome", "見積書をチェックする", "k-btn ink") : btn("znext", n ? "つぎのクイズへ" : "クイズをはじめる", "k-btn ink")) +
          '<p class="z-note">' + ph("名前の下は、|払うことが|多い人です。") + "</p></div></div>";
      },
      quiz(i) {
        const m = LIST[at(i)];
        return '<div class="k-app z-s3">' + kbar("クイズ", pill()) + '<div class="z-stage">' + art(m) + '</div><h1 class="z-name" tabindex="-1"><b>' + m.name + "</b><span>" + m.what + "</span></h1>" +
          '<div class="z-q"><p>' + ph(m.q) + '</p></div><p class="z-ask">' + ph("だれが払う|ことが多い?") + '</p><div class="z-two">' + ["o", "j"].map(w => btn("answer", WHO[w], "z-ans", w)).join("") + "</div>" + talk("normal", "まちがえても、|仲間になる。") + "</div>";
      },
      ally(i) {
        i = at(i);
        const m = LIST[i], f = fresh && fresh.i === i ? fresh : null, n = next(i), o = m.who === "o";
        const line = (f ? (f.right ? "正解!　|" : "おしい!　|") : "") + (o ? "それ、|払わなくて|いいかもョン" : "先に知れて、|よかったョン");
        const fact = (t, x, c) => "<div" + (c || "") + "><dt>" + t + "</dt><dd>" + ph(x) + "</dd></div>";
        return '<div class="k-app z-s4' + (f && f.add ? " new" : "") + '">' + kbar("", pill(), "close") + '<div class="z-win"><i class="z-rays"></i>' + art(m) + '</div><h1 class="z-wt" tabindex="-1"><u>' + m.name + "</u>" + (f && f.add ? "が<br>仲間になった!" : "<br>" + m.what) + "</h1>" + talk(f && !f.right ? "normal" : "happy", line) +
          '<div class="k-sheet"><p class="z-ver ' + m.who + '">' + ki("ok") + "<b>" + ph(WHO[m.who] + "が|払うことが多い") + '</b></p><dl class="z-facts">' + fact("理由", m.why) + fact("変わる時", m.but) + fact("今できること", m.now, ' class="do"') + "</dl>" +
          (n >= 0 ? btn("znext", "つぎのモンスターへ", "k-btn ink", i) : btn("zlist", mine.length === ALL && f && f.add ? "ぜんぶ仲間になった!" : "図鑑にもどる", "k-btn ink")) +
          '<div class="z-row">' + (n >= 0 ? btn("zlist", "図鑑にもどる", "k-txt") : "") + btn("zshare", said || "友だちに見せる", "k-txt", i) + '</div><p class="z-note">' + ph("国のガイドライン|をもとにした|目安です。|契約や状況で|変わります。") + "</p></div></div>";
      },
    };
    // クイズ→仲間→つぎのクイズは同じ場所を書き換える。だから「戻る」1回で図鑑に帰れる
    const swap = (s, i) => { said = ""; go(s, i, true); };
    const ACT = {
      zukan() { go("zukan"); },
      meet(v) { v = at(v); fresh = null; said = ""; go(has(LIST[v]) ? "ally" : "quiz", v); },
      answer(w) {
        const i = at(here().i), m = LIST[i], add = !has(m);
        if (add) { mine = LIST.map(x => x.id).filter(id => id === m.id || mine.includes(id)); keep(); }
        fresh = { i, right: w === m.who, add }; swap("ally", i);
      },
      znext(v) { const n = next(v === undefined ? ALL - 1 : at(v)); if (v === undefined) { if (n >= 0) go("quiz", n); } else if (n >= 0) swap("quiz", n); else ACT.zlist(); },
      zlist() { env.back(); },
      zhome() { env.back(); },
      async zshare(v) {
        const text = shareText(LIST[at(v)]), url = location.origin + location.pathname;
        if (navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e && e.name === "AbortError") return; } }
        const ok = await copyText(text + "\n" + url);
        if (here().s !== "ally") return;
        said = ok ? "コピーしました" : "コピーできませんでした"; draw();
        setTimeout(() => { if (said) { said = ""; if (here().s === "ally") draw(); } }, 2500);
      },
    };
    return { VIEW, ACT, PARENT: { zukan: "home", quiz: "zukan", ally: "zukan" }, entry };
  }
  const shareText = m => m.name + "(" + m.what + ")が仲間になった!\n「" + plain(m.q) + "」\n→ " + WHO[m.who] + "が払うことが多い(国のガイドラインをもとにした目安)\nタイキョン 請求モンスター図鑑";

  const api = { LIST, WHO, KEY, parse, plain, shareText, make };
  if (typeof module === "object" && module.exports) module.exports = api; else root.TaikyoZukan = api;
})(typeof globalThis === "object" ? globalThis : this);
