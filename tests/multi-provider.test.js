const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SRC = path.join(__dirname, '..', 'yuketang-autopilot.user.js');
const code = fs.readFileSync(SRC, 'utf8');

// ---- 与源码一一对应的镜像实现；源码规则一改，文本断言先红 ----
function isLoopbackUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' && /^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname);
  } catch { return false; }
}
function needsKey(baseUrl) {
  return !isLoopbackUrl(baseUrl);
}
function normalizeBaseUrl(value) {
  const raw = String(value || '').trim().replace(/\/+$/, '');
  let u;
  try { u = new URL(raw); } catch { throw Error('API 地址无效'); }
  if (u.username || u.password) throw Error('API 地址不能包含用户名或密码');
  if (u.search || u.hash) throw Error('API 地址不能包含查询参数或锚点');
  if (u.protocol !== 'https:' && !isLoopbackUrl(raw)) throw Error('API 地址必须是 https，或本机 http://127.0.0.1/localhost');
  return raw;
}
function joinUrl(baseUrl) {
  return `${String(baseUrl).replace(/\/+$/, '')}/chat/completions`;
}
const DEFAULTS = {
  configVersion: 2, enabled: false, key: '', keys: {}, provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com', model: 'deepseek-flash', minSeconds: 15,
  cooldown: 60, dedupe: 'on', entryRefresh: 10, autoExit: 'on',
  root: '', question: '', option: '', blank: '', submit: ''
};
const clampSeconds = value => Math.max(0, Math.min(600, Math.floor(Number(value) || 0)));
function migrateConfig(raw) {
  const next = { ...DEFAULTS, ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) };
  if (!next.keys || typeof next.keys !== 'object' || Array.isArray(next.keys)) next.keys = {};
  next.baseUrl = String(next.baseUrl || DEFAULTS.baseUrl).trim().replace(/\/+$/, '') || DEFAULTS.baseUrl;
  next.provider = String(next.provider || DEFAULTS.provider);
  next.model = String(next.model || DEFAULTS.model);
  next.key = String(next.key || '');
  if (next.key) next.keys[next.baseUrl] = next.key;
  next.key = next.keys[next.baseUrl] || next.key || '';
  next.minSeconds = clampSeconds(next.minSeconds);
  next.cooldown = clampSeconds(next.cooldown);
  next.entryRefresh = clampSeconds(next.entryRefresh);
  next.dedupe = next.dedupe === 'off' ? 'off' : 'on';
  next.autoExit = next.autoExit === 'off' ? 'off' : 'on';
  next.configVersion = 2;
  return next;
}

test('@connect 放行本地网关与常见 OpenAI 兼容厂商', () => {
  for (const host of ['api.deepseek.com', 'api.openai.com', 'open.bigmodel.cn', 'dashscope.aliyuncs.com', '127.0.0.1', 'localhost']) {
    assert.match(code, new RegExp(`@connect\\s+${host.replace(/\./g, '\\.')}`), `缺少 @connect ${host}`);
  }
});

test('配置默认值含服务商、API 地址与按地址索引的密钥表', () => {
  assert.match(code, /provider:\s*'deepseek'/);
  assert.match(code, /baseUrl:\s*'https:\/\/api\.deepseek\.com'/);
  assert.match(code, /keys:\s*\{\}/);
  assert.match(code, /id="provider"/);
  assert.match(code, /id="baseUrl"/);
});

test('保存设置时校验并归一化 API 地址，密钥按地址落盘', () => {
  assert.match(code, /next\.baseUrl = normalizeBaseUrl\(next\.baseUrl\);/);
  assert.match(code, /next\.keys\[next\.baseUrl\] = next\.key;/);
  assert.match(code, /delete next\.keys\[next\.baseUrl\];/);
  assert.match(code, /if \(u\.protocol !== 'https:' && !isLoopbackUrl\(raw\)\) throw Error/);
});

test('API 地址规则：https 或本机 http，拒绝凭据/查询参数', () => {
  assert.strictEqual(normalizeBaseUrl('https://api.deepseek.com/'), 'https://api.deepseek.com');
  assert.strictEqual(normalizeBaseUrl('https://open.bigmodel.cn/api/paas/v4'), 'https://open.bigmodel.cn/api/paas/v4');
  assert.strictEqual(normalizeBaseUrl('http://127.0.0.1:3425/v1/'), 'http://127.0.0.1:3425/v1');
  assert.strictEqual(normalizeBaseUrl('http://localhost:11434/v1'), 'http://localhost:11434/v1');
  assert.throws(() => normalizeBaseUrl('http://api.example.com'), /必须是 https/);
  assert.throws(() => normalizeBaseUrl('https://user@example.com'), /用户名或密码/);
  assert.throws(() => normalizeBaseUrl('https://api.example.com?key=1'), /查询参数/);
});

test('本地网关免 key，远程地址需要 key', () => {
  assert.strictEqual(needsKey('http://127.0.0.1:3425/v1'), false);
  assert.strictEqual(needsKey('http://localhost:11434/v1'), false);
  assert.strictEqual(needsKey('https://api.deepseek.com'), true);
});

