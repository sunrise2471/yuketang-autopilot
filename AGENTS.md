# yuketang-autopilot

单文件 Tampermonkey userscript。入口与测试：

- 真值源：`yuketang-autopilot.user.js`
- 测试：`npm test`（= `node --check yuketang-autopilot.user.js` + `node --test tests/*.test.js`）

## 发布约定

- **只保留一个 `.user.js`**：不要再生成 ASCII 副本；测试 `class-entry.test.js` 会检查仓库根目录只有一个 userscript。
- **版本号三处同步**：`@version`、`const VERSION`、面板 `.ver`；改一处忘两处测试会红。
- **不要提交 API Key**：密钥只在面板填写，按 API 地址存 `cfg.keys`；导出配置时主动清空。
- 上游基线在 `archive/v0.6.6.user.js`，仅存档，不建议安装。
- `@downloadURL` / `@updateURL` 指向本仓库 main 分支的 `yuketang-autopilot.user.js`；发布新版本时保持路径不变。

## 项目特有的坑

- **面板会被雨课堂 Vue 清理**：面板挂 `document.body`，每秒检查 `host.isConnected`，不在就重新挂载。诊断"脚本不触发"时先确认脚本确实执行（篡改猴调试日志），再查面板是否被移除，不要误判为 `@match` 失效。
- **多服务商密钥按 API 地址存**：`cfg.keys` 是 `{ [baseUrl]: key }`；切换服务商或手改地址时先 `stashKey()` 把旧地址的 key 写回，再加载新地址的 key。不要退回单一 `cfg.key` 逻辑。
- **本地网关**：`@connect` 必须含 `127.0.0.1` / `localhost`；自定义域名首次请求篡改猴会弹授权。本机 magpie 网关在 `http://127.0.0.1:3425/v1`，无需鉴权，可用于实测。
- **JSON mode 不是所有兼容接口都支持**：HTTP 400 且错误含 `response_format` / `json_object` 时去掉该字段重试；解析先剥代码围栏，再非贪婪提取第一个 `{...}`。
- **推理模型会吃 token**：`content:null` + `finish_reason:length` 走"输出被截断"重试；`max_tokens` 1024 起步、2048 重试。测试按钮固定用 2048。
- **只在长江雨课堂 v2 实测**：其它部署的 DOM 适配是硬编码，README 的宣称要收窄，不要写"支持所有雨课堂"。
- **列表页开课检测依赖刷新**：课程列表是服务端渲染，老师开课后入口不会自行出现在 DOM，`matchClassEntry` 只能扫已渲染元素。未命中时按 `entryRefresh`（默认 10 秒，面板可调，0 关闭）间隔整页 `location.reload()` 拉取最新列表；刷新前把时间戳落盘 `classListRefreshAt`，脚本启动时以页面就绪时刻（`pageStartAt`）重置基准——首次加载与慢加载（reload 后加载耗时超过间隔）都不会立即连刷。面板打开但焦点在页面时照常刷新，仅焦点落在面板上（正在面板里操作）时跳过，避免清掉未保存输入、也不漏开课。改这条逻辑时同步改 `tests/class-entry.test.js` 的文本断言。
- **开课入口匹配三层（2026-12-16 实测结构）**：雨课堂 v2 的真实开课横幅是 `div.onlesson` 内的 `div.jump_lesson__bar`（单课）或 `div.tipbar`+`div.onlessonlist > div.lessonlist`（多课），文案是「听 课程名-班级名」（`pc.index.listen`="听"），**不含"正在上课/进入课堂"关键词且是 div 不是按钮**——只靠关键词/按钮选择器永远扫不到。匹配顺序：① `.onlesson .jump_lesson__bar` / `.onlessonlist .lessonlist`（排除 `.tag/.status` 含「考试/教」的项）→ ② 文本节点兜底（关键词）→ ③ 候选选择器兜底。多课折叠时先点 `.tipbar` 展开（`expandOnly`，不记冷却/去重，2 秒防抖 `tipExpandedAt`），下一轮心跳再匹配 lessonlist。点击后横幅走 `openFullscreen()` 的 `window.open(...)`：合成点击没有用户手势会被浏览器弹窗拦截，所以临时接管页面窗口的 `open` 拿到 URL 后 `location.href` 同页跳转——**脚本带 `@grant GM_*` 运行在篡改猴沙箱，沙箱里的 `window` 不是页面的 `window`，必须用 `unsafeWindow`（需声明 `@grant unsafeWindow`）接管，改沙箱的 `window.open` 拦不到 Vue 代码的调用**。tab 判定用前缀匹配（文案可能带数量后缀「我听的课 (12)」）。改匹配规则时同步改文本断言。
- **下课后自动返回列表（2026-12-18）**：课堂页下课信号在 `fullscreen.js`/chunk_12 里：WebSocket 收到 `op:"lessonfinished"`（页面挂在 `window.socket`，`onopen` 会重设 `onmessage`，故每次心跳检查并包装 `sock.onmessage`，用 `handler === wsWrapped` 防重复包装）、Vuex `lessonStatus=1`、课堂动态 `.timeline__msg` 出现「下课啦！」/投稿按钮「课程已结束」、或 50004 跳 `/v/index/lessonend`。`watchClassEnd` 在 lesson 页心跳里跑：命中后等 1.5 秒（`exitArmedAt`）再 `location.href = 'https://changjiang.yuketang.cn/v2/web/index'`；`cfg.autoExit`（默认 on，面板可关）控制。改这条逻辑时同步改 `tests/class-entry.test.js` 的文本断言。
- **`hidden` 与布局类冲突**：CSS 里有 `.usageRow{display:flex}` 这类规则时，`[hidden]` 必须加 `!important` 才会隐藏。

## 路标

- 安装 / 配置 / 隐私 / 免责声明：`README.md`
- 上游署名与修改清单：`CREDITS.md`
- 开课自动进入的设计记录（历史）：`docs/class-entry-design.md`