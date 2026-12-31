// 启发式评估脚本（开发/统计用）：统计正常文本误判与乱码修复覆盖率
'use strict';
const path = require('path');
const fs = require('fs');
const G = require(path.join(__dirname, '..', 'gbk.js'));

function rnd(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// ---------- 语料 ----------
const NORMAL_CN = [
  '你好', '世界', '中文', '测试', '我们', '他们', '中国', '北京', '上海', '广州', '深圳',
  '今天天气很好', '明天会下雨吗', '请问洗手间在哪里', '谢谢你', '不客气', '对不起', '没关系',
  '中华人民共和国', '人工智能正在改变世界', '这是一段普通的中文文本',
  '春眠不觉晓，处处闻啼鸟。', '床前明月光，疑是地上霜。', '举头望明月，低头思故乡。',
  '白日依山尽，黄河入海流。欲穷千里目，更上一层楼。',
  '学而时习之，不亦说乎？', '有朋自远方来，不亦乐乎？',
  '编码转换工具', '乱码修复', '网页版转码器', '复古风格', '经典脚本', '零依赖实现',
  '正常中文', '混合文本', '特殊符号', '标点符号', '数字123456', '你好，世界！',
  '（测试）【中文】《书名》', '“引号”和‘单引号’', '省略号……破折号——',
  '价格是100元', '一共365天', '2026年12月31日', '上午9:30开会',
  '我爱北京天安门', '天安门广场', '长城', '故宫博物院', '西湖', '黄山', '长江', '黄河',
  '计算机科学', '数据结构与算法', '操作系统', '计算机网络', '软件工程', '机器学习', '深度学习',
  '你好世界', '世界你好', '测试一下', '一下测试', '中文测试', '测试中文',
  '每', '每时每刻', '每天', '每年', '每日', '每次', '每每', '美', '美好', '美丽',
  '人生若只如初见', '何事秋风悲画扇', '等闲变却故人心', '却道故人心易变',
  '面朝大海，春暖花开', '从明天起，做一个幸福的人',
  '汉字', '漢字', '中文汉字', '生僻字', '犇', '骉', '羴', '鱻',
  '这是一个包含生僻字的名字：李龘', '鎔', '鑫', '淼', '焱', '垚',
  '的一是不了人我在有他这为之大来以个中上们', '到说国和地也子时道出而要于就下得可你年生',
  '啊', '阿', '哎', '爱', '安', '按', '八', '把', '白', '百', '北', '本', '比', '别', '不', '才',
  '好', '号', '和', '很', '后', '回', '会', '家', '见', '叫', '教', '进', '就', '看', '可', '来',
  '了', '里', '没', '们', '明', '那', '你', '年', '跑', '朋', '起', '去', '然', '人', '日', '上',
  '什', '时', '是', '书', '谁', '水', '说', '天', '听', '完', '我', '问', '下', '想', '小', '些',
  '一', '用', '有', '在', '早', '这', '中', '子', '字', '走', '做', '坐', '站', '吃', '喝', '玩',
  '你好吗', '我很好', '他是谁', '这是什么', '为什么', '怎么办', '在哪里', '多少钱', '什么时候',
  '请稍等', '马上就好', '没问题', '好的', '行', '可以', '不可以', '知道了', '明白了',
  '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千', '万', '亿',
  '春夏秋冬', '东南西北', '金木水火土', '风雨雷电', '山川河流', '日月星辰',
  '中文乱码', '乱码转换', '文字编码', '字符集', '字节流', '十六进制', '二进制',
  '这是一段很长的中文段落，用来测试自动判断是否会把正常的中文文本误判为乱码。它包含逗号，句号。还有感叹号！以及问号？以及省略号……还有数字 12345 和英文单词 hello world。',
];
const NORMAL_MIXED = [
  'Hello, world!', 'The quick brown fox jumps over the lazy dog.', 'UTF-8 ↔ GBK',
  'Hello 世界', '你好 world', 'abc你好def', '中文 + English = 混排', 'Windows XP',
  'C:\\Documents and Settings\\user', 'http://example.com/path?a=1&b=2',
  'user@example.com', '1234567890', '!@#$%^&*()_+-=[]{}|;:\'",.<>/?`~',
  ' ', '   ', '\t', '\n', '\r\n', ' \t\n ',
  '价格：€9.99', '€', '€100', '100€', '€ € €', '±×÷≤≥≠∞', '★☆○●◎◇◆□■',
  '😀', '😀😃😄😁😆', '🎉🎊✨', '❤️', '👍🏻', '👨‍👩‍👧‍👦', '🇨🇳', 'Hello 😀 世界', '中文🎉混排',
  'こんにちは', 'こんにちは世界', '日本語', 'カタカナテスト', 'ひらがな', '東京タワー',
  '안녕하세요', '한국어', 'Привет, мир!', 'Русский текст', 'Γειά σου Κόσμε', 'café', 'naïve', 'über', 'résumé',
  'Hello, 世界！你好，world！', '2026-12-31 12:00:00', 'a b c d e f', '1+1=2', 'x²+y²=z²',
  '（全角括号）', 'ＡＢＣ１２３', '　', 'a　b', '…', '—', '·', '、', '。', '《》', '「」',
  '中文，标点！测试？', '中文；分号：冒号', 'Ａ１Ｂ２', '①②③④⑤', 'Ⅰ Ⅱ Ⅲ Ⅳ', 'α β γ δ', 'А Б В Г',
];
const NORMAL_OTHER = [
  // 正常非中文文本（含拉丁/西里尔/日文/韩文/emoji），应当走 garble 而不是 fix
  'Привет', 'Москва', 'Санкт-Петербург', 'Греция', 'Ελλάδα', 'שלום עולם', 'مرحبا بالعالم',
  '日本語のテキストです', '东京の天気', '韩国语', '한국어 텍스트', 'tiếng việt', 'ภาษาไทย',
  'Über allen Gipfeln ist Ruh', 'L\'été est arrivé', '¿Qué tal?', '¡Hola!', 'Café au lait',
];

function buildMojibake(s) { return G.toMojibake(s); }

// ---------- 评估 ----------
function evalNormal(label, list) {
  const stats = { total: 0, garble: 0, none: 0, empty: 0, fix: 0, lossy: 0, bad: [] };
  for (const s of list) {
    if (!s) continue;
    const r = G.autoConvert(s);
    stats.total++;
    stats[r.direction] = (stats[r.direction] || 0) + 1;
    if (r.direction === 'fix' || r.direction === 'lossy') {
      // 只有结果与输入相同且未破坏才算可接受？
      stats.bad.push({ s, d: r.direction, out: r.output, label: r.label, note: r.note });
    } else if (r.direction === 'garble') {
      // 验证 garble 输出确实等于 toMojibake
      if (r.output !== G.toMojibake(s)) stats.bad.push({ s, d: 'garble-mismatch' });
    }
  }
  console.log(`\n[正常文本: ${label}] total=${stats.total} garble=${stats.garble} none=${stats.none} empty=${stats.empty} FIX=${stats.fix} LOSSY=${stats.lossy}`);
  for (const b of stats.bad.slice(0, 15)) console.log('   误判:', JSON.stringify(b.s), '->', b.d, JSON.stringify(b.out), b.note || '');
  return stats;
}

function evalMojibake(label, list, external) {
  const stats = { total: 0, fix: 0, lossy: 0, garble: 0, none: 0, empty: 0, exactBack: 0, bad: [], lossySamples: [] };
  for (const s of list) {
    if (!s) continue;
    let m = G.toMojibake(s);
    if (external) {
      // 模拟 Chrome TextDecoder('gbk') 的外部乱码：去掉无损标记（普通 U+FFFD/U+3000/€）
      m = stripMarks(m);
    }
    stats.total++;
    const r = G.autoConvert(m);
    stats[r.direction] = (stats[r.direction] || 0) + 1;
    if (r.direction === 'fix') {
      if (r.output === s) stats.exactBack++;
      else {
        stats.bad.push({ s, m, d: 'fix-wrong-out', out: r.output });
      }
    } else if (r.direction === 'lossy') {
      stats.lossySamples.push({ s, m, out: r.output, note: r.note });
      if (r.output === s) stats.exactBack++;
    } else {
      stats.bad.push({ s, m, d: r.direction, out: r.output });
    }
  }
  console.log(`\n[乱码: ${label}${external ? ' (外部/无标记)' : ''}] total=${stats.total} fix=${stats.fix} lossy=${stats.lossy} GARBLE=${stats.garble} none=${stats.none} empty=${stats.empty} 还原正确=${stats.exactBack}`);
  for (const b of stats.bad.slice(0, 12)) console.log('   未修复/错误:', JSON.stringify(b.s), 'm=', JSON.stringify(b.m), 'd=', b.d, 'out=', JSON.stringify(b.out));
  if (stats.lossySamples.length) {
    for (const b of stats.lossySamples.slice(0, 6)) console.log('   lossy样例:', JSON.stringify(b.s), 'm=', JSON.stringify(b.m), 'out=', JSON.stringify(b.out), '|', b.note);
  }
  return stats;
}

// 去掉所有无损标记（U+E0100..U+E01EF）：模拟 Chrome TextDecoder('gbk') 的可见结果
function stripMarks(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    const cp = s.codePointAt(i);
    if (cp >= 0xE0100 && cp <= 0xE01EF) { i += 2; continue; }
    out += String.fromCodePoint(cp);
    i += cp > 0xFFFF ? 2 : 1;
  }
  return out;
}

