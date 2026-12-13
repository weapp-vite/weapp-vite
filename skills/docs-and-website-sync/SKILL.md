---
name: docs-and-website-sync
description: 面向 weapp-vite monorepo 的文档、website 与公开 skills 同步工作流。适用于源码能力变化后同步配置、CLI、React/Wevu/Vue SFC、json-render/A2UI、多平台、mpcore、README、packaged docs、脚手架 `AGENTS.md`、AI skills 元数据和触发回归入口。
---

# docs-and-website-sync

## 用途

根据源码、类型和 CLI 核对行为。先更新拥有该主题的正文，再核对各入口的摘要、链接和兼容承诺。

## 何时使用

- 用户要求“根据现有代码更新 website/docs/skills”。
- `weapp-vite`、`wevu`、`weapp-ide-cli`、`@wevu/json-render`、`@wevu/a2ui` 或脚手架新增了配置、CLI 命令、AI 工作流。
- 网站配置页、AI 指南、包说明和 skills 之间出现漂移。
- 新增或调整这些公开能力：
  - `weapp.autoRoutes` / `routeRules` / layout
  - `.weapp-vite` 支持文件与 `wv prepare`
  - `forwardConsole` / `mcp init|print|doctor`
  - `wv screenshot` / `wv compare` / `wv ide logs`
  - `wv analyze --markdown|--report pr|--budget-check|--hmr-profile` 与 `weapp.analyze`
  - `web` runtime / `lib` mode / 多平台 / npm / 分包 / worker
  - React 19 / JSX/TSX / mpcore headless parity
  - json-render / A2UI 包、随包 skills 与渲染边界
  - `create-weapp-vite` 的 AI skills 安装与 `AGENTS.md`

## 不适用场景

本 skill 聚焦“对外文档与技能入口同步”。

- 工程配置、构建策略、CLI 分发：使用 `weapp-vite-best-practices`。
- `.vue` 宏、模板和 SFC 兼容：使用 `weapp-vite-vue-sfc-best-practices`。
- `wevu` 运行时语义：使用 `wevu-best-practices`。
- DevTools runtime e2e：使用 `weapp-devtools-e2e-best-practices`。
- React runtime、render mode 和组件 bridge：使用 `weapp-vite-react-best-practices`。
- json-render catalog/spec 或 A2UI surface 的实现语义：分别使用 `wevu-json-render-best-practices`、`wevu-a2ui-best-practices`；本 skill 只负责同步其文档与分发入口。

## 核心流程

1. 先查事实来源，不要在旧文案之间互相复制：
   - `packages/weapp-vite/src/types/config/**`
   - `packages/weapp-vite/src/cli/**`
   - `packages/weapp-ide-cli/src/cli/**`
   - `packages-runtime/react/src/**`
   - `packages-runtime/json-render/src/**`、`packages-runtime/json-render-components/**`
   - `packages-runtime/a2ui/src/**`
   - `packages-runtime/wevu/src/**`
   - `mpcore/packages/**`
   - `packages/weapp-vite/docs/README.md`
   - `packages/weapp-vite/docs/mcp.md`
   - `packages/weapp-vite/docs/volar.md`
   - `packages/weapp-vite/docs/define-config-overloads.md`
   - `packages/weapp-vite/docs/packaged/**`
   - `packages/weapp-vite/scripts/sync-package-docs.mjs`
   - `packages/create-weapp-vite/src/agents.ts`
   - `packages/create-weapp-vite/src/skills.ts`
   - `skills/*/SKILL.md`
   - `packages/*/skills/*/SKILL.md`
   - `packages-runtime/*/skills/*/SKILL.md`
2. 确定现有正文归属。配置、CLI、模板等公共用法由官网完整维护，README 保留入口和最小示例；若包 README 已承载某项能力的完整契约（如 `@mpcore/test`、`@wevu/json-render`），以包 README 为准，官网维护公开入口、集成示例与摘要并链向 README；其余主题按下述入口表分工。随包文档维护清单内的版本化离线说明，`AGENTS.md` 与 skills 分别维护执行约束和操作流程。按读者和发布形态核对入口：
   - 配置变化：`website/config/**`
   - CLI / AI / MCP：`website/guide/**`、`website/packages/**`、`website/.vitepress/components/AiLearningPage.vue`、`packages/weapp-vite/README.md`
   - 脚手架与 AI 约束：`website/packages/create-weapp-vite.md`、`packages/create-weapp-vite/src/agents.ts`
   - 运行时与框架：`website/config/vue.md`、`website/config/wevu.md`、`website/packages/web.md`
   - React：`website/config/react.md`、`docs/integration/react.md`、React 模板与 `@weapp-vite/react` README
   - json-render / A2UI：`website/packages/wevu-json-render*.md`、`website/packages/wevu-a2ui.md`、`docs/integration/json-render.md`、`docs/integration/a2ui.md` 与两个包 README
   - 多平台与 headless：`website/guide/multi-platform.md`、mpcore package docs、provider-compatible e2e
3. 同步 AI 合约口径：
   - 先读根 `AGENTS.md`
   - 再读 `node_modules/weapp-vite/dist/docs/*.md`
   - `MCP 接入` -> `wv mcp init|print|doctor <codex|claude-code|cursor>`
   - `运行时检查` -> `weapp_devtools_*` / `weapp_runtime_*` tools
   - `截图` -> `wv screenshot` / `take_weapp_screenshot`
   - `截图对比` -> `wv compare` / `compare_weapp_screenshot`
   - `日志` -> `wv ide logs --open`
   - `分析报告` -> `wv analyze --markdown|--report pr|--budget-check|--hmr-profile`
   - `.weapp-vite` 支持文件 -> `wv prepare`
4. 生成资产只通过脚本或构建刷新，不手改：
   - `website/public/llms-index.json`
   - `website/public/seo-quality-report.json`
5. skill 新增、删除或合并时，核对[同步清单](references/docs-sync-checklist.md)。仅更新受影响的分发、导航、引用和触发契约。
6. 按最小范围验证：
   - 涉及 skill 正文、元数据或分发时运行 `pnpm skills:check`
   - 涉及 `website/**` 时跑 `pnpm --filter website-weapp-vite build`
   - 涉及 skill 触发/评分时再跑 `pnpm skills:score:json`

## 能力主题映射

- HMR：以 `packages/weapp-vite/docs/packaged/weapp-config.md`、`website/config/hmr.md` 和真实 e2e 为准。
- 插件：以 `pluginRoot` 类型、`website/guide/plugin.md`、模板 AGENTS 和 `dist-plugin` 验收为准。
- router/Web runtime：分别核对 `packages-runtime/wevu/docs/router-*.md` 与 `website/guide/web-runtime-*.md`，不要合并成浏览器语义。
- native AST/HMR 性能：同步 profile、fallback 和 correctness 结论，不只同步倍率宣传。
- React/Wevu JSX：明确项目级 owner、微信平台限制和 bridge 边界，不把两条 JSX 编译链混写。
- mpcore parity：同步 provider 选择、三层覆盖和“真实 DevTools 行为为准”的增量规则。
- skill 元数据：每个公开 skill 都应有 `agents/openai.yaml`，并在触发回归清单中有主场景、边界场景和冲突场景。

## 约束

- 不要跳过源码核对直接改文案。
- 同步以事实和入口一致为准。一个主题优先维护已有正文，其余入口按需更新摘要或链接。离线文档保留独立可用的内容。
- 不要手工维护生成资产。
- 不要把小程序运行时截图能力写成泛化的浏览器截图。
- 不要忽略脚手架生成的 `AGENTS.md` 与本地 `dist/docs`，它们属于当前产品合约。

## 输出

应用本 skill 时，输出必须包含：

- 能力变化点。
- 受影响入口列表。
- 具体修改文件。
- 验证命令。
- 如有生成资产，说明刷新方式。

## 完成标记

- 配置页、CLI 页、AI 指南、包说明、skills 与真实实现一致。
- `wv` / `weapp-vite` 双命令、`prepare`、`mcp init|print|doctor`、`forwardConsole`、`analyze`、`screenshot/compare/ide logs` 没有文档漂移。
- `create-weapp-vite` 的 AI skills 安装与 `AGENTS.md` 模板说明一致。
- 本地随包文档 `dist/docs` 的优先级已经写清楚。

## 参考资料

- `references/docs-sync-checklist.md`
