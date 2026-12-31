/*!
 * smartfix.js — 3,755 字常用字表「智能推测」修复引擎
 *
 * 专门处理从别的软件复制来的「有损乱码」：标准 GBK 解码遇到无法配对的字节时会输出 U+FFFD，
 * 这些位置在字符串里只剩一个缺口。本引擎把字符串还原成「已知字节 + 缺口」流，用束搜索
 * （beam search）枚举缺失字节，把所有能组成合法 UTF-8、且尽量落在 GB2312 一级常用字
 * （3,755 字）里的补全方案打分，再结合常用字频与常用词表选出最像人话的结果。
 *
 * 设计约束：
 *  - 只负责“猜”，不会修改 gbk.js 的无损/有损判定；是否采用由上层 UI 决定。
 *  - 仅当文本里存在普通 U+FFFD 或不可映射字符时才工作；带无损标记或没有缺口的文本直接返回 null。
 *  - 纯前端、零依赖（只读取 GBKXP 的码表），同步执行；短文本毫秒级。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./gbk.js'));
  } else {
    root.SmartFix = factory(root.GBKXP);
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (GBKXP) {
  'use strict';

  // ===== 0. 词表数据（由 tools/build-smartfix.py 注入） =====

  var DATA = __SMART_DATA__;
  var WORDS = DATA.words;
  var L1 = DATA.l1;
  var L1_RANKS = DATA.l1Ranks;

  // ===== 1. 常量 =====

  var VS_LOST_BASE = 0xE0100;
  var VS_MARK_MAX = 0xE01EF;
  var CP_REPL = 0xFFFD;
  var CP_EURO = 0x20AC;
  var CP_IDEO_SPACE = 0x3000;

  var BEAM = 180;          // 束宽
  var MAX_GAPS = 16;       // 超过则不做智能推测（避免卡顿）
  var MAX_TOKENS = 1600;
  var EMPTY = [];          // 共享空挂起数组（不要修改）

  // ===== 2. 数据表 =====

  var l1Rank = null;       // Map<cp, rankIn6763>
  var wordWeight = null;   // Map<word, weight>
  var rev = null;          // Map<cp, [lead, trail]>

  function getL1Rank() {
    if (l1Rank) return l1Rank;
    l1Rank = new Map();
    for (var i = 0; i < L1.length; i++) {
      l1Rank.set(L1.charCodeAt(i), L1_RANKS[i] || 3000);
    }
    return l1Rank;
  }

  function getWords() {
    if (wordWeight) return wordWeight;
    wordWeight = new Map();
    var n = WORDS.length;
    var denom = Math.log(n + 1);
    for (var i = 0; i < n; i++) {
      // 排名越靠前权重越高：第 1 名 ≈ 4.4，第 150 名 ≈ 2.7，第 1,500 名 ≈ 1.7，末尾 ≈ 1.0
      var w = 1.0 + 3.4 * (1 - Math.log(i + 1) / denom);
      wordWeight.set(WORDS[i], w);
    }
    return wordWeight;
  }

  function getRev() {
    if (rev) return rev;
    rev = new Map();
    var table = GBKXP._internals.getTable();
    for (var li = 0; li < 126; li++) {
      var lead = 0x81 + li;
      for (var off = 0; off < 190; off++) {
        var cp = table[li * 190 + off];
        if (!rev.has(cp)) {
          var trail = off < 63 ? 0x40 + off : 0x41 + off;
          rev.set(cp, [lead, trail]);
        }
      }
    }
    return rev;
  }

  // ===== 3. 小工具 =====

  function cpStr(cp) {
    if (cp <= 0xFFFF) return String.fromCharCode(cp);
    cp -= 0x10000;
    return String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
  }

  function readCp(str, i) {
    var c = str.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length) {
      var d = str.charCodeAt(i + 1);
      if (d >= 0xDC00 && d <= 0xDFFF) {
        return { cp: 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00), step: 2 };
      }
    }
    return { cp: c, step: 1 };
  }

  function isNaturalOutput(text) {
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      if (c === 0xFFFD) return false;
      if (c < 0x20 && c !== 9 && c !== 10 && c !== 13) return false;
      if ((c >= 0xE000 && c <= 0xF8FF) || (c >= 0xD800 && c <= 0xDFFF)) return false;
    }
    return true;
  }

  // ===== 4. 编码：字符串 → 字节 / 缺口 token 流 =====

  // 返回值：{ toks, gaps, unmappable } 或 null（没有缺口 / 含无损标记 / 超长）
  function tokenize(text) {
    var toks = [];
    var gaps = 0;
    var unmappable = 0;
    var rv = null;
    var i = 0;
    var n = text.length;
    while (i < n) {
      var r = readCp(text, i);
      var cp = r.cp;
      var step = r.step;
      i += step;

      // 带无损标记的文本：交给 gbk.js 精确修复，本引擎不参与
      if (cp >= VS_LOST_BASE && cp <= VS_MARK_MAX) return null;

      if (cp === CP_REPL) {
        toks.push(-1);
        gaps++;
      } else if (cp < 0x80) {
        toks.push(cp);
      } else if (cp === CP_IDEO_SPACE) {
        toks.push(0xA1, 0xA1);
      } else if (cp === CP_EURO) {
        toks.push(0x80);
      } else {
        if (!rv) rv = getRev();
        var pair = rv.get(cp);
        if (pair) {
          toks.push(pair[0], pair[1]);
        } else {
          toks.push(-1);
          gaps++;
          unmappable++;
        }
      }
      if (toks.length > MAX_TOKENS || gaps > MAX_GAPS) return null;
    }
    if (gaps === 0) return null;
    return { toks: toks, gaps: gaps, unmappable: unmappable };
  }

  // ===== 5. 字符打分 =====

  // 常见中文/全角标点权重（缺口落在标点区时，优先还原成常见标点）
  var PUNCT_SCORE = {
    0x3002: 2.3, // 。
    0xFF0C: 2.15, // ，
    0xFF01: 2.2, // ！
    0xFF1F: 2.2, // ？
    0x3001: 1.9, // 、
    0xFF1B: 1.7, // ；
    0xFF1A: 1.8, // ：
    0x201C: 1.9, // “
    0x201D: 1.9, // ”
    0x2018: 1.5, // ‘
    0x2019: 1.5, // ’
    0xFF08: 1.6, // （
    0xFF09: 1.6, // ）
    0x300A: 1.4, // 《
    0x300B: 1.4, // 》
    0x300C: 1.3, // 「
    0x300D: 1.3, // 」
    0x3010: 1.3, // 【
    0x3011: 1.3, // 】
    0x2014: 1.5, // —
    0x2026: 1.5, // …
    0xFF5E: 1.9, // ～
    0x00B7: 1.1  // ·
  };

  var CLOSING_QUOTES = { 0x201D: 0x201C, 0x2019: 0x2018, 0x300D: 0x300C, 0x300B: 0x300A, 0x3011: 0x3010 };
  var SENTENCE_END = { 0x3002: 1, 0xFF01: 1, 0xFF1F: 1, 0xFF5E: 1, 0x2026: 1 };
  var CLAUSE_PUNCT = { 0xFF0C: 1, 0x3001: 1, 0xFF1B: 1, 0xFF1A: 1 };

  function countChar(str, ch) {
    var n = 0;
    var p = 0;
    while ((p = str.indexOf(ch, p)) !== -1) { n++; p++; }
    return n;
  }

  function charScore(cp, out, isLast) {
    var score;
    var r = getL1Rank().get(cp);
    if (r !== undefined) {
      // 一级常用字：字频越高分越高（第 1 名 ≈ 3.6，第 3755 名 ≈ 1.25）
      score = 2.2 + 1.4 * (1 - Math.log(r + 1) / Math.log(6764));
    } else if (cp >= 0x20 && cp <= 0x7E) {
      score = 0.45; // 可打印 ASCII（缺口补成 ASCII 不优先）
    } else if (cp === CP_IDEO_SPACE || cp === CP_EURO) {
      score = 0.8;
    } else if (cp >= 0x4E00 && cp <= 0x9FFF) {
      score = -1.2; // 非一级的 CJK：尽量不选
    } else if (PUNCT_SCORE[cp] !== undefined) {
      score = PUNCT_SCORE[cp];
    } else if ((cp >= 0x3000 && cp <= 0x303F) || (cp >= 0xFF00 && cp <= 0xFFEF)) {
      score = 0.25; // 其他不常用的全角符号
    } else if (cp >= 0x3040 && cp <= 0x30FF) {
      score = 0.2; // 假名
    } else if (cp < 0x20 || cp === 0x7F) {
      score = (cp === 9 || cp === 10 || cp === 13) ? 0.3 : -6;
    } else if (cp >= 0xE000 && cp <= 0xF8FF) {
      score = -20;
    } else if (cp > 0xFFFF) {
      score = 0.4; // emoji 等补充平面字符
    } else {
      score = -1.5;
    }

    // 标点上下文：句末更容易是 。！？～…，而不是逗号/分号；引号、括号优先配对闭合
    if (isLast) {
      if (SENTENCE_END[cp]) score += 0.45;
      else if (CLAUSE_PUNCT[cp]) score -= 0.7;
    }
    var closingOpen = CLOSING_QUOTES[cp];
    if (closingOpen !== undefined) {
      var openCh = cpStr(closingOpen);
      var closeCh = cpStr(cp);
      if (countChar(out, openCh) > countChar(out, closeCh)) score += 0.55;
    }
    // 疑问语气：前文以“吗/呢/什么/怎么/为什么/是不是…”结尾，或含“还是”选择问时优先问号
    if (cp === 0xFF1F) {
      if (/(?:吗|呢|谁|何|哪|什么|怎么|为什么|是不是|有没有|能不能|可不可以|多少|哪里|哪个)$/.test(out) ||
          (out.length >= 2 && out.slice(-6).indexOf('还是') !== -1)) {
        score += 0.28;
      }
    }

    // 常用词奖励：与新字组成的 2~4 字词
    if (cp >= 0x4E00 && cp <= 0x9FFF) {
      var ch = cpStr(cp);
      var tail = out.slice(-3) + ch;
      var wm = getWords();
      var len = tail.length;
      if (len >= 2) {
        var w2 = wm.get(tail.slice(-2));
        if (w2 !== undefined) score += w2;
      }
      if (len >= 3) {
        var w3 = wm.get(tail.slice(-3));
        if (w3 !== undefined) score += w3 * 1.15;
      }
      if (len >= 4) {
        var w4 = wm.get(tail);
        if (w4 !== undefined) score += w4 * 1.25;
      }
    }
    return score;
  }

  // ===== 6. UTF-8 增量状态机 =====

  // 把字节 b 接到挂起序列 pend 后。返回 { ok, pend, cp }；cp=-1 表示尚未组成完整字符。
  function advance(pend, b) {
    var n = pend.length;
    if (n === 0) {
      if (b < 0x80) return { ok: true, pend: EMPTY, cp: b };
      if (b >= 0xC2 && b <= 0xDF) return { ok: true, pend: [b], cp: -1 };
      if (b >= 0xE0 && b <= 0xEF) return { ok: true, pend: [b], cp: -1 };
      if (b >= 0xF0 && b <= 0xF4) return { ok: true, pend: [b], cp: -1 };
      return { ok: false };
    }
    var lead = pend[0];
    var need = lead <= 0xDF ? 2 : (lead <= 0xEF ? 3 : 4);
    var lo = 0x80;
    var hi = 0xBF;
    if (n === 1) {
      if (lead === 0xE0) lo = 0xA0;
      else if (lead === 0xED) hi = 0x9F;
      else if (lead === 0xF0) lo = 0x90;
      else if (lead === 0xF4) hi = 0x8F;
    }
    if (b < lo || b > hi) return { ok: false };
    var np = pend.concat([b]);
    if (np.length < need) return { ok: true, pend: np, cp: -1 };
    var cp;
    if (need === 2) {
      cp = ((lead & 0x1F) << 6) | (b & 0x3F);
    } else if (need === 3) {
      cp = ((lead & 0x0F) << 12) | ((np[1] & 0x3F) << 6) | (b & 0x3F);
    } else {
      cp = ((lead & 0x07) << 18) | ((np[1] & 0x3F) << 12) | ((np[2] & 0x3F) << 6) | (b & 0x3F);
    }
    if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return { ok: false };
    return { ok: true, pend: EMPTY, cp: cp };
  }

  function feed(st, b, isLast) {
    var r = advance(st.pend, b);
    if (!r.ok) return null;
    if (r.cp < 0) {
      return { pend: r.pend, out: st.out, score: st.score };
    }
    return {
      pend: r.pend,
      out: st.out + cpStr(r.cp),
      score: st.score + charScore(r.cp, st.out, isLast)
    };
  }

  // ===== 7. 束搜索 =====

  function prune(states) {
    if (states.length <= 1) return states;
    states.sort(function (a, b) { return b.score - a.score; });
    var out = [];
    var seen = new Set();
    for (var i = 0; i < states.length && out.length < BEAM; i++) {
      var st = states[i];
      var key = st.pend.join('.') + '|' + st.out.slice(-3);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(st);
    }
    return out;
  }

  // 某个挂起状态在缺口处可插入的字节集合
  function gapBytes(pend) {
    var arr = [];
    if (pend.length === 0) {
      // 可打印 ASCII + 合法 UTF-8 前导字节
      for (var a = 0x20; a <= 0x7E; a++) arr.push(a);
      for (var l = 0xC2; l <= 0xF4; l++) arr.push(l);
      return arr;
    }
    var lead = pend[0];
    var lo = 0x80;
    var hi = 0xBF;
    if (pend.length === 1) {
      if (lead === 0xE0) lo = 0xA0;
      else if (lead === 0xED) hi = 0x9F;
      else if (lead === 0xF0) lo = 0x90;
      else if (lead === 0xF4) hi = 0x8F;
    }
    for (var b = lo; b <= hi; b++) arr.push(b);
    return arr;
  }

  // 返回 { text, gaps, score, avg, confidence } 或 null
  function repair(text) {
    if (typeof text !== 'string') text = text == null ? '' : String(text);
    if (!text) return null;
    var tk = tokenize(text);
    if (!tk) return null;

    var states = [{ pend: EMPTY, out: '', score: 0 }];
    var toks = tk.toks;
    var i;
    for (i = 0; i < toks.length; i++) {
      var tok = toks[i];
      var next = [];
      var s;
      var isLast = i === toks.length - 1;
      if (tok < 0) {
        // 缺口：枚举可能的字节
        for (s = 0; s < states.length; s++) {
          var st = states[s];
          var cand = gapBytes(st.pend);
          for (var c = 0; c < cand.length; c++) {
            var ns = feed(st, cand[c], isLast);
            if (ns) next.push(ns);
          }
        }
      } else {
        for (s = 0; s < states.length; s++) {
          var ns2 = feed(states[s], tok, isLast);
          if (ns2) next.push(ns2);
        }
      }
      if (!next.length) return null;
      states = prune(next);
    }

    // 只保留完整结束的状态
    var finals = [];
    for (i = 0; i < states.length; i++) {
      if (states[i].pend.length === 0) finals.push(states[i]);
    }
    if (!finals.length) return null;
    finals.sort(function (a, b) { return b.score - a.score; });
    var best = finals[0];
    if (!isNaturalOutput(best.out)) return null;

    var chars = Array.from(best.out).length;
    var avg = best.score / Math.max(1, chars);
    var confidence = best.score - (finals.length > 1 ? finals[1].score : best.score - 3);

    return {
      text: best.out,
      gaps: tk.gaps,
      unmappable: tk.unmappable,
      score: best.score,
      avg: avg,
      confidence: confidence
    };
  }

  // ===== 8. 导出 =====

  return {
    repair: repair,
    _internals: {
      tokenize: tokenize,
      charScore: charScore,
      getL1Rank: getL1Rank,
      getWords: getWords
    }
  };
});
