'use strict';

// SmartFix 测试：node tests/smartfix.test.cjs
// 语料来源：用 Python 3 的 GBK 解码（errors='replace'）生成的「别家软件乱码」，
// 即 UTF-8 字节被 GBK 读坏、丢失字节变成普通 U+FFFD 的情况。

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const SmartFix = require('../smartfix.js');
const GBKXP = require('../gbk.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    console.error('  FAIL ' + name);
    console.error('       ' + (err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n       ') : err));
    process.exitCode = 1;
  }
}

console.log('== SmartFix 3,755 字表智能推测修复 ==');

const cases = JSON.parse(fs.readFileSync(path.join(__dirname, 'smartfix-cases.json'), 'utf8'));

test('L1 常用字表正好 3,755 个且不重复', () => {
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'smartfix-data.json'), 'utf8'));
  assert.strictEqual(data.l1.length, 3755);
  assert.strictEqual(new Set(data.l1).size, 3755);
  assert.strictEqual(data.l1Ranks.length, 3755);
  assert.ok(data.words.length >= 10000);
  // 所有 L1 字都在 Unicode CJK 基本区内
  for (const ch of data.l1) {
    const cp = ch.codePointAt(0);
    assert.ok(cp >= 0x4e00 && cp <= 0x9fff, 'bad L1 char: ' + ch);
  }
});

test('外部有损乱码语料（Python GBK replace 生成，' + cases.length + ' 条）全部按 3,755 字表还原正确', () => {
  const failures = [];
  for (const c of cases) {
    const r = SmartFix.repair(c.garble);
    if (!r || r.text !== c.expected) {
      failures.push({ expected: c.expected, got: r && r.text, gaps: c.gaps });
    }
  }
  assert.strictEqual(failures.length, 0, JSON.stringify(failures.slice(0, 5), null, 1));
});

test('代表性样例：中文 / 我是谁 / 我的电脑中毒了 / 参考图句子 / ！？～ 标点', () => {
  const byExpected = new Map(cases.map((c) => [c.expected, c]));
  for (const key of ['中文', '我是谁', '你是谁', '我爱你', '早上好', '哈哈哈', '上午9:30开会',
    '我的电脑中毒了，快来帮我看看！', '那个光头的名字，我这边显示的是“我在”',
    '还有雾溪吧那个帖，最早那个10楼，你去看看', '今天也要开心哦～',
    'Windows XP 经典配色，手机也能玩！', '这是为什么呢？', '我们下午三点开会，别迟到哦～']) {
    const c = byExpected.get(key);
    assert.ok(c, 'missing fixture for ' + key);
    const r = SmartFix.repair(c.garble);
    assert.ok(r, 'no repair for ' + key);
    assert.strictEqual(r.text, key);
    assert.ok(r.avg >= 1.75, key + ' avg too low: ' + r.avg);
    assert.ok(r.gaps >= 1);
  }
});

test('不需要推测的文本返回 null（没有缺口 / 带无损标记 / 纯 ASCII）', () => {
  assert.strictEqual(SmartFix.repair('你好，世界！'), null);
  assert.strictEqual(SmartFix.repair('café'), null);
  assert.strictEqual(SmartFix.repair('hello world'), null);
  assert.strictEqual(SmartFix.repair(''), null);
  assert.strictEqual(SmartFix.repair('浣犲ソ锛屼笘鐣岋紒'), null);
  // 本工具自己的无损乱码（带补充平面变体选择符）：交给 gbk.js 精确修复
  const lossless = GBKXP.toMojibake('我是谁');
  assert.strictEqual(SmartFix.repair(lossless), null);
  // 正常文本里带有普通 U+FFFD，但前面不是合法 UTF-8 字节流 → 不会乱猜
  assert.strictEqual(SmartFix.repair('你好\uFFFD'), null);
});

test('结果一定是自然文本（不含 U+FFFD / 控制字符 / PUA / 孤立代理项）', () => {
  for (const c of cases) {
    const r = SmartFix.repair(c.garble);
    assert.ok(r);
    for (const ch of r.text) {
      const cp = ch.codePointAt(0);
      assert.notStrictEqual(cp, 0xfffd);
      if (cp < 0x20) assert.ok(cp === 9 || cp === 10 || cp === 13);
      assert.ok(!(cp >= 0xe000 && cp <= 0xf8ff));
    }
  }
});

test('鲁棒性：缺口过多 / 超长输入安全返回 null，不抛异常、不卡死', () => {
  assert.strictEqual(SmartFix.repair('\uFFFD'.repeat(30)), null);
  const huge = '中'.repeat(5000) + '\uFFFD';
  const t0 = Date.now();
  assert.strictEqual(SmartFix.repair(huge), null);
  assert.ok(Date.now() - t0 < 500, 'huge input took too long');
  // 随机噪声 + 缺口不崩溃
  for (let i = 0; i < 50; i++) {
    const s = Array.from({ length: 12 }, (_, k) => String.fromCodePoint(0x4e00 + ((i * 131 + k * 977) % 2000))).join('') + '\uFFFD';
    assert.doesNotThrow(() => SmartFix.repair(s));
  }
});

test('性能：典型 2–4 个缺口的外部乱码，单次推测 < 30ms', () => {
  const sample = cases.filter((c) => c.gaps >= 2 && c.gaps <= 4).slice(0, 12);
  // 预热
  for (const c of sample) SmartFix.repair(c.garble);
  const t0 = process.hrtime.bigint();
  const loops = 5;
  for (let k = 0; k < loops; k++) for (const c of sample) SmartFix.repair(c.garble);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / (loops * sample.length);
  console.log('       [平均单次 ' + ms.toFixed(2) + ' ms，样本 ' + sample.length + ' 条 × ' + loops + ' 轮]');
  assert.ok(ms < 30, 'too slow: ' + ms.toFixed(2) + 'ms');
});

console.log('='.repeat(50));
if (process.exitCode) {
  console.error('FAILED');
} else {
  console.log('ALL PASSED：' + passed + ' 项测试全部通过');
}
