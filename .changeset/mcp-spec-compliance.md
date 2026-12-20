---
'@weapp-vite/mcp': patch
'weapp-ide-cli': patch
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(mcp): 补全工具注解、输出契约、截图图像块与资源错误协议

- 为 `@weapp-vite/mcp` 与 `weapp-ide-cli` 注册的全部 MCP 工具补全 `annotations`（`readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`）与宽松 `outputSchema`
- `weapp_devtools_capture` 返回标准 `image` 内容块与元数据文本摘要，同时保留原有 `structuredContent.result` 兼容结构
- `source-template` 资源模板读取失败时改为抛出标准 MCP 协议错误，不再返回普通错误文本
- `wv mcp init claude-code` 命令型配置显式补齐 `type: "stdio"`