// ---------- 随机正常中文（最坏情况压力测试）----------
function randomGB2312(seed, count, lenMin, lenMax, opts) {
  const table = G._internals.getTable();
  const div = opts && opts.div;
  const l1 = [], l2 = [], all = [];
  // 从表构建 GB2312 一级/二级汉字表
  for (let p = 0; p < 23940; p++) {
    const lead = 0x81 + Math.floor(p / 190);
    const off = p % 190;
    const trail = off < 63 ? 0x40 + off : 0x41 + off;
    if (trail < 0xA1 || trail > 0xFE) continue;
    const cp = table[p];
    if (lead >= 0xB0 && lead <= 0xD7) l1.push(cp);
    else if (lead >= 0xD8 && lead <= 0xF7) l2.push(cp);
    if (lead >= 0xB0 && lead <= 0xF7) all.push(cp);
  }
  const R = rnd(seed);
  const out = [];
  for (let i = 0; i < count; i++) {
    const n = lenMin + Math.floor(R() * (lenMax - lenMin + 1));
    let s = '';
    for (let k = 0; k < n; k++) {
      const r = R();
      let cp;
      if (div === 'l2heavy') cp = r < 0.7 ? l2[Math.floor(R() * l2.length)] : l1[Math.floor(R() * l1.length)];
      else if (div === 'mixed') cp = r < 0.5 ? l2[Math.floor(R() * l2.length)] : l1[Math.floor(R() * l1.length)];
      else cp = r < 0.05 ? l2[Math.floor(R() * l2.length)] : l1[Math.floor(R() * l1.length)];
      s += String.fromCharCode(cp);
    }
    out.push(s);
  }
  return out;
}

// ================== 执行 ==================
const allNormal = NORMAL_CN.concat(NORMAL_MIXED, NORMAL_OTHER);
evalNormal('精选中文/混排/其他', allNormal);

for (const lenMax of [1, 2, 3, 4, 6]) {
  const rndList = randomGB2312(1000 + lenMax, 20000, lenMax, lenMax);
  evalNormal(`随机一级汉字 len=${lenMax}`, rndList);
}
for (const div of ['mixed', 'l2heavy']) {
  const rndList = randomGB2312(2000, 20000, 1, 4, { div });
  evalNormal(`随机汉字(${div}) len=1..4`, rndList);
}

evalMojibake('精选中文/混排/其他', allNormal, false);
evalMojibake('精选中文/混排/其他', allNormal, true);
evalMojibake('随机一级汉字 len=1..5', randomGB2312(3000, 5000, 1, 5), false);
evalMojibake('随机一级汉字 len=1..5', randomGB2312(3003, 5000, 1, 5), true);
evalMojibake('随机汉字(mixed) len=1..5', randomGB2312(3001, 3000, 1, 5, { div: 'mixed' }), false);
evalMojibake('随机汉字(mixed) len=1..5', randomGB2312(3002, 3000, 1, 5, { div: 'mixed' }), true);