test('请求地址由 baseUrl 拼接，不再写死 DeepSeek', () => {
  assert.ok(code.includes("const url = `${cfg.baseUrl.replace(/\\/+$/, '')}/chat/completions`;"));
  assert.ok(!code.includes("url: 'https://api.deepseek.com/chat/completions'"));
  assert.strictEqual(joinUrl('https://api.deepseek.com'), 'https://api.deepseek.com/chat/completions');
  assert.strictEqual(joinUrl('https://open.bigmodel.cn/api/paas/v4/'), 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.strictEqual(joinUrl('http://127.0.0.1:3425/v1'), 'http://127.0.0.1:3425/v1/chat/completions');
});

test('鉴权头可选：本地网关无 key 时不发送 Authorization', () => {
  assert.ok(code.includes("const activeKey = () => (cfg.keys || {})[cfg.baseUrl] || '';"));
  assert.ok(code.includes('const key = activeKey();'));
  assert.ok(code.includes('if (key) headers.Authorization = `Bearer ${key}`;'));
  assert.ok(!code.includes('Authorization: `Bearer ${cfg.key}`'));
});

test('JSON mode 不支持时自动降级为文本解析', () => {
  assert.ok(code.includes('if (res.status === 400 && jsonMode)'));
  assert.ok(code.includes('api(messages, maxTokens, false)'));
  assert.match(code, /response_format\|json_object\|response format/);
  assert.ok(code.includes('function extractJson(text)'), '需有括号配对的 JSON 提取器');
  assert.ok(code.includes('result = extractJson(normalized)'), '需从文本中提取 JSON 对象');
  assert.ok(!code.includes('normalized.match(/\\{[\\s\\S]*?\\}/)'), '非贪婪正则不得回来');
});

test('开课与答题守卫不再把 key 当必要条件', () => {
  assert.ok(code.includes('!cfg.enabled || !cfg.baseUrl || !cfg.model || busy'));
  assert.ok(!code.includes('!cfg.enabled || !cfg.key || busy'));
});

test('服务商预设覆盖 DeepSeek / 智谱 / 通义 / OpenAI', () => {
  assert.match(code, /bigmodel:\s*\{ baseUrl: 'https:\/\/open\.bigmodel\.cn\/api\/paas\/v4', model: 'GLM-4\.6V' \}/);
  assert.match(code, /dashscope:\s*\{ baseUrl: 'https:\/\/dashscope\.aliyuncs\.com\/compatible-mode\/v1', model: 'qwen-vl-max' \}/);
  assert.match(code, /openai:\s*\{ baseUrl: 'https:\/\/api\.openai\.com\/v1', model: 'gpt-4o-mini' \}/);
});

test('配置版本迁移：旧版单 key 落到按地址索引的 keys', () => {
  const old = migrateConfig({ key: 'sk-old', baseUrl: 'https://api.deepseek.com/' });
  assert.strictEqual(old.baseUrl, 'https://api.deepseek.com');
  assert.strictEqual(old.keys['https://api.deepseek.com'], 'sk-old');
  assert.strictEqual(old.key, 'sk-old');
  assert.strictEqual(old.configVersion, 2);
  const big = migrateConfig({ key: 'sk-big', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/' });
  assert.strictEqual(big.baseUrl, 'https://open.bigmodel.cn/api/paas/v4');
  assert.strictEqual(big.keys[big.baseUrl], 'sk-big');
});

test('配置迁移会夹紧秒数并规范去重开关', () => {
  const c = migrateConfig({ minSeconds: -5, cooldown: 9999, dedupe: 'off' });
  assert.strictEqual(c.minSeconds, 0);
  assert.strictEqual(c.cooldown, 600);
  assert.strictEqual(c.dedupe, 'off');
  assert.strictEqual(migrateConfig(null).model, 'deepseek-flash');
  assert.strictEqual(migrateConfig([]).provider, 'deepseek');
  // 旧配置缺 entryRefresh/autoExit 时由 defaults 补默认值并归一化
  const legacy = migrateConfig({ cooldown: 30 });
  assert.strictEqual(legacy.entryRefresh, 10);
  assert.strictEqual(legacy.autoExit, 'on');
  assert.strictEqual(migrateConfig({ autoExit: 'off', entryRefresh: 9999 }).autoExit, 'off');
  assert.strictEqual(migrateConfig({ entryRefresh: 9999 }).entryRefresh, 600);
  assert.strictEqual(migrateConfig({ autoExit: 'weird' }).autoExit, 'on');
});

test('导出配置不含密钥，导入不覆盖本机密钥表', () => {
  assert.ok(code.includes("const data = { ...cfg, key: '', keys: {}, exportedAt: new Date().toISOString() };"));
  assert.ok(code.includes("next.key = next.keys[next.baseUrl] || '';"), '导入文件里的 key 不得生效，只能取本机密钥表');
  assert.ok(code.includes("next.keys = { ...(cfg.keys || {}) };"));
  assert.ok(code.includes('id="exportConfig"') && code.includes('id="importConfig"') && code.includes('id="clearData"'));
});

test('配置分组与轻量面板：无玻璃拟态/渐变，使用单一蓝色 accent', () => {
  for (const id of ['settings', 'automation', 'selectors', 'configGroup', 'logsPanel']) {
    assert.ok(code.includes(`id="${id}"`), `缺少设置分组 ${id}`);
  }
  assert.match(code, /--accent:#2563eb/);
  assert.ok(!code.includes('backdrop-filter'), '不应再使用玻璃拟态');
  assert.ok(!code.includes('linear-gradient'), '不应再使用装饰性渐变');
  assert.ok(code.includes('@media (prefers-reduced-motion: reduce)'));
  assert.ok(code.includes(':focus-visible'), '需要可见焦点环');
  assert.ok(code.includes('[hidden]{display:none!important}'), 'hidden 属性不能被布局规则覆盖');
  assert.ok(code.includes('!cfg.enabled && !busy'), '测试 API 时状态应显示处理中而不是已暂停');
});
