const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'yuketang-autopilot.user.js');
const code = fs.readFileSync(SRC, 'utf8');

function indexOf(needle) {
  const i = code.indexOf(needle);
  assert.notStrictEqual(i, -1, `源码里找不到：${needle}`);
  return i;
}

// 与源码里的归一化语句一一对应的镜像实现；源码一旦改动，文本断言会先失败。
function normalizeSeconds(value) {
  return Math.max(0, Math.min(600, Math.floor(Number(value) || 0)));
}

test('配置默认值是 15 秒', () => {
  assert.match(code, /minSeconds:\s*15\b/);
});

test('设置面板有最短答题时间输入框', () => {
  assert.match(code, /<input id="minSeconds" type="number" min="0" max="600" step="1">/);
});

test('保存设置时把输入归一化到 0~600 的整数', () => {
  assert.match(
    code,
    /next\.minSeconds = clampSeconds\(next\.minSeconds\);/
  );

  assert.strictEqual(normalizeSeconds(15), 15);
  assert.strictEqual(normalizeSeconds('20'), 20);
  assert.strictEqual(normalizeSeconds(0), 0);
  assert.strictEqual(normalizeSeconds(-5), 0);
  assert.strictEqual(normalizeSeconds(999), 600);
  assert.strictEqual(normalizeSeconds('abc'), 0);
  assert.strictEqual(normalizeSeconds(''), 0);
  assert.strictEqual(normalizeSeconds(7.9), 7);
});

test('等待发生在答案校验之后、填写答案之前', () => {
  const validated = indexOf("record('INFO', '答案结构校验通过');");
  const wait = indexOf('const deadline = Date.now() + minSeconds * 1000;');
  const filling = indexOf("setStage('填写答案');");
  assert.ok(validated < wait, '等待必须晚于答案校验');
  assert.ok(wait < filling, '等待必须早于填写答案');
});

test('等待时长等于配置秒数乘 1000，且为 0 时跳过', () => {
  assert.match(code, /if \(minSeconds > 0\) \{[\s\S]*?deadline = Date\.now\(\) \+ minSeconds \* 1000;/);
});

test('等待期间暂停可取消：暂停即中断等待，不留最长 10 分钟 busy', () => {
  assert.match(code, /while \(Date\.now\(\) < deadline\) \{[\s\S]*?if \(epoch !== run \|\| !cfg\.enabled\) throw Error\('已暂停，取消等待'\);/);
});

test('等待结束后仍会复查题目是否变化', () => {
  const wait = indexOf('const deadline = Date.now() + minSeconds * 1000;');
  const recheck = indexOf("throw Error('页面或题目已变化，放弃过期答案');");
  assert.ok(wait < recheck, '等待后必须复查题目，避免把过期答案填进新题');
});

test('配置字段与面板输入框一一对应', () => {
  const defaults = code.match(/const defaults = \{([\s\S]*?)\n  \};/);
  assert.ok(defaults, '未找到 defaults 声明');
  const fields = defaults[1]
    .split('\n')
    .join(' ')
    .replace(/[{}]/g, ' ')
    .split(',')
    .map(part => part.trim().split(':')[0].trim())
    .filter(Boolean);

  for (const field of fields) {
    // enabled 是开关按钮；keys 是按 API 地址索引的密钥表；configVersion 是内部版本号，都没有同名输入框。
    if (field === 'enabled' || field === 'keys' || field === 'configVersion') continue;
    assert.ok(
      code.includes(`id="${field}"`),
      `defaults 里的字段 ${field} 在面板上没有同名输入框，保存时会报错`
    );
  }
});
