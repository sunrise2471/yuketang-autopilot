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

// ---- 镜像规则（与源码规则一一对应；源码改动后文本断言会先失败）----
const ENTRY_INCLUDE = /(?:进入课堂|去上课|进入直播|上课中|正在上课)/;
const ENTRY_TEACHER = /(?:开始上课|创建课堂|开启授课|我要开课)/;
const ENTRY_DENY = /(?:如何|怎么|帮助|说明|指南|教程|回放|历史|已结束|往期)/;
function mirrorMatch(label, href) {
  if (!label || label.length > 120) return false;
  if (ENTRY_TEACHER.test(label) || ENTRY_DENY.test(label)) return false;
  if (!ENTRY_INCLUDE.test(label)) return false;
  if (href && !/\/lesson\//.test(href)) return false;
  return true;
}
function mirrorSeconds(value) {
  return Math.max(0, Math.min(600, Math.floor(Number(value) || 0)));
}
function mirrorCooldown(value) { return mirrorSeconds(value); }
function mirrorRefresh(value) { return mirrorSeconds(value); }

test('@match 精确包含长江雨课堂 v2/web 列表页', () => {
  assert.match(code, /@match\s+https:\/\/changjiang\.yuketang\.cn\/v2\/web\/\*/);
  assert.ok(!/@match\s+https:\/\/\*\.yuketang\.cn\/\*\s*$/m.test(code), '禁止泛匹配整站');
});

test('defaults 含 cooldown 与 dedupe，且面板有同名控件', () => {
  assert.match(code, /cooldown:\s*60\b/);
  assert.match(code, /dedupe:\s*['"]on['"]/);
  assert.match(code, /entryRefresh:\s*10\b/);
  assert.match(code, /autoExit:\s*['"]on['"]/);
  assert.match(code, /id="cooldown"/);
  assert.match(code, /id="dedupe"/);
  assert.match(code, /id="entryRefresh"/);
  assert.match(code, /id="autoExit"/);
});

test('保存设置时归一化冷却秒数、刷新间隔与去重开关', () => {
  assert.match(code, /next\.cooldown = clampSeconds\(next\.cooldown\);/);
  assert.match(code, /next\.entryRefresh = clampSeconds\(next\.entryRefresh\);/);
  assert.match(code, /next\.dedupe = next\.dedupe === ['"]off['"] \? ['"]off['"] : ['"]on['"];/);
  assert.match(code, /next\.autoExit = next\.autoExit === ['"]off['"] \? ['"]off['"] : ['"]on['"];/);
  assert.strictEqual(mirrorCooldown(60), 60);
  assert.strictEqual(mirrorCooldown('30'), 30);
  assert.strictEqual(mirrorCooldown(-1), 0);
  assert.strictEqual(mirrorCooldown(9999), 600);
  assert.strictEqual(mirrorRefresh(10), 10);
  assert.strictEqual(mirrorRefresh('20'), 20);
  assert.strictEqual(mirrorRefresh(-5), 0);
  assert.strictEqual(mirrorRefresh(9999), 600);
});

test('下课后自动返回我听的课：监听 lessonfinished 与 DOM 兜底', () => {
  const hook = indexOf('function hookSocket() {');
  const ws = indexOf("data.op === 'lessonfinished'");
  const dom = indexOf("/下课啦|课程已结束/.test(text(el))");
  const end = indexOf('const isClassEnded = () =>');
  const watch = indexOf('function watchClassEnd() {');
  const listUrl = indexOf("const LIST_URL = 'https://changjiang.yuketang.cn/v2/web/index';");
  const back = indexOf('location.href = LIST_URL;');
  assert.ok(end < dom && dom < hook && hook < ws && ws < watch, '下课判定、socket 钩子须在自动返回逻辑前定义');
  assert.ok(listUrl < back, '返回目标须为列表页 URL');
  assert.match(code, /if \(cfg\.autoExit === 'off' \|\| !cfg\.enabled\) return;/);
  assert.match(code, /if \(location\.hostname !== 'changjiang\.yuketang\.cn'\) return;/, '只在长江雨课堂启用自动返回');
  assert.match(code, /if \(isLessonPage\(\)\) \{ armLesson\(\); watchClassEnd\(\); \}/);
  assert.match(code, /else if \(isLessonEndPage\(\)\) watchClassEnd\(\);/);
  assert.match(code, /@match\s+https:\/\/changjiang\.yuketang\.cn\/v\/index\/lessonend\n/, '@match 精确匹配 lessonend 页');
  assert.match(code, /wsHooked\.has\(sock\)/, '用 WeakSet 防止同一 socket 重复挂钩');
  assert.match(code, /sock\.addEventListener\('message'/, '用 addEventListener 监听，不依赖 onmessage 属性');
  assert.match(code, /function resetClassEndIfPathChanged\(\)/, '路由切换后须重置下课状态');
  assert.match(code, /if \(classEndPath === location\.pathname\) return;/, '按 pathname 变化重置');
  assert.match(code, /if \(!isClassEnded\(\)\) \{ exitArmedAt = 0; return; \}/, '信号消失须清空退出缓冲');
});

test('场景守卫：scan 与 schedule 入口都检查 lesson 页', () => {
  const scan = indexOf('async function scan() {');
  const scanGuard = indexOf('if (!isLessonPage() || !cfg.enabled || !cfg.baseUrl || !cfg.model || busy) return;');
  const schedule = indexOf('function schedule() {');
  const scheduleGuard = indexOf('if (!isLessonPage()) return;');
  assert.ok(scan < scanGuard, 'scan 守卫必须在 scan 函数体内');
  assert.ok(schedule < scheduleGuard, 'schedule 守卫必须在 schedule 函数体内');
});

test('答题监听器只在 lesson 页懒注册，列表页只跑开课心跳', () => {
  const arm = indexOf('function armLesson() {');
  const observer = indexOf('new MutationObserver(schedule).observe(document.body');
  const scanInterval = indexOf('setInterval(scan, 1200);');
  const heartbeat = indexOf('function heartbeat() {');
  const watchdog = indexOf('setInterval(heartbeat, 1200);');
  assert.ok(arm < observer && observer < scanInterval, '答题监听器必须在 armLesson 内');
  assert.ok(heartbeat < watchdog, '心跳定义必须在注册之前');
  assert.match(code, /if \(isLessonPage\(\)\) \{ armLesson\(\); watchClassEnd\(\); \}/);
  assert.match(code, /if \(isClassListPage\(\)\) watchClassEntry\(\);/);
});

test('检测规则：允许信号、老师端排除、否定上下文、href 校验', () => {
  assert.match(code, /const ENTRY_INCLUDE = \/\(\?:进入课堂\|去上课\|进入直播\|上课中\|正在上课\)\/;/);
  assert.match(code, /const ENTRY_TEACHER = \/\(\?:开始上课\|创建课堂\|开启授课\|我要开课\)\/;/);
  assert.match(code, /const ENTRY_DENY = \/\(\?:如何\|怎么\|帮助\|说明\|指南\|教程\|回放\|历史\|已结束\|往期\)\/;/);
  assert.strictEqual(mirrorMatch('进入课堂', '/v2/lesson/123'), true);
  assert.strictEqual(mirrorMatch('正在上课', '/v2/lesson/456'), true);
  assert.strictEqual(mirrorMatch('开始上课', '/v2/lesson/123'), false, '老师端动词必须排除');
  assert.strictEqual(mirrorMatch('如何进入课堂', '#help'), false, '帮助链接必须排除');
  assert.strictEqual(mirrorMatch('进入课堂', '/web/help'), false, 'href 不含 /lesson/ 必须排除');
  assert.strictEqual(mirrorMatch('历史回放', '/v2/lesson/1'), false, '回放必须排除');
});

test('「我听的课」tab 激活判定：只认真实 tab item，未激活或激活别的 tab 时保守跳过', () => {
  const fn = indexOf('function matchClassEntry(');
  const tabs = indexOf("const tabs = all('[role=\"tab\"],.el-tabs__item,.ant-tabs-tab', scope);");
  const tabCheck = indexOf('if (mine) {');
  assert.ok(fn < tabs && tabs < tabCheck, 'tab 选择器与激活判定必须在 matchClassEntry 内');
  assert.match(code, /我听的课/);
  assert.match(code, /is-active|aria-selected|'active'/, '需识别 Element UI 的 is-active 等激活样式');
  assert.match(code, /const activeTab = tabs\.find\(activeOf\)/);
  assert.ok(!/\[class\*="tab"\]/.test(code.split('\n').find(l => l.includes('const tabs = all(')) || ''), '不得用 [class*="tab"] 匹配容器');
  assert.ok(!/querySelector\('\.active,\.is-active'\)/.test(code.slice(fn, fn + 1200)), 'activeOf 只看元素自身，不把容器当激活');
  assert.match(code, /if \(!activeOf\(mine\) \|\| \(activeTab && activeTab !== mine\)\) \{/, '我听的课未激活或激活别的 tab 必须跳过');
  assert.match(code, /跳过开课检测：「我听的课」tab 未激活/, 'tab 未激活跳过须记节流日志便于线上确认');
  assert.match(code, /\/\^\\s\*我教的课\/\.test\(text\(activeTab\)\)/, '找不到我听的课时，明确激活我教的课也跳过');
});

test('开课入口文本兜底：候选选择器未命中时按文本节点找最内层可见元素', () => {
  const fn = indexOf('function matchClassEntry(');
  const pick = indexOf("el.closest('a') || el.closest('button,[role=\"button\"],[class*=\"btn\"]') || el");
  const walker = indexOf('document.createTreeWalker(scope, NodeFilter.SHOW_TEXT)');
  const accept = indexOf('if (ENTRY_TEACHER.test(label) || ENTRY_DENY.test(label)) return null;');
  assert.ok(fn < pick && pick < walker, '点击目标解析须在文本扫查之前');
  assert.ok(fn < accept && accept < walker, '接受规则须在文本扫查之前定义');
  assert.match(code, /ENTRY_INCLUDE\.test\(node\.nodeValue \|\| ''\)/);
  assert.ok(code.includes("!/\\/lesson\\//.test(href)"), 'A 标签仍须校验 href 指向 /lesson/');
  const textHits = indexOf('const byText = tryList(textHits);');
  const candidates = indexOf("const candidates = all('a,[role=\"button\"],button,[class*=\"btn\"],[class*=\"card\"]', scope)");
  assert.ok(walker < textHits && textHits < candidates, '文本兜底须先于候选选择器兜底');
});

test('cooldown 与去重只在点击成功后落盘', () => {
  const click = indexOf('hit.target.click();');
  const persistCooldown = indexOf("GM_setValue('classEntryCooldownAt', now + cfg.cooldown * 1000)");
  const persistDedupe = indexOf("GM_setValue('enteredClassDays', days.filter(d => d && d.date === today).slice(-7))");
  assert.ok(click < persistCooldown, 'cooldown 必须在点击成功后落盘');
  assert.ok(click < persistDedupe, '去重标记必须在点击成功后落盘');
  assert.match(code, /finally \{ pageWin\.open = realOpen; \}/, '无论点击是否抛错都必须恢复 window.open');
  assert.match(code, /if \(clickError\) \{\s*busy = false;/, '点击失败必须回滚 busy 且不落盘');
  const watchdog = indexOf('function watchClassEntry()');
  assert.ok(watchdog < persistCooldown, '落盘必须在 watchdog 内');
  assert.match(code, /if \(now < \(Number\(GM_getValue\('classEntryCooldownAt', 0\)\) \|\| 0\)\) return;/);
});

test('雨课堂 v2 开课横幅按结构匹配：jump_lesson__bar / lessonlist，排除考试与教', () => {
  const fn = indexOf('function matchClassEntry(');
  const bars = indexOf("scope.querySelectorAll('.onlesson .jump_lesson__bar')");
  const items = indexOf("scope.querySelectorAll('.onlesson .onlessonlist .lessonlist')");
  const tip = indexOf("scope.querySelector('.onlesson .tipbar')");
  assert.ok(fn < bars && bars < items && items < tip, '横幅/列表/折叠条识别须在 matchClassEntry 内且按序');
  assert.match(code, /const barMeta = el => \[\.\.\.el\.querySelectorAll\('\.tag,\.status'\)\]\.map\(text\)\.join\(' '\);/, '须收集全部 tag/status 文本');
  assert.ok(code.includes("const isTeacherOrExam = tagText => /考试/.test(tagText) || /(?:^|\\s)教(?:\\s|$)/.test(tagText);"), '考试/教 tag 排除规则');
  assert.match(code, /if \(ENTRY_TEACHER\.test\(label\) \|\| ENTRY_DENY\.test\(label\)\) continue;/, '结构命中也要过老师端/否定词校验');
  assert.match(code, /const nameEl = bar\.querySelector\('\.name'\);/, '结构命中须取稳定 key（课程名）');
  assert.match(code, /const nameEl = item\.querySelector\('\.lessonTitle'\);/, '多课列表项须取稳定 key');
  assert.match(code, /const key = hit\.key \|\| hit\.href \|\| hit\.label;/, '去重 key 优先用稳定 key');
  assert.match(code, /expandOnly: true/);
  assert.match(code, /if \(hit\.expandOnly\) \{/, '折叠条只展开不进入');
  assert.match(code, /\(!listEl \|\| !visible\(listEl\)\)/, '折叠判断须兼容 v-show 隐藏的列表');
});

test('点击进入接管页面 unsafeWindow.open 并同页跳转，避免合成点击被弹窗拦截', () => {
  assert.match(code, /@grant\s+unsafeWindow/, '必须声明 @grant unsafeWindow 才能访问页面窗口');
  const pageWin = indexOf("const pageWin = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;");
  const realOpen = indexOf('const realOpen = pageWin.open;');
  const click = code.indexOf('hit.target.click();', realOpen);
  const nav = indexOf('location.href = openedUrl;');
  assert.ok(pageWin < realOpen && realOpen < click && click < nav, '接管须在点击前、跳转在点击后');
  assert.match(code, /pageWin\.open = \(url\) => \{ openedUrl = String\(url \|\| ''\); return null; \}/);
  assert.match(code, /if \(!openedUrl \|\| !\/\^https:\\\/\\\/changjiang\\\.yuketang\\\.cn\\\/\/\.test\(openedUrl\)\) \{/, '必须校验跳转地址为长江雨课堂 https');
  assert.match(code, /已点击开课横幅但未捕获有效进入地址/);
  assert.match(code, /ENTRY_FAIL_LIMIT/, '未捕获地址须有重试上限/退避');
  assert.match(code, /entryFailures\.set\(key, \{ count, until: now \+ ENTRY_FAIL_BACKOFF_MS \}\)/, '失败须记录退避时间');
});

test('未检测到开课入口时按 entryRefresh 间隔整页刷新，落盘与守卫齐全', () => {
  const boot = indexOf('let pageStartAt = Date.now();');
  const bootReset = indexOf("if (refreshLast < pageStartAt) GM_setValue('classListRefreshAt', pageStartAt);");
  const refreshFn = indexOf('function maybeRefreshClassList(now) {');
  const panelSkip = indexOf('if (document.activeElement === host) return false;');
  const persist = indexOf("GM_setValue('classListRefreshAt', now);");
  const reload = indexOf('location.reload();');
  const watch = indexOf('function watchClassEntry()');
  const hit = indexOf('const hit = matchClassEntry(document);');
  const noHit = indexOf('if (!hit) {');
  const call = code.indexOf('maybeRefreshClassList(now);', noHit);
  const watchdog = indexOf('setInterval(heartbeat, 1200);');
  assert.ok(boot < bootReset, '启动时须以页面就绪时刻重置刷新基准');
  assert.ok(refreshFn < panelSkip && panelSkip < persist, '面板焦点跳过须在刷新决策前');
  assert.ok(persist < reload, '落盘时间戳必须先于整页刷新');
  assert.ok(watch < hit && hit < noHit, '命中判定必须在 watchClassEntry 内');
  assert.ok(noHit < call, '未命中分支须调用刷新判定');
  assert.ok(reload < watchdog, '刷新逻辑必须在心跳注册之前');
  assert.match(code, /cfg\.entryRefresh > 0 && now - last >= cfg\.entryRefresh \* 1000/);
  assert.match(code, /const last = Number\(GM_getValue\('classListRefreshAt', 0\)\) \|\| 0;/);
  assert.match(code, /try \{ GM_setValue\('classListRefreshAt', now\); \}\s*\n\s*catch \{ report\('刷新时间戳落盘失败，跳过本次刷新', 'ERROR'\); return true; \}/);
  assert.match(code, /if \(fail && fail\.count >= ENTRY_FAIL_LIMIT && now < fail\.until\) \{ maybeRefreshClassList\(now\); return; \}/, '退避期间也要允许列表刷新');
});

test('下课后返回列表前清除页面 onbeforeunload，避免浏览器原生退出确认', () => {
  const watch = indexOf('function watchClassEnd() {');
  const record = indexOf("record('INFO', '已下课，返回我听的课列表', '下课');");
  const clear = indexOf('pageWin.onbeforeunload = null;');
  const nav = indexOf('location.href = LIST_URL;');
  assert.ok(watch < record && record < clear && clear < nav, '必须先清 onbeforeunload 再跳转');
  assert.match(code, /pageWin\.onbeforeunload = null;/);
  assert.match(code, /if \(pageWin !== window\) window\.onbeforeunload = null;/, '沙箱侧也需清一次');
  assert.match(code, /record\('WARN', `清除退出拦截失败：/, '清除失败须记 WARN 便于排查');
});

test('版本号与发布身份统一为 1.1.1', () => {
  assert.match(code, /@version\s+1\.1\.1/);
  assert.match(code, /const VERSION = '1\.1\.1';/);
  assert.match(code, /class="ver">v1\.1\.1</);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.1.1', 'package.json 版本必须与 userscript 一致');
  assert.match(code, /@name\s+雨课堂自动作答 · 多模型版/);
  assert.match(code, /@namespace\s+https:\/\/github\.com\/sunrise2471\/yuketang-autopilot/);
  assert.match(code, /@author\s+sunrise2471/);
  assert.ok(!code.includes('update.greasyfork.org/scripts/596603'), '不能保留上游更新地址');
});

test('发布包只保留一个 userscript 文件', () => {
  const root = path.join(__dirname, '..');
  const files = fs.readdirSync(root).filter(f => f.endsWith('.user.js'));
  assert.deepStrictEqual(files, ['yuketang-autopilot.user.js']);
});
