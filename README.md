# 雨课堂自动作答 · 多模型版

[![test](https://github.com/sunrise2471/yuketang-autopilot/actions/workflows/test.yml/badge.svg)](https://github.com/sunrise2471/yuketang-autopilot/actions/workflows/test.yml)
[![release](https://img.shields.io/github/v/release/sunrise2471/yuketang-autopilot)](https://github.com/sunrise2471/yuketang-autopilot/releases)
[![license](https://img.shields.io/github/license/sunrise2471/yuketang-autopilot)](LICENSE)

一个 Tampermonkey userscript：监听雨课堂课堂页的新习题，调用兼容 OpenAI 接口的视觉模型，自动填写并提交；在「我听的课」列表页检测到开课入口时自动进入课堂。

> 本项目基于 Greasy Fork 脚本 [596603](https://greasyfork.org/scripts/596603)（`雨课堂自动作答 · DeepSeek`）修改，保留 MIT 许可与上游署名。详见 [CREDITS.md](CREDITS.md)。

## 功能

- **检测课堂习题**：单选题、多选题、填空题、主观题；支持题图（视觉模型）。
- **多服务商**：DeepSeek、智谱 BigModel、通义千问、OpenAI，以及兼容 OpenAI `/chat/completions` 接口的本地网关。
- **最短答题时间**：拿到答案后等待指定秒数再填写提交，避免刚出题就作答；等待后复查题目是否变化。
- **开课自动进入**：在长江雨课堂「我听的课」列表页检测开课提示条（「听 课程名-班级名」，兼容「进入课堂 / 去上课 / 进入直播 / 上课中 / 正在上课」等文案），自动点击进入；带冷却与当天去重。列表是服务端渲染，开课入口不会自行出现在页面上，未检测到入口时按「开课列表刷新间隔」自动整页刷新拉取最新课程列表（类似手动刷新网页，焦点在面板上时不刷新，避免清掉未保存的输入）。
- **下课后自动返回**：检测到老师下课（课堂页 WebSocket 的 `lessonfinished` 事件，或页面出现「下课啦！/课程已结束」，或跳到课程结束页）后，自动退出课堂页回到「我听的课」列表，继续等待下一节开课；退出前会清除课堂页的「确定退出课堂吗？」`beforeunload` 拦截，避免浏览器原生确认框卡住；面板可关闭。
- **面板**：状态卡、运行日志、配置导入/导出（不含 API Key）、清除本机记录。
- **防护**：在「我听的课」tab 激活时检测，找不到该 tab 时退回全页检测；排除老师端动词、考试与「教」标记、帮助、回放、历史、已结束等否定词；入口若为链接需指向 `/lesson/`；开课提示条按 `.onlesson` 结构优先匹配，点击后用同页跳转避开浏览器弹窗拦截。

## 支持范围与已知限制

- 只在作者使用的 **长江雨课堂 v2 网页版**（`changjiang.yuketang.cn/v2/web/index` + `/lesson/*`）实测。
- 其它学校/其它雨课堂版本的 DOM 未验证；题目识别、历史题导航、题图、提交确认、开课入口有硬编码选择器。面板「页面适配」可覆盖题目容器/题干/选项/填空/提交五个选择器。
- 开课检测只覆盖 `changjiang.yuketang.cn/v2/web/*`（不含 `/lesson/*` 课堂页）。
- 列表页无课或入口结构变化时，自动刷新会按间隔持续进行（这是拉取新课堂的必要代价）；不想被频繁刷新，可在面板把「开课列表刷新间隔」调大或设为 0。
- 图片题需要模型支持视觉输入；智谱 `GLM-4.6V`、通义 `qwen-vl-max` 等已实测可用，DeepSeek `deepseek-flash` 的视觉能力未实测。
- 推理模型可能把 token 花在 reasoning 上；脚本会在截断时自动提高 `max_tokens` 重试。

## 安装

1. 安装 [Tampermonkey](https://www.tampermonkey.net/)（Edge / Chrome / Firefox）。
2. 打开 [yuketang-autopilot.user.js](https://raw.githubusercontent.com/sunrise2471/yuketang-autopilot/main/yuketang-autopilot.user.js)，在篡改猴安装页点「安装」。
3. 打开雨课堂课程页，右上角面板「模型与密钥」填 API 地址、Key、模型名，保存；点「测试 API」确认连接成功。
4. 点「开启自动答题」。

> 旧版（0.6.x–0.8.x）的 API Key 不会自动迁移：请在「模型与密钥」重新填写一次。旧脚本可在篡改猴管理面板禁用或删除。

## 配置

| 字段 | 说明 |
| --- | --- |
| 服务商 | DeepSeek / 智谱 BigModel / 通义千问 / OpenAI / 自定义 |
| API 地址 | 兼容 OpenAI 的 `/chat/completions` 接口；本地网关填 `http://127.0.0.1:端口/v1` |
| API Key | 按 API 地址分别保存；本机网关可留空 |
| 模型名称 | 例：`deepseek-flash`、`GLM-4.6V`、`qwen-vl-max` |
| 最短答题时间 | 0–600 秒，默认 15，0 表示不等待 |
| 开课检测冷却 | 0–600 秒，默认 60 |
| 开课列表刷新间隔 | 0–600 秒，默认 10；未检测到开课入口时每隔此间隔自动刷新页面拉取最新列表，0 表示不自动刷新 |
| 同课当天去重 | 开 / 关，默认开 |
| 下课后自动返回列表 | 开 / 关，默认开；检测到下课自动退出课堂页回到「我听的课」列表 |
| 页面适配 | 可选 CSS 选择器：题目容器 / 题干 / 选项 / 填空 / 提交 |

- 自定义域名首次请求时篡改猴会询问是否允许访问；常见厂商已在 `@connect` 白名单。
- 服务商不支持 `response_format: json_object` 时，脚本会自动去掉该字段重试，并从文本中提取 JSON。
- 配置导出不含 API Key；导入后需要重新填写密钥。

## 数据与隐私

- API Key 只保存在本机篡改猴存储，只发送到你填写的 API 地址。
- 开启后会把题干、选项、题图发送到你配置的 API；请自行确认课程内容与模型服务商的隐私条款。
- 「配置与数据 → 清除本机答题记录与日志」可清除本机的答题签名与诊断日志（不删除 API Key 和设置）。
- 诊断日志保留最近 300 条，可在面板复制 / 下载 / 清空。

## 免责声明

本项目是非官方工具，与雨课堂、DeepSeek、智谱、通义、OpenAI 均无关联。自动答题可能违反学校学术规范或平台服务条款；请仅用于学习辅助，不要用于计入成绩的考试或测验。使用风险由使用者自行承担。

## 开发与测试

```bash
npm test
```

等价于：

```bash
node --check yuketang-autopilot.user.js
node --test tests/*.test.js
```

测试是源码文本断言 + 镜像实现（油猴 IIFE 无法直接 require），覆盖版本/元数据、双场景守卫、开课检测、最短答题时间、多服务商配置、配置迁移与面板结构。不是行为级测试。

目录：

| 路径 | 说明 |
| --- | --- |
| `yuketang-autopilot.user.js` | 唯一发布文件（真值源） |
| `tests/` | 源码级回归测试 |
| `archive/v0.6.6.user.js` | 上游基线，仅存档，不建议安装 |
| `tools/extract-tampermonkey-source.py` | 从 Edge 篡改猴 LevelDB 提取脚本源码（需传 profile 与脚本 ID） |
| `docs/class-entry-design.md` | 开课自动进入的设计记录（历史文档，部分文件名/版本号已过时） |

## 许可证与致谢

MIT。上游为 Greasy Fork 脚本 596603，作者名在整理时无法从页面获取；版权与修改清单见 [CREDITS.md](CREDITS.md)。