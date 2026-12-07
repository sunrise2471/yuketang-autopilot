# Credits

## Upstream

- **雨课堂自动作答 · DeepSeek** — Greasy Fork script 596603
  - <https://greasyfork.org/scripts/596603>
- 基线：`archive/v0.6.6.user.js`（上游 0.6.6 源码的逐字节副本）
- 上游元数据声明 `@license MIT`。整理时无法从 Greasy Fork 页面获取作者名（页面不可达），因此 MIT 版权行写作 “the original authors of Greasy Fork script 596603”；如你是上游作者并希望更正署名，请开 issue。

## Changes in this fork

- 开课自动进入课堂，带冷却与当天去重（0.7.0）
- 面板挂 body + 守护定时器，修复雨课堂 Vue 清理面板（0.7.6）
- 多服务商 OpenAI 兼容接口、按地址存 key、JSON mode 降级、推理模型截断重试（0.8.x）
- 轻量面板、设置分组、配置版本迁移、配置导入/导出、单文件 1.0.x
- 源码级回归测试（`tests/`）

## License

MIT，见 [LICENSE](LICENSE)。