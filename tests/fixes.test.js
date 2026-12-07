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

// 1.0.2 复审修复的行为断言；与源码规则一一对应，源码回退时先红。

test('P0：submitted 存储非数组时启动不抛错', () => {
  assert.match(code, /const rawHistory = GM_getValue\('submitted', \[\]\);/);
  assert.match(code, /const history = Array\.isArray\(rawHistory\) \? rawHistory : \[\];/);
  const norm = code.indexOf('const history = Array.isArray(rawHistory) ? rawHistory : [];');
  const setDone = code.indexOf('const done = new Set(history);');
  assert.ok(norm !== -1 && norm < setDone, 'history 必须先归一化再进 Set');
});

test('P0：确认弹窗在整个检测窗口内都可点击，不局限于首轮', () => {
  assert.ok(!code.includes('if (yes && i === 0) yes.click();'), '不得只在 i===0 点击确认弹窗');
  assert.match(code, /if \(yes && !confirmed\) \{ confirmed = true; yes\.click\(\); \}/);
});

test('P0：提交未确认成功时回滚锁定并进入冷却，由题目状态防重复提交', () => {
  assert.ok(!code.includes('attempts.set(signature, {count:3,next:Infinity})'), '不得永久锁定已提交题目');
  assert.match(code, /attempts\.set\(signature, \{ count: 1, next: Date\.now\(\) \+ 60000 \}\);/);
});

test('P1：自定义题目容器选择器无命中时回退默认选择器', () => {
  assert.match(code, /if \(cfg\.root\) \{ const hit = all\(cfg\.root\)\[0\]; if \(hit\) return hit; \}/);
});

test('P1：自定义填空选择器无命中时回退默认输入框', () => {
  assert.match(code, /const fallback = exact\.length \? exact : all\('textarea,input:not\(\[type\]\),input\[type="text"\]', root\);/);
  assert.match(code, /cfg\.blank \? \(all\(cfg\.blank, root\)\.length \? all\(cfg\.blank, root\) : fallback\) : fallback/);
});

test('P1：自定义提交选择器无命中时回退默认提交按钮', () => {
  assert.match(code, /const SUBMIT_RE = \/\^\(\?:提交答案\|确认提交\|提交\|确定\|确认\)\(\?:\\s\|\$\)\/;/);
  assert.match(code, /cfg\.submit \? \(all\(cfg\.submit, form\)\.find\(available\) \|\| button\(form, SUBMIT_RE\)\) : button\(form, SUBMIT_RE\)/);
});

test('P1：signature 使用哈希，不把长题干写入 submitted', () => {
  assert.match(code, /const hash = value => \{[\s\S]*?return \(h >>> 0\)\.toString\(16\)\.padStart\(8, '0'\);\s*\};/);
  assert.match(code, /const signature = hash\(JSON\.stringify\(\[location\.pathname, type, imageUrl \? new URL\(imageUrl, location\.href\)\.pathname : stable, labels, count\]\)\);/);
});

test('P1：列表页判定排除 lesson 页，避免答题与开课双场景并行', () => {
  assert.match(code, /isClassListPage = \(\) => [\s\S]*?&& !isLessonPage\(\);/);
});

test('P1：面板文本与控件对比度达标', () => {
  assert.match(code, /color:#64748b/, 'flow 标签需达 4.5:1');
  assert.match(code, /background:#1e40af/, 'done 条需达 3:1');
  assert.match(code, /border:1px solid #6b7280/, '输入框边框需达 3:1');
});

test('P1：清除本机记录同时清开课去重与冷却，可恢复当天去重消耗', () => {
  assert.match(code, /GM_setValue\('enteredClassDays', \[\]\); GM_setValue\('classEntryCooldownAt', 0\);/);
});
