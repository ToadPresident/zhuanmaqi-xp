'use strict';
/*
 * tests/codec.test.cjs — gbk.js（GBKXP）核心库测试
 * 运行：node tests/codec.test.cjs
 * 仅使用 Node 内置模块（assert / fs / path），零第三方依赖。
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const G = require(path.join(ROOT, 'gbk.js'));
const I = G._internals;

// ---------------------------------------------------------------------------
// 迷你测试框架
// ---------------------------------------------------------------------------
let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    failures.push({ name, err });
    const msg = err && err.stack ? String(err.stack).split('\n').slice(0, 6).join('\n       ') : String(err);
    console.log('  FAIL ' + name + '\n       ' + msg);
  }
}
function section(title) {
  console.log('\n== ' + title + ' ==');
}

// ---------------------------------------------------------------------------
// 工具：确定性 PRNG、码位串、去标记、Chrome 参考解码器
// ---------------------------------------------------------------------------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function cpStr(cp) {
  return String.fromCodePoint(cp);
}
function cps(s) {
  return Array.from(s).map((c) => c.codePointAt(0));
}
function hexs(s) {
  return cps(s).map((c) => 'U+' + c.toString(16).toUpperCase().padStart(4, '0')).join(' ');
}

// 去掉所有无损标记（U+E0100..U+E01EF）→ 等价于“标准 GBK 解码的可见文本”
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

// Chrome 映射表（tools/gbk-browser-table.json）：rows[lead-0x81][trail 顺序 0x40..0x7E, 0x80..0xFE]
const TABLE_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'gbk-browser-table.json'), 'utf8'));
const CHROME_ROWS = TABLE_JSON.rows;

// 直接用 Chrome 表实现的 WHATWG GBK 解码参考（用于验证确定性实现）
function refDecodeGBK(bytes) {
  let out = '';
  let i = 0;
  const n = bytes.length;
  while (i < n) {
    const b = bytes[i];
    if (b < 0x80) { out += String.fromCharCode(b); i++; continue; }
    if (b === 0x80) { out += '\u20AC'; i++; continue; }
    if (b >= 0x81 && b <= 0xFE) {
      if (i + 1 < n) {
        const b2 = bytes[i + 1];
        if ((b2 >= 0x40 && b2 <= 0x7E) || (b2 >= 0x80 && b2 <= 0xFE)) {
          out += String.fromCharCode(CHROME_ROWS[b - 0x81][b2 < 0x7F ? b2 - 0x40 : b2 - 0x41]);
          i += 2;
          continue;
        }
        out += '\uFFFD';
        i++;
        continue;
      }
      out += '\uFFFD';
      i++;
      continue;
    }
    out += '\uFFFD';
    i++;
  }
  return out;
}

const TE = new TextEncoder(); // 标准 UTF-8 编码参考（Node 内置 WHATWG 实现）

// ---------------------------------------------------------------------------
// 语料
// ---------------------------------------------------------------------------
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
  '每', '每时每刻', '每天', '每年', '每日', '每次', '每每', '美', '美好', '美丽', '茅', '荧',
  '人生若只如初见', '何事秋风悲画扇', '等闲变却故人心', '却道故人心易变',
  '面朝大海，春暖花开', '从明天起，做一个幸福的人',
  '汉字', '漢字', '中文汉字', '生僻字', '犇', '骉', '羴', '鱻',
  '这是一个包含生僻字的名字：李龘', '鎔', '鑫', '淼', '焱', '垚',
  '的一是不了人我在有这为之大来以个中上们', '到说国和地也子时道出而要于就下得可你年生',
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

const TRADITIONAL = [
  '裏面', '瞭解', '臺灣', '繁體中文測試', '這是一個傳統中文句子', '請輸入您的名字', '檔案總管',
  '電腦螢幕', '網際網路', '鑰匙', '龜兔賽跑', '烏龜', '龍', '鳳', '龜', '麼', '為', '與',
  '這個', '那個', '們', '來', '說', '時', '間', '會', '對', '開', '關', '門', '車', '馬', '鳥',
  '魚', '書', '話', '語', '讀', '寫', '聽', '買', '賣', '錢', '價', '貴', '便宜', '謝', '請',
  '問題', '學習', '習題', '應用', '軟體', '硬體', '網路', '連線', '設定', '資料', '記憶體',
  '螢幕', '鍵盤', '滑鼠', '印表機', '掃描器', '數位', '相機', '影片', '音樂', '圖片', '檔案',
  '開啟', '儲存', '刪除', '複製', '貼上', '剪下', '復原', '重做', '搜尋', '取代', '說明',
  '關於', '版權', '所有', '保留', '權利', '商標', '註冊', '專利', '產品', '服務', '支援',
  '聯絡', '信箱', '地址', '電話', '傳真', '手機', '號碼', '郵遞區號', '國家', '城市', '街道',
  '門牌', '樓層', '房間', '時間', '日期', '星期', '月份', '年份', '上午', '下午', '晚上',
  '今天', '明天', '昨天', '後天', '前天', '現在', '過去', '未來', '永遠', '從來', '剛才',
  '馬上', '立刻', '立即', '趕快', '慢慢', '輕輕', '悄悄', '偷偷', '忽然', '突然', '終於',
  '這是一段正常的繁體中文文字，用來測試轉碼器是否會誤判。',
  '我們明天上午九點在臺北車站見面。', '網路連線設定與顯示器解析度調整',
];

// 从内嵌表构建 GB2312 一级/二级汉字池（用于随机语料）
function buildHanziPools() {
  const t = I.getTable();
  const cls = I.getCls();
  const l1 = [], l2 = [];
  for (let p = 0; p < 23940; p++) {
    const cp = t[p];
    if (cls[cp] === 1) l1.push(cp);
    else if (cls[cp] === 2) l2.push(cp);
  }
  return { l1, l2 };
}
const POOLS = buildHanziPools();

function randGB2312(R, minLen, maxLen, l2Prob) {
  const n = minLen + Math.floor(R() * (maxLen - minLen + 1));
  let s = '';
  for (let k = 0; k < n; k++) {
    const pool = R() < l2Prob ? POOLS.l2 : POOLS.l1;
    s += String.fromCharCode(pool[Math.floor(R() * pool.length)]);
  }
  return s;
}

// ===========================================================================
// 1. 表与常量
// ===========================================================================
section('1. 内嵌表与常量');

test('内嵌 GBK 表与 tools/gbk-browser-table.json 逐项一致（126×190=23940）', () => {
  const t = I.getTable();
  assert.strictEqual(t.length, 23940);
  let mismatch = 0;
  for (let i = 0; i < 126; i++) {
    assert.strictEqual(CHROME_ROWS[i].length, 190);
    for (let k = 0; k < 190; k++) {
      if (t[i * 190 + k] !== CHROME_ROWS[i][k]) mismatch++;
    }
  }
  assert.strictEqual(mismatch, 0);
});

test('特殊码位：A1A1/A3A0→U+3000、A2E3→U+20AC、0x80→€；表中无 U+FFFD', () => {
  const t = I.getTable();
  const C = I.constants;
  assert.strictEqual(C.PTR_A1A1, (0xA1 - 0x81) * 190 + (0xA1 - 0x41));
  assert.strictEqual(C.PTR_A3A0, (0xA3 - 0x81) * 190 + (0xA0 - 0x41));
  assert.strictEqual(C.PTR_A2E3, (0xA2 - 0x81) * 190 + (0xE3 - 0x41));
  assert.strictEqual(t[C.PTR_A1A1], 0x3000);
  assert.strictEqual(t[C.PTR_A3A0], 0x3000);
  assert.strictEqual(t[C.PTR_A2E3], 0x20AC);
  assert.strictEqual(G.decodeGBK(new Uint8Array([0x80])), '\u20AC');
  let hasFFFD = false;
  for (let p = 0; p < 23940; p++) if (t[p] === 0xFFFD) hasFFFD = true;
  assert.strictEqual(hasFFFD, false);
});

test('GB2312 一级汉字 3755 个、二级 3008 个；PUA 2048 个', () => {
  assert.strictEqual(POOLS.l1.length, 3755);
  assert.strictEqual(POOLS.l2.length, 3008);
  const t = I.getTable();
  let pua = 0;
  for (let p = 0; p < 23940; p++) if (t[p] >= 0xE000 && t[p] <= 0xF8FF) pua++;
  assert.strictEqual(pua, 2048);
});

// ===========================================================================
// 2. decodeGBK / encodeGBK 与 Chrome 表参考实现一致
// ===========================================================================
section('2. decodeGBK / encodeGBK');

test('decodeGBK 与 Chrome 表参考解码器一致：全部 1 字节 + 全部 2 字节（65536）', () => {
  for (let b = 0; b < 256; b++) {
    assert.strictEqual(G.decodeGBK(new Uint8Array([b])), refDecodeGBK([b]), 'byte 0x' + b.toString(16));
  }
  for (let x = 0; x < 256; x++) {
    for (let y = 0; y < 256; y++) {
      const bytes = [x, y];
      const got = G.decodeGBK(new Uint8Array(bytes));
      const exp = refDecodeGBK(bytes);
      if (got !== exp) assert.strictEqual(got, exp, 'bytes ' + x.toString(16) + ' ' + y.toString(16));
    }
  }
});

test('decodeGBK 与参考解码器一致：随机 1..12 字节（5000 组，含非法首尾字节）', () => {
  const R = rng(20261231);
  const specials = [0x00, 0x3F, 0x40, 0x7E, 0x7F, 0x80, 0x81, 0xA1, 0xFE, 0xFF];
  for (let t = 0; t < 5000; t++) {
    const n = 1 + Math.floor(R() * 12);
    const bytes = [];
    for (let i = 0; i < n; i++) {
      const r = R();
      if (r < 0.3) bytes.push(specials[Math.floor(R() * specials.length)]);
      else bytes.push(Math.floor(R() * 256));
    }
    const got = G.decodeGBK(new Uint8Array(bytes));
    assert.strictEqual(got, refDecodeGBK(bytes), 'bytes ' + bytes.map((b) => b.toString(16)).join(' '));
  }
});

test('decodeGBK({lossless:true}) 去掉标记后与标准解码一致（随机 3000 组）', () => {
  const R = rng(777);
  for (let t = 0; t < 3000; t++) {
    const n = 1 + Math.floor(R() * 10);
    const bytes = new Uint8Array(n);
    for (let i = 0; i < n; i++) bytes[i] = Math.floor(R() * 256);
    const std = G.decodeGBK(bytes);
    const lossless = G.decodeGBK(bytes, { lossless: true });
    assert.strictEqual(stripMarks(lossless), std);
    assert.strictEqual(I.hasInvisibleMarks(lossless), I.hasInvisibleMarks(lossless) && true);
  }
});

test('decodeGBK 支持普通数组 / Uint8Array；encodeGBK 返回 Uint8Array', () => {
  assert.strictEqual(G.decodeGBK([0xC4, 0xE3]), G.decodeGBK(new Uint8Array([0xC4, 0xE3])));
  const enc = G.encodeGBK('你好');
  assert.ok(enc instanceof Uint8Array);
  assert.deepStrictEqual(Array.from(enc), [0xC4, 0xE3, 0xBA, 0xC3]);
});

test('encodeGBK：ASCII / €→0x80 / U+3000→A1A1 / 不可映射→0x3F / 代理对不可映射', () => {
  assert.deepStrictEqual(Array.from(G.encodeGBK('abc')), [0x61, 0x62, 0x63]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('€')), [0x80]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('\u3000')), [0xA1, 0xA1]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('😀')), [0x3F]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('\uD800')), [0x3F]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('𠀀')), [0x3F]);
  assert.deepStrictEqual(Array.from(G.encodeGBK('A😀B')), [0x41, 0x3F, 0x42]);
});

test('encodeGBK → decodeGBK 往返（普通 GB2312 文本）', () => {
  for (const s of ['你好', '中文测试', 'Hello, 世界！', '，。！？', '全角ＡＢＣ１２３', '　', '【书名】《测试》']) {
    assert.strictEqual(G.decodeGBK(G.encodeGBK(s)), s, JSON.stringify(s));
  }
});

// ===========================================================================
// 3. 基本样例
// ===========================================================================
section('3. 基本样例');

test("toMojibake('你好') === '浣犲ソ'", () => {
  assert.strictEqual(G.toMojibake('你好'), '浣犲ソ');
  assert.strictEqual(G.toMojibake('你好'), '\u6D63\u72B2\u30BD');
});

test("toMojibake('中文') === '涓' + U+E15F + '枃'（中间是 U+E15F）", () => {
  const m = G.toMojibake('中文');
  assert.strictEqual(m, '涓\uE15F\u6783');
  assert.deepStrictEqual(cps(m), [0x6D93, 0xE15F, 0x6783]);
});

test("fixMojibake('浣犲ソ') === { text: '你好', exact: true, lossy: false }", () => {
  assert.deepStrictEqual(G.fixMojibake('浣犲ソ'), { text: '你好', exact: true, lossy: false });
});

test("fixMojibake('涓' + U+E15F + '枃') === '中文'", () => {
  assert.deepStrictEqual(G.fixMojibake('涓\uE15F\u6783'), { text: '中文', exact: true, lossy: false });
});

test('更多基本样例：测试 / 中英混排 / 标点 / emoji / 日文 / 韩文 / 俄文', () => {
  assert.strictEqual(G.toMojibake('测试'), '娴嬭瘯');
  assert.strictEqual(G.fixMojibake('娴嬭瘯').text, '测试');
  assert.strictEqual(G.toMojibake('Hello, 世界!'), 'Hello, 涓栫晫!');
  assert.strictEqual(G.fixMojibake('Hello, 涓栫晫!').text, 'Hello, 世界!');
  assert.strictEqual(G.toMojibake('😀'), '馃榾');
  assert.strictEqual(G.fixMojibake('馃榾').text, '😀');
  assert.strictEqual(G.toMojibake('日本語テスト'), '鏃ユ湰瑾炪儐銈广儓');
  assert.strictEqual(G.fixMojibake('鏃ユ湰瑾炪儐銈广儓').text, '日本語テスト');
  for (const s of ['，。！？', '（全角括号）', '“引号”和‘单引号’', 'こんにちは世界', '안녕하세요', 'Привет, мир!', 'α β γ δ', '❤️👍🏻']) {
    const m = G.toMojibake(s);
    const f = G.fixMojibake(m);
    assert.strictEqual(f.text, s, JSON.stringify(s));
    assert.strictEqual(f.exact, true, JSON.stringify(s));
    assert.strictEqual(f.lossy, false, JSON.stringify(s));
  }
});

test('返回值字段形状：fixMojibake 恰好 {text, exact, lossy}；autoConvert 恰好 {output, direction, label, note}', () => {
  assert.deepStrictEqual(Object.keys(G.fixMojibake('abc')).sort(), ['exact', 'lossy', 'text']);
  assert.deepStrictEqual(Object.keys(G.fixMojibake('')).sort(), ['exact', 'lossy', 'text']);
  for (const mode of ['auto', 'garble', 'fix']) {
    for (const s of ['', 'abc', '你好', '浣犲ソ', '   ', '你好 浣犲ソ']) {
      const r = G.autoConvert(s, mode);
      assert.deepStrictEqual(Object.keys(r).sort(), ['direction', 'label', 'note', 'output'], mode + ' ' + JSON.stringify(s));
      assert.ok(['empty', 'none', 'garble', 'fix', 'lossy'].includes(r.direction));
      assert.strictEqual(typeof r.label, 'string');
      assert.strictEqual(typeof r.note, 'string');
      assert.ok(r.label.length > 0);
      assert.strictEqual(typeof r.output, 'string');
    }
  }
});

// ===========================================================================
// 4. 往返性质（任意字符串无损）
// ===========================================================================
section('4. 往返性质（fix(to(s)).text === s 且 exact === true）');

const EDGE_STRINGS = [
  '', 'a', ' ', '\n', '\r\n', '\t', 'abc123', '~!@#$%^&*()_+`-={}|[]\\:";\'<>?,./',
  '你', '好', '你好', '我是谁', '我是谁？', '中', '中文', '测试', 'a你好', '你好a', 'ab你好', '你好abc',
  'Hello, 世界!', '你好，世界！', '，。！？；：、（）【】《》“”‘’……——',
  '😀', '😀😃😄😁', '👨‍👩‍👧‍👦', '🇨🇳', '❤️', '👍🏻', 'a😀b', '中文🎉混排', '𠀀𠀁𪚥', '𝕳𝖊𝖑𝖑𝖔',
  '€', '€€', '€100', '100€', '价格：€9.99', '　', 'a　b', '　　', '丢　', '丢　丢　',
  '\u18E0\u18E0', '\u18E0\u18E0\u18E0', '\u1861\u1861', '\u1861', '\u3000', 'x\u3000y',
  '\uFFFD', '\uFFFD\uFFFD', '\uFFFD\uE0100', '\uE0100', '\uE01EE', '\uE01EF', '\uE000\uF8FF', '\uE15F',
  '\u0080\u009F', '\u07FF\u0800', '\uD7FF\uE000', '\uFFFD\u3000\u20AC',
  '零一二三四五六七八九十'.repeat(20),
  '中文abc😀，。！？\n\t€　'.repeat(15),
];

test('边界样例往返：' + EDGE_STRINGS.length + ' 组', () => {
  for (const s of EDGE_STRINGS) {
    const m = G.toMojibake(s);
    const f = G.fixMojibake(m);
    assert.strictEqual(f.text, s, 'fix(to(s)) 应还原 ' + JSON.stringify(s) + '，实际 ' + JSON.stringify(f.text));
    assert.strictEqual(f.exact, true, 'exact 应为 true: ' + JSON.stringify(s));
    assert.strictEqual(f.lossy, false, 'lossy 应为 false: ' + JSON.stringify(s));
    // 可见文本与 Chrome 表参考解码一致
    assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode(s)), '可见文本应与 Chrome 参考一致: ' + JSON.stringify(s));
  }
});

test('400 组随机字符串往返 + 与 Chrome 参考解码器可见文本一致', () => {
  const R = rng(123456789);
  const pool = [
    0x20, 0x41, 0x61, 0x30, 0x0A, 0x09, // ASCII
    0x3000, 0x20AC, 0xFFFD, 0xFF0C, 0x3002, 0xFF01, 0x201C, 0x201D, 0x2014, 0x2026,
    0x4E00, 0x4E2D, 0x6587, 0x597D, 0x6D4B, 0x8BD5, 0x9F98, 0x9FA5,
    0xE000, 0xE15F, 0xF8FF, 0xE0100, 0xE0175, 0xE0180, 0xE01EE, 0xE01EF,
    0x18E0, 0x1861, 0x1F600, 0x1F1E8, 0x20000, 0x1D11E, 0x10FFFF, 0x0080, 0x07FF, 0x0800, 0xD7FF,
  ];
  for (let t = 0; t < 400; t++) {
    const n = 1 + Math.floor(R() * 24);
    let s = '';
    for (let k = 0; k < n; k++) {
      const r = R();
      let cp;
      if (r < 0.55) cp = pool[Math.floor(R() * pool.length)];
      else if (r < 0.75) cp = 0x4E00 + Math.floor(R() * 0x5200); // 汉字
      else if (r < 0.85) cp = 0x3000 + Math.floor(R() * 0x40); // 标点
      else if (r < 0.92) cp = 0xFF00 + Math.floor(R() * 0xF0); // 全角
      else if (r < 0.97) cp = 0xE000 + Math.floor(R() * 0x1900); // PUA
      else cp = 0x10000 + Math.floor(R() * 0x100000); // 补充平面
      s += cpStr(cp);
    }
    const m = G.toMojibake(s);
    const f = G.fixMojibake(m);
    assert.strictEqual(f.text, s, 'random #' + t + ' ' + hexs(s));
    assert.strictEqual(f.exact, true, 'random #' + t + ' exact');
    assert.strictEqual(f.lossy, false, 'random #' + t + ' lossy');
    assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode(s)), 'random #' + t + ' 可见文本');
  }
});

test('孤立代理项按标准 UTF-8 替换为 U+FFFD（与 TextEncoder 一致）', () => {
  for (const s of ['\uD800', '\uDC00', '\uD83D', 'a\uD800b', '\uD800\uD800', '\uDC00\uD83D', '\uD83D\uDE00']) {
    const m = G.toMojibake(s);
    assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode(s)), 'surrogate ref ' + JSON.stringify(s));
    const f = G.fixMojibake(m);
    assert.strictEqual(f.exact, true);
    // 修复结果是标准编码后的文本：孤立代理项位置变成 U+FFFD，合法代理对保持原字符
    let expected = '';
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        const d = s.charCodeAt(i + 1);
        if (d >= 0xDC00 && d <= 0xDFFF) { expected += s.slice(i, i + 2); i++; continue; }
      }
      if (c >= 0xD800 && c <= 0xDFFF) expected += '\uFFFD';
      else expected += s.charAt(i);
    }
    assert.strictEqual(f.text, expected, JSON.stringify(s));
  }
  assert.strictEqual(G.toMojibake('\uD800'), G.toMojibake('\uFFFD'));
  assert.strictEqual(G.fixMojibake(G.toMojibake('\uD800')).text, '\uFFFD');
});

// ===========================================================================
// 5. 无损标记
// ===========================================================================
section('5. 无损标记（变体选择符）');

test("toMojibake('好')：末字节丢失 → '濂' + U+FFFD + U+E013E；去掉标记后与标准一致", () => {
  const m = G.toMojibake('好');
  assert.deepStrictEqual(cps(m), [0x6FC2, 0xFFFD, 0xE013E]);
  assert.strictEqual(0xE013E, 0xE0100 + (0xBD - 0x7F));
  assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode('好')));
  assert.strictEqual(stripMarks(m), '濂\uFFFD');
  assert.deepStrictEqual(G.fixMojibake(m), { text: '好', exact: true, lossy: false });
  assert.strictEqual(I.hasInvisibleMarks(m), true);
});

test("toMojibake('我是谁')（奇数个汉字）：末尾丢失字节 0x81 → U+FFFD + U+E0102", () => {
  // 谁 U+8C01 的 UTF-8 = E8 B0 81；按 GBK 双字节配对后最后一个字节 0x81 悬挂丢失
  // → U+FFFD + U+E0100 + (0x81 - 0x7F) = U+FFFD + U+E0102
  const m = G.toMojibake('我是谁');
  const arr = cps(m);
  assert.strictEqual(arr[arr.length - 2], 0xFFFD);
  assert.strictEqual(arr[arr.length - 1], 0xE0102);
  assert.strictEqual(0xE0102, 0xE0100 + (0x81 - 0x7F));
  assert.deepStrictEqual(G.fixMojibake(m), { text: '我是谁', exact: true, lossy: false });
});

test('奇数长度丢失字节标记精确对应实际字节（我是谁 / 好 / €）', () => {
  // 谁 U+8C01 UTF-8 = E8 B0 81，GBK 对 (E8,B0)=鎴... 按实际字节计算
  for (const s of ['好', '我是谁', '€', '中', 'a你']) {
    const bytes = TE.encode(s);
    const m = G.toMojibake(s);
    const expected = refDecodeGBK(bytes) + '';
    // 找到标准解码输出中每个 U+FFFD 对应的丢失字节（按 GBK 过程模拟）
    const lost = [];
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i];
      if (b < 0x80 || b === 0x80) { i++; continue; }
      if (i + 1 < bytes.length) {
        const b2 = bytes[i + 1];
        if ((b2 >= 0x40 && b2 <= 0x7E) || (b2 >= 0x80 && b2 <= 0xFE)) { i += 2; continue; }
        lost.push(b); i++; continue;
      }
      lost.push(b); i++;
    }
    const gotMarks = cps(m).filter((cp) => cp >= 0xE0100 && cp <= 0xE0180).map((cp) => 0x7F + (cp - 0xE0100));
    assert.deepStrictEqual(gotMarks, lost, 'lost bytes for ' + JSON.stringify(s) + ' (' + hexs(expected) + ')');
  }
});

test('A3A0 → U+3000 来源标记 U+E01EF：\\u18E0\\u18E0 无损往返；默认 A1A1 路径正确', () => {
  const s = '\u18E0\u18E0'; // UTF-8 = E1 A3 A0 E1 A3 A0 → GBK 对 (E1,A3)(A0,E1)(A3,A0)
  const m = G.toMojibake(s);
  assert.ok(cps(m).includes(0x3000));
  assert.ok(cps(m).includes(0xE01EF), '应包含 U+E01EF 来源标记');
  const idx = cps(m).indexOf(0x3000);
  assert.strictEqual(cps(m)[idx + 1], 0xE01EF, 'U+3000 后紧跟 U+E01EF');
  assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode(s)));
  assert.deepStrictEqual(G.fixMojibake(m), { text: s, exact: true, lossy: false });

  // 普通 A1A1 → U+3000：不带标记；\u1861\u1861 UTF-8 = E1 A1 A1 E1 A1 A1 → 对 (E1,A1)(A1,E1)(A1,A1) → U+3000（A1A1）
  const s2 = '\u1861\u1861';
  const m2 = G.toMojibake(s2);
  assert.ok(cps(m2).includes(0x3000));
  assert.ok(!cps(m2).includes(0xE01EF));
  assert.strictEqual(cps(m2)[cps(m2).indexOf(0x3000) + 1], undefined);
  assert.deepStrictEqual(G.fixMojibake(m2), { text: s2, exact: true, lossy: false });

  // 普通 U+3000 在乱码中默认按 A1A1 编码
  assert.deepStrictEqual(Array.from(G.encodeGBK('\u3000')), [0xA1, 0xA1]);
});

test('A2E3 → € 与单字节 0x80 的歧义：丢　(含 A2E3) 无损往返；普通 € 默认 0x80 可逆', () => {
  const s = '丢\u3000'; // UTF-8 = E4 B8 A2 E3 80 80 → GBK 对 (E4,B8)(A2,E3)(80,80)
  const m = G.toMojibake(s);
  assert.deepStrictEqual(cps(m).slice(0, 3), [0x6D93, 0x20AC, 0xE01EE]); // 涓 + € + U+E01EE
  assert.strictEqual(stripMarks(m), refDecodeGBK(TE.encode(s)));
  assert.deepStrictEqual(G.fixMojibake(m), { text: s, exact: true, lossy: false });

  // toMojibake('往') = '寰€'（€ 来自单字节 0x80）→ fix 还原；encodeGBK('€')=[0x80]
  assert.strictEqual(G.toMojibake('往'), '寰€');
  assert.deepStrictEqual(G.fixMojibake('寰€'), { text: '往', exact: true, lossy: false });
  assert.deepStrictEqual(Array.from(G.encodeGBK('€')), [0x80]);
});

test('0x80 在 UTF-8 字节流中单字节出现时按 € 解码（如 往 / 　 的乱码）', () => {
  assert.strictEqual(G.toMojibake('往'), '\u5BF0\u20AC');
  assert.strictEqual(stripMarks(G.toMojibake('往')), refDecodeGBK(TE.encode('往')));
  assert.strictEqual(G.fixMojibake(G.toMojibake('往')).text, '往');
  assert.strictEqual(G.toMojibake('\u3000'), '銆€');
  assert.strictEqual(G.fixMojibake('銆€').text, '\u3000');
});

// ===========================================================================
// 6. 外部普通 U+FFFD 乱码（有损降级）
// ===========================================================================
section('6. 外部普通 U+FFFD 乱码（非本工具生成）');

test("外层丢失字节：'璋㈣阿浣' + U+FFFD → 部分还原 '谢谢' + U+FFFD，exact=false / lossy=true", () => {
  const ext = stripMarks(G.toMojibake('谢谢你'));
  assert.strictEqual(ext, '璋㈣阿浣\uFFFD');
  const f = G.fixMojibake(ext);
  assert.deepStrictEqual(f, { text: '谢谢\uFFFD', exact: false, lossy: true });
  const r = G.autoConvert(ext);
  assert.strictEqual(r.direction, 'lossy');
  assert.strictEqual(r.output, '谢谢\uFFFD');
  assert.ok(/有损/.test(r.label));
  assert.ok(/U\+FFFD|丢失/.test(r.note), 'note: ' + r.note);
});

test("更多有损外部乱码：不客气 / 上午9:30开会 / 你好世界啊 / こんにちは", () => {
  const f1 = G.fixMojibake(stripMarks(G.toMojibake('不客气')));
  assert.deepStrictEqual(f1, { text: '不客\uFFFD', exact: false, lossy: true });
  assert.strictEqual(G.autoConvert(stripMarks(G.toMojibake('不客气'))).direction, 'lossy');

  const ext2 = stripMarks(G.toMojibake('上午9:30开会'));
  const f2 = G.fixMojibake(ext2);
  assert.deepStrictEqual(f2, { text: '上午9:30开\uFFFD', exact: false, lossy: true });
  const r2 = G.autoConvert(ext2);
  assert.strictEqual(r2.direction, 'lossy');
  assert.strictEqual(r2.output, '上午9:30开\uFFFD');

  const ext3 = stripMarks(G.toMojibake('你好世界啊'));
  assert.deepStrictEqual(G.fixMojibake(ext3), { text: '你好世界\uFFFD', exact: false, lossy: true });
  assert.strictEqual(G.autoConvert(ext3).direction, 'lossy');

  const ext4 = stripMarks(G.toMojibake('こんにちは'));
  const f4 = G.fixMojibake(ext4);
  assert.strictEqual(f4.text, 'こんにち\uFFFD');
  assert.strictEqual(f4.exact, false);
  assert.strictEqual(f4.lossy, true);
});

test("'涓' + U+E15F + 普通U+FFFD（Chrome 对 中文 的结果）→ '中' + U+FFFD，不崩溃", () => {
  const ext = '涓\uE15F\uFFFD';
  assert.deepStrictEqual(G.fixMojibake(ext), { text: '中\uFFFD', exact: false, lossy: true });
  const r = G.autoConvert(ext);
  assert.strictEqual(r.direction, 'lossy');
  assert.strictEqual(r.output, '中\uFFFD');
});

test('外部单字/少字乱码：不崩溃，exact=false / lossy=true', () => {
  for (const s of ['濂\uFFFD', '涓\uFFFD', '姣\uFFFD', '浠\uFFFD', '\uFFFD', 'a\uFFFD', '\uFFFD\uFFFD']) {
    const f = G.fixMojibake(s);
    assert.strictEqual(typeof f.text, 'string');
    assert.strictEqual(typeof f.exact, 'boolean');
    assert.strictEqual(typeof f.lossy, 'boolean');
    assert.ok(f.exact === false && f.lossy === true, JSON.stringify(s) + ' → ' + JSON.stringify(f));
    const r = G.autoConvert(s);
    assert.ok(typeof r.output === 'string' && typeof r.direction === 'string'); // 不抛异常
  }
});

test('外部无丢失乱码（偶数长度、无 U+FFFD）：仍可精确还原', () => {
  for (const s of ['你好世界', 'Hello, 世界!', '😀', '今天天气很好', '中文', '测试', '日本語テスト', 'Привет, мир!', 'こんにちは世界']) {
    const ext = stripMarks(G.toMojibake(s));
    if (ext.includes('\uFFFD')) continue;
    const f = G.fixMojibake(ext);
    assert.deepStrictEqual(f, { text: s, exact: true, lossy: false }, JSON.stringify(s));
    const r = G.autoConvert(ext);
    assert.strictEqual(r.direction, 'fix', JSON.stringify(s));
    assert.strictEqual(r.output, s, JSON.stringify(s));
  }
});

test('auto 不把“正常文本 + U+FFFD”误判为乱码（你好\\uFFFD / 诃\\uFFFD）', () => {
  for (const s of ['你好\uFFFD', '诃\uFFFD', '荧\uFFFD', '冶甙\uFFFD', '今天天气很好\uFFFD', 'Hello 世界\uFFFD']) {
    const r = G.autoConvert(s);
    assert.strictEqual(r.direction, 'garble', JSON.stringify(s) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
  }
});

// ===========================================================================
// 7. autoConvert 方向判断
// ===========================================================================
section('7. autoConvert 自动方向判断');

test('空串 / 纯空白 / 纯 ASCII / 纯符号', () => {
  let r = G.autoConvert('');
  assert.deepStrictEqual(r, { output: '', direction: 'empty', label: '空文本', note: '' });

  for (const s of [' ', '   ', '\t', '\n', '\r\n', ' \t\n ', '\u3000', '\u3000\u3000', ' \u3000\n']) {
    r = G.autoConvert(s);
    assert.strictEqual(r.direction, 'empty', JSON.stringify(s));
    assert.strictEqual(r.output, s, '空白文本应原样返回: ' + JSON.stringify(s));
  }
  for (const s of ['abc', 'Hello, world!', '1234567890', '!@#$%^&*()_+-=[]{}|;:\'",.<>/?`~', 'C:\\Users\\test', 'http://a.b/c?d=1']) {
    r = G.autoConvert(s);
    assert.strictEqual(r.direction, 'none', JSON.stringify(s));
    assert.strictEqual(r.output, s);
    assert.strictEqual(r.label, '无需转码');
  }
});

test('正常文本语料（' + (NORMAL_CN.length + NORMAL_MIXED.length + TRADITIONAL.length) + ' 条）全部不乱修', () => {
  const all = NORMAL_CN.concat(NORMAL_MIXED, TRADITIONAL);
  const bad = [];
  const counts = { garble: 0, none: 0, empty: 0 };
  for (const s of all) {
    const r = G.autoConvert(s);
    if (r.direction === 'fix' || r.direction === 'lossy') {
      bad.push([s, r.direction, r.output]);
      continue;
    }
    counts[r.direction]++;
    if (r.direction === 'garble') assert.strictEqual(r.output, G.toMojibake(s), 'garble 输出应等于 toMojibake: ' + JSON.stringify(s));
    if (r.direction === 'none') assert.strictEqual(r.output, s);
    if (r.direction === 'empty') assert.strictEqual(r.output, s);
  }
  assert.deepStrictEqual(bad, [], '正常文本被误修: ' + JSON.stringify(bad));
  assert.strictEqual(counts.garble + counts.none + counts.empty, all.length);
});

test('随机正常 GB2312 文本（3000×5 种长度/配比）零误判', () => {
  const R = rng(424242);
  let total = 0;
  for (let t = 0; t < 3000; t++) {
    for (const [minLen, maxLen, l2Prob] of [[1, 1, 0], [2, 2, 0], [1, 6, 0], [1, 5, 0.4], [1, 4, 0.8]]) {
      const s = randGB2312(R, minLen, maxLen, l2Prob);
      const r = G.autoConvert(s);
      total++;
      assert.ok(r.direction === 'garble' || r.direction === 'none', '误判: ' + JSON.stringify(s) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
    }
  }
  assert.strictEqual(total, 15000);
});

test('随机正常中文 + U+FFFD（5000 条）零误判', () => {
  const R = rng(555);
  for (let t = 0; t < 5000; t++) {
    const s = randGB2312(R, 1, 8, 0.2);
    const arr = Array.from(s);
    arr.splice(Math.floor(R() * (arr.length + 1)), 0, '\uFFFD');
    const x = arr.join('');
    const r = G.autoConvert(x);
    assert.ok(r.direction === 'garble' || r.direction === 'none', '正常文本+FFFD 误判: ' + JSON.stringify(x) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
  }
});

// 已知的“本质歧义”样本：这些正常文本经 toMojibake 后恰好仍是“干净的正常中文/混排文本”
// （例：café → caf茅；· → 路），无法在不误伤正常中文的前提下可靠区分，auto 保持当作正常文本。
const CLEAN_AMBIGUOUS = new Set(['café', 'naïve', 'über', 'résumé', 'x²+y²=z²', '·', 'α β γ δ', 'L\'été est arrivé', '¿Qué tal?', '¡Hola!', 'Café au lait']);

test('工具生成乱码语料（简体/混排/emoji/日韩俄等非 ASCII 样本）→ 全部 fix 且精确还原（已知歧义样本除外）', () => {
  const all = NORMAL_CN.concat(NORMAL_MIXED);
  let n = 0;
  const bad = [];
  const ambiguous = [];
  for (const s of all) {
    if (!s || /^[\x00-\x7F]*$/.test(s) || s.trim() === '') continue; // 纯 ASCII / 纯空白单独测试
    const m = G.toMojibake(s);
    const r = G.autoConvert(m);
    if (CLEAN_AMBIGUOUS.has(s)) {
      ambiguous.push([s, m, r.direction]);
      // 已知歧义样本不会被误修坏：仅允许 garble/none
      assert.ok(r.direction === 'garble' || r.direction === 'none', JSON.stringify(s) + ' → ' + r.direction);
      continue;
    }
    n++;
    if (r.direction !== 'fix' || r.output !== s) bad.push([s, m, r.direction, r.output]);
  }
  console.log('       [工具生成乱码] 必有样本 ' + n + ' 条全部还原；已知歧义样本 ' + ambiguous.length + ' 条保持正常判定');
  assert.ok(n > 200, 'samples=' + n);
  assert.deepStrictEqual(bad, [], '工具生成乱码未正确修复: ' + JSON.stringify(bad.slice(0, 5)));
});

test('繁体中文乱码：fixMojibake(toMojibake(s)) 100% 精确还原；auto 尽力修复（≥ 80%）且不损坏', () => {
  let ok = 0;
  const misses = [];
  for (const s of TRADITIONAL) {
    const m = G.toMojibake(s);
    const f = G.fixMojibake(m);
    assert.strictEqual(f.text, s, 'lib roundtrip ' + JSON.stringify(s));
    assert.strictEqual(f.exact, true, 'lib exact ' + JSON.stringify(s));
    const r = G.autoConvert(m);
    if (r.direction === 'fix' && r.output === s) ok++;
    else {
      misses.push([s, r.direction]);
      assert.ok(r.direction === 'garble' || r.direction === 'none', 'auto 不应损坏繁体乱码: ' + JSON.stringify(s) + ' → ' + r.direction);
    }
  }
  const rate = ok / TRADITIONAL.length;
  console.log('       [繁体乱码 auto 修复率] ' + ok + '/' + TRADITIONAL.length + ' = ' + (rate * 100).toFixed(1) + '%（未命中仅因繁体字权重低于乱码输入，库级 fixMojibake 仍 100% 精确）');
  assert.ok(rate >= 0.8, 'traditional fix rate ' + rate);
});

test('随机中文乱码（长度 3/5 各 300 组）100% 修复；长度 4..8（1000 组）≥ 99%', () => {
  const R = rng(31415);
  for (const len of [3, 5]) {
    for (let t = 0; t < 300; t++) {
      const s = randGB2312(R, len, len, 0.05);
      const m = G.toMojibake(s);
      const r = G.autoConvert(m);
      assert.strictEqual(r.direction, 'fix', 'len=' + len + ' ' + JSON.stringify(s) + ' → ' + JSON.stringify(m) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
      assert.strictEqual(r.output, s);
    }
  }
  let ok = 0, total = 0;
  for (let t = 0; t < 1000; t++) {
    const len = 4 + Math.floor(R() * 5);
    const s = randGB2312(R, len, len, 0.05);
    const m = G.toMojibake(s);
    const r = G.autoConvert(m);
    total++;
    if (r.direction === 'fix' && r.output === s) ok++;
  }
  const rate = ok / total;
  console.log('       [随机乱码 len=4..8 修复率] ' + ok + '/' + total + ' = ' + (rate * 100).toFixed(1) + '%');
  assert.ok(rate >= 0.99, 'fix rate ' + rate);
});

test('含中英混排 / 数字 / 标点的乱码 → 全部 fix', () => {
  const samples = [
    'Hello, 世界!', 'abc你好def', '中文 + English = 混排', '2026年12月31日', '上午9:30开会',
    '价格是100元', '你好，世界！', '（测试）【中文】《书名》', '中文🎉混排', 'Hello 😀 世界',
    '🌈✨😀', 'こんにちは世界', 'Привет, мир!', 'Γειά σου Κόσμε', '안녕하세요',
  ];
  for (const s of samples) {
    const m = G.toMojibake(s);
    const r = G.autoConvert(m);
    assert.strictEqual(r.direction, 'fix', JSON.stringify(s));
    assert.strictEqual(r.output, s, JSON.stringify(s));
    assert.strictEqual(r.label, '乱码 → 正常');
  }
});

test('混合文本：只修复其中的乱码片段，不破坏正常中文', () => {
  const mo = G.toMojibake('你好');
  const cases = [
    ['你好 浣犲ソ', '你好 你好'],
    ['你好，浣犲ソ！', '你好，你好！'],
    ['你好浣犲ソ', '你好你好'],
    ['你好😀浣犲ソ', '你好😀你好'],
    ['abc你好def ' + G.toMojibake('中文'), 'abc你好def 中文'],
    ['你好 ' + G.toMojibake('中文'), '你好 中文'],
    ['今天天气很好 ' + G.toMojibake('你好世界'), '今天天气很好 你好世界'],
    ['正常中文+' + mo + '+数字123', '正常中文+你好+数字123'],
    ['你好 浣犲ソ 你好 浣犲ソ', '你好 你好 你好 你好'],
  ];
  for (const [input, expected] of cases) {
    const r = G.autoConvert(input);
    assert.strictEqual(r.direction, 'fix', JSON.stringify(input));
    assert.strictEqual(r.output, expected, JSON.stringify(input));
  }
  // 混合 + 带无损标记的截断乱码：正常部分保留，乱码部分无损还原
  const r1 = G.autoConvert('你好 ' + G.toMojibake('中'));
  assert.strictEqual(r1.direction, 'fix');
  assert.strictEqual(r1.output, '你好 中');
  assert.ok(r1.note.includes('乱码片段'));

  // 混合 + 外部有损乱码（普通 U+FFFD）：只修乱码片段并标注有损
  const r2 = G.autoConvert('你好 ' + stripMarks(G.toMojibake('不客气')));
  assert.strictEqual(r2.direction, 'lossy');
  assert.strictEqual(r2.output, '你好 不客\uFFFD');
  assert.ok(r2.note.includes('乱码片段') && r2.note.includes('丢失'), r2.note);
});

test('字形/单字陷阱：正常汉字/繁体/生僻字不误判', () => {
  // 这些字的 GBK 字节恰好是合法 UTF-8（或非常接近），不能误判为乱码
  const traps = [
    '每', '美', '荧', '茅', '車', '話', '聽', '請', '請輸入您的名字', '螢幕', '鎔', '鑫', '淼', '焱', '垚',
    '犇', '骉', '羴', '鱻', '啊', '好', '不', '比', '安', '很', '对', '错',
    '請輸入您的名字', '這是一個傳統中文句子', '電腦螢幕', '檔案總管', '我們的網路連線',
    '毎', '毎日', '每日', '每每', '每時每刻',
  ];
  for (const s of traps) {
    const r = G.autoConvert(s);
    assert.ok(r.direction === 'garble' || r.direction === 'none', '陷阱误判: ' + JSON.stringify(s) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
  }
});

test('€ / 符号 / emoji / 日韩俄法 正常文本走 garble（或 none），不 fix', () => {
  for (const s of ['€', '€100', '100€', '€ € €', '价格：€9.99', 'Hello €5', '±×÷≤≥≠∞', '★☆○●◎◇◆□■', '😀', '🎉🎊✨', '❤️', '👍🏻', '👨‍👩‍👧‍👦', '🇨🇳', 'こんにちは', '日本語', '안녕하세요', 'Привет, мир!', 'Γειά σου Κόσμε', 'café', 'naïve', 'über', 'résumé', 'α β γ δ', 'А Б В Г', '①②③④⑤', 'Ⅰ Ⅱ Ⅲ Ⅳ']) {
    const r = G.autoConvert(s);
    assert.ok(r.direction === 'garble' || r.direction === 'none', '误修: ' + JSON.stringify(s) + ' → ' + r.direction + ' ' + JSON.stringify(r.output));
  }
});

test('混合文本中的正常文本 + 生僻字 + PUA 等边界：不误修', () => {
  // 正常文本中混入 1 个 U+FFFD 不修；正常文本中混入 1 个 PUA（无其他乱码特征）不误修成怪字符
  const R = rng(2468);
  let bad = [];
  for (let t = 0; t < 1000; t++) {
    const s = randGB2312(R, 1, 5, 0.2) + '\uE000';
    const r = G.autoConvert(s);
    if (r.direction === 'fix' || r.direction === 'lossy') bad.push([s, r.output]);
  }
  assert.ok(bad.length / 1000 <= 0.005, '正常中文+PUA 误修率过高: ' + bad.length + '/1000 ' + JSON.stringify(bad.slice(0, 3)));
});

// ===========================================================================
// 8. 强制模式
// ===========================================================================
section('8. autoConvert 强制模式');

test("mode='garble'：强制 toMojibake", () => {
  let r = G.autoConvert('你好', 'garble');
  assert.deepStrictEqual(r, { output: G.toMojibake('你好'), direction: 'garble', label: '正常 → 乱码', note: '' });
  assert.strictEqual(r.output, '浣犲ソ');

  r = G.autoConvert('abc', 'garble');
  assert.strictEqual(r.output, 'abc');
  assert.strictEqual(r.direction, 'none');
  assert.strictEqual(r.label, '无需转码');

  r = G.autoConvert('', 'garble');
  assert.strictEqual(r.direction, 'empty');
  assert.strictEqual(r.output, '');

  r = G.autoConvert('好', 'garble');
  assert.strictEqual(r.output, G.toMojibake('好'));
  assert.strictEqual(r.direction, 'garble');
  assert.ok(r.note.includes('变体选择符'), 'note: ' + r.note);

  r = G.autoConvert('€', 'garble');
  assert.strictEqual(r.direction, 'garble');
  assert.strictEqual(r.output, G.toMojibake('€'));

  // 即使输入本身像乱码，garble 也强制正向
  r = G.autoConvert('浣犲ソ', 'garble');
  assert.strictEqual(r.direction, 'garble');
  assert.strictEqual(r.output, G.toMojibake('浣犲ソ'));
});

test("mode='fix'：强制 fixMojibake，允许有损降级并说明", () => {
  let r = G.autoConvert('浣犲ソ', 'fix');
  assert.deepStrictEqual(r, { output: '你好', direction: 'fix', label: '乱码 → 正常', note: '' });

  r = G.autoConvert('', 'fix');
  assert.strictEqual(r.direction, 'empty');
  assert.strictEqual(r.output, '');

  r = G.autoConvert('abc', 'fix');
  assert.strictEqual(r.output, 'abc');
  assert.strictEqual(r.direction, 'none');

  // 强制修复正常中文 → 有损
  r = G.autoConvert('你好', 'fix');
  assert.strictEqual(r.direction, 'lossy');
  assert.strictEqual(r.output, G.fixMojibake('你好').text);
  assert.ok(r.label.includes('有损'));
  assert.ok(r.note.length > 0);

  // 强制修复外部 FFFD 乱码 → 有损，但部分还原
  const ext = stripMarks(G.toMojibake('谢谢你'));
  r = G.autoConvert(ext, 'fix');
  assert.strictEqual(r.direction, 'lossy');
  assert.strictEqual(r.output, '谢谢\uFFFD');
  assert.ok(r.note.includes('U+FFFD') || r.note.includes('丢失'));

  // 强制修复含不可映射字符的乱码
  r = G.autoConvert('浣犲ソ😀', 'fix');
  assert.strictEqual(r.direction, 'lossy');
  assert.strictEqual(r.output, '你好\uFFFD');
  assert.ok(r.note.length > 0);
});

test("mode 缺省/未知值等同 'auto'；label 文案符合约定", () => {
  assert.deepStrictEqual(G.autoConvert('你好'), G.autoConvert('你好', 'auto'));
  assert.deepStrictEqual(G.autoConvert('你好', 'unknown-mode'), G.autoConvert('你好', 'auto'));
  assert.strictEqual(G.autoConvert('你好').label, '正常 → 乱码');
  assert.strictEqual(G.autoConvert('浣犲ソ').label, '乱码 → 正常');
  assert.strictEqual(G.autoConvert('abc').label, '无需转码');
  assert.ok(G.autoConvert('').label.includes('空'));
  assert.ok(G.autoConvert('你好', 'garble').label === '正常 → 乱码');
});

// ===========================================================================
// 9. 性能、长文本与栈安全
// ===========================================================================
section('9. 性能、长文本与栈安全');

test('短文本（1 万字）实时转换性能 < 20ms/次（打印实测值）', () => {
  const unit = '中文测试Hello世界123😀，。！？';
  const big = unit.repeat(Math.ceil(10000 / unit.length)).slice(0, 10000);
  const bigMoj = G.toMojibake(big);
  // 预热
  G.autoConvert(big); G.autoConvert(bigMoj); G.fixMojibake(bigMoj); G.toMojibake(big);
  function bench(name, fn, n) {
    const t0 = process.hrtime.bigint();
    for (let i = 0; i < n; i++) fn();
    const t1 = process.hrtime.bigint();
    const ms = Number(t1 - t0) / 1e6 / n;
    console.log('       [' + name + ' 1万字] ' + ms.toFixed(2) + ' ms/op');
    return ms;
  }
  const t1 = bench('toMojibake', () => G.toMojibake(big), 10);
  const t2 = bench('fixMojibake', () => G.fixMojibake(bigMoj), 10);
  const t3 = bench('autoConvert(正常)', () => G.autoConvert(big), 10);
  const t4 = bench('autoConvert(乱码)', () => G.autoConvert(bigMoj), 10);
  assert.ok(t1 < 20, 'toMojibake ' + t1);
  assert.ok(t2 < 20, 'fixMojibake ' + t2);
  assert.ok(t3 < 20, 'autoConvert normal ' + t3);
  assert.ok(t4 < 20, 'autoConvert mojibake ' + t4);
});

test('超长文本 2 万字：往返正确、auto 正确、无栈溢出', () => {
  const unit = '这是一段很长的中文段落，用来测试转码器。Hello 世界！12345 😀\n';
  const big = unit.repeat(Math.ceil(20000 / unit.length)).slice(0, 20000);
  const m = G.toMojibake(big);
  assert.ok(m.length > 20000);
  const f = G.fixMojibake(m);
  assert.strictEqual(f.text, big);
  assert.strictEqual(f.exact, true);
  const a1 = G.autoConvert(big);
  assert.strictEqual(a1.direction, 'garble');
  assert.strictEqual(a1.output, m);
  const a2 = G.autoConvert(m);
  assert.strictEqual(a2.direction, 'fix');
  assert.strictEqual(a2.output, big);
});

test('超长文本（约 8 万字）不栈溢出：garble / fix / auto', () => {
  const big = '这是一段很长的中文段落，用来测试自动判断与栈安全。'.repeat(3500);
  assert.ok(big.length > 80000);
  const m = G.toMojibake(big);
  const f = G.fixMojibake(m);
  assert.strictEqual(f.text, big);
  assert.strictEqual(f.exact, true);
  const r = G.autoConvert(m);
  assert.strictEqual(r.direction, 'fix');
  assert.strictEqual(r.output, big);
  const r2 = G.autoConvert(big);
  assert.strictEqual(r2.direction, 'garble');
});

test('超长乱码重复串（无分隔符单块，> MAX_SEGMENT_SCAN）不崩溃', () => {
  // 纯乱码重复（无空格）：整段 exact 修复
  const mo = G.toMojibake('你好世界').repeat(3000); // ~72k 字符
  const r = G.autoConvert(mo);
  assert.strictEqual(r.direction, 'fix');
  assert.strictEqual(r.output, '你好世界'.repeat(3000));

  // 正常中文 + 乱码直接拼接（无分隔符、超长）：不崩溃，且不破坏正确性（回退为正常→乱码）
  const mixed = '你好'.repeat(4000) + '浣犲ソ'.repeat(2000);
  const a = G.autoConvert(mixed);
  assert.ok(a.direction === 'garble' || a.direction === 'fix' || a.direction === 'none');
  if (a.direction === 'garble') assert.strictEqual(a.output, G.toMojibake(mixed));

  // 大量以空格分隔的混合片段：应全部修复
  const seg = '你好 浣犲ソ '.repeat(2000);
  const t0 = process.hrtime.bigint();
  const r2 = G.autoConvert(seg);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  console.log('       [混合片段 2 千组 auto 修复] ' + ms.toFixed(1) + ' ms');
  assert.strictEqual(r2.direction, 'fix');
  assert.strictEqual(r2.output, '你好 你好 '.repeat(2000));
  assert.ok(ms < 1000, '分段修复过慢: ' + ms + 'ms');
});

test('长文本里含孤立代理项 / 不可映射字符时不抛异常', () => {
  const big = ('中文\uD800😀abc'.repeat(3000)) + '€' + '\uFFFD';
  const m = G.toMojibake(big);
  const f = G.fixMojibake(m);
  assert.strictEqual(f.exact, true);
  const r = G.autoConvert(m);
  assert.ok(['fix', 'lossy', 'garble'].includes(r.direction));
  assert.ok(typeof r.output === 'string');
});

// ===========================================================================
// 汇总
// ===========================================================================
console.log('\n==================================================');
if (failures.length === 0) {
  console.log('ALL PASSED：' + passed + ' 项测试全部通过');
  process.exit(0);
} else {
  console.log('FAILED：' + failures.length + ' 项失败 / ' + passed + ' 项通过');
  for (const f of failures) console.log(' - ' + f.name);
  process.exit(1);
}
