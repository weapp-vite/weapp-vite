---
title: AI 协作指南
description: 面向 weapp-vite 团队的 AI 协作入口，聚焦 Skills、MCP 与 llms.txt 三大章节。
keywords:
  - guide
  - ai
  - skills
  - mcp
  - llms
  - weapp-vite
---

# AI 协作指南

## Skills

`Skills` 负责给 AI 注入稳定的工程流程，减少“回答看起来对、执行却跑偏”的情况。

手动安装项目所需的 skills，例如原生项目：

```bash
npx skills add sonofmagic/skills --skill weapp-vite-best-practices
```

也可选择 pnpm 随依赖安装。Wevu / SFC、React 的命令和配置见 [AI Skills 使用指南](/guide/skills)。`create-weapp-vite` 默认跳过可选安装，启用后只安装当前模板的 skills。

如果你需要按任务快速选择 skill，可以直接看 [AI Skills 使用指南](/guide/skills)。如果你希望把 issue 修复、文档同步、DevTools e2e、SFC 排障和原生迁移串成可验收流程，可以看 [AI 任务工作流](/guide/ai-workflows)。

以下是按任务选用的能力建议，不是默认安装清单；贡献本仓库时才需要其中的文档、发布和 E2E 维护流程：

- 面向用户公开分发的流程优先沉淀到 `skills/*`。
- 项目架构、分包、构建编排问题优先用 `weapp-vite-best-practices`。
- 用真实编译产物测试页面/组件、查询、交互、事件与语义快照优先用 `mpcore-test`。
- 根据现有代码同步 `website`、`skills`、AI 指南时优先用 `docs-and-website-sync`。
- GitHub issue 修复、`e2e-apps/github-issues` 复现、pnpm change intent、repoctl 发布与 PR 闭环优先用 `release-and-changeset-best-practices`。
- WeChat DevTools runtime e2e、automator 复用、`reLaunch` 方案优先用 `weapp-devtools-e2e-best-practices`。
- `.vue` 宏、模板兼容、`v-model`/`usingComponents` 问题优先用 `weapp-vite-vue-sfc-best-practices`。
- React 19 JSX/TSX、`weapp.react`、render mode、React Compiler 和原生/Wevu bridge 优先用 `weapp-vite-react-best-practices`。
- `wevu` 生命周期、状态、事件、store、Wevu JSX/TSX，以及卡顿、掉帧、白屏、内存告警这类运行时治理优先用 `wevu-best-practices`。
- json-render catalog/spec、`$state` / `$bindState`、SpecStream 与预编译 renderer 优先用 `wevu-json-render-best-practices`。
- A2UI 1.0 surface、数据模型、节点投影、输入动作与递归宿主优先用 `wevu-a2ui-best-practices`。
- 原生小程序迁移到 `weapp-vite + 原生`，或继续迁移到 `weapp-vite + wevu + Vue SFC`，优先用 `native-to-weapp-vite-wevu-migration`。
- DevTools 自动化、`preview/upload/automator/config` 命令治理优先用 `weapp-vite-best-practices`。
- 先让 AI 明确使用哪个 Skill，再开始具体任务。

## MCP

`MCP` 负责把仓库真实能力暴露给 AI（读代码、搜代码、执行受限命令、调用 weapp-vite CLI）。

如果你是在其他仓库里使用 `weapp-vite`，而不是在这个 monorepo 里直接开发，推荐先让 AI 读取依赖包里随版本发布的本地文档：

- `node_modules/weapp-vite/dist/docs/index.md`
- `node_modules/weapp-vite/dist/docs/README.md`
- `node_modules/weapp-vite/dist/docs/mcp.md`

这样 AI 会先基于你当前安装版本的本地说明工作，再去执行 `wv screenshot`、`wv compare`、`wv ide logs --open` 或其他 CLI 命令。

如果项目本身就是通过 `create-weapp-vite` 创建的，还应优先读取项目根目录的 `AGENTS.md`。这个文件由脚手架自动生成，里面会把截图、截图对比、日志桥接等 AI 意图路由预先写好。

### AGENTS.md 工程化

本仓库将 `AGENTS.md` 作为可生成的项目级规则资产维护。规则源位于 `scripts/agents/`，通过显式 `base + overlay` 组合生成根目录、子目录和脚手架 profile：

```sh
pnpm agents:check     # 校验 schema、继承关系和生成文件漂移
pnpm agents:generate  # 刷新全部 AGENTS.md 与脚手架内置模板
```

生成的 `AGENTS.md` 带有来源标记；项目自己的额外约束请写入同目录的 `AGENTS.local.md`，脚手架和后续刷新不会覆盖该文件。`AGENTS.md` 负责项目级约束，`skills/*` 负责可复用的任务流程，两者保持独立。

### AI 意图路由

如果你希望 AI 在自然语言里稳定命中 mini-program runtime 能力，建议把下面这组映射写进项目级 `AGENTS.md`：

- 提到 `截图`、`页面快照`、`runtime screenshot`
  - 默认使用 `wv screenshot`
- 提到 `截图对比`、`diff`、`baseline`、`视觉回归`、`像素对比`
  - 默认使用 `wv compare`
- 提到 `DevTools 日志`、`运行时日志`
  - 默认使用 `wv ide logs --open`
- 提到 `preloadRule`、分包预下载或跨分包跳转审计
  - 默认使用 `wv analyze --preload`

除非目标明确是 Web runtime，否则不要退化成普通浏览器截图工具。

默认行为：

1. `weapp-vite` 默认启用 MCP 能力。
2. 默认不会自动启动 MCP 服务（`autoStart: false`）。

推荐先走客户端接入命令，而不是先手动研究 MCP 地址：

```bash
wv mcp init codex
wv mcp init claude-code
wv mcp init cursor
```

如果你只想打印配置，不直接写入文件：

```bash
wv mcp print codex
```

写入后建议立刻做一次检查：

```bash
wv mcp doctor codex
```

如果你已经通过 `pnpm dev`、`wv dev` 或 `wv mcp --transport streamable-http` 起好了 HTTP MCP 服务，也可以直接生成 HTTP 配置：

```bash
wv mcp init codex --transport http
wv mcp init claude-code --transport http
wv mcp init cursor --transport http
wv mcp init codex --transport http --url http://127.0.0.1:3088/mcp
```

如果你的 AI 客户端支持显式工具命名，建议优先直接调用：

1. `take_weapp_screenshot`
2. `compare_weapp_screenshot`

它们分别对应 `wv screenshot --json` 与 `wv compare --json`，比泛化的“browser screenshot”类工具更稳定。

手动启动（推荐）：

```bash
wv mcp
```

需要手动显式启动 HTTP 服务时：

```bash
wv mcp --transport streamable-http --host 127.0.0.1 --port 3088 --endpoint /mcp
```

可选：不在仓库目录执行时，再加 `--workspace-root <repo-root>`。

### 示例：驱动 wv screenshot 做验收

前置条件：

1. AI 客户端已接入 `weapp-vite` MCP。
2. 微信开发者工具已登录，并开启「设置 -> 安全设置 -> 服务端口」。
3. 如果连接失败，先执行 `wv ide doctor --json`，根据诊断结果修复 CLI、登录或服务端口问题。

可直接复制的提示词：

```text
你现在连接的是 weapp-vite MCP。请帮我完成一次小程序截图验收：
1. 先阅读 node_modules/weapp-vite/dist/docs/index.md 和 node_modules/weapp-vite/dist/docs/mcp.md，确认当前版本的本地说明。
2. 构建 e2e-apps/auto-routes-define-app-json（platform=weapp）。
3. 执行 wv screenshot，参数如下：
   - project: e2e-apps/auto-routes-define-app-json/dist/build/mp-weixin
   - page: pages/home/index
   - output: .tmp/mcp-screenshot.png
   - 使用 --json 返回结果
4. 检查 .tmp/mcp-screenshot.png 是否存在：
   - 存在输出 screenshot-ok
   - 不存在输出 screenshot-missing
5. 最后汇总：执行命令、关键输出、最终结论。
```

期望结果：

1. AI 输出 `screenshot-ok`。
2. 工作区产出 `.tmp/mcp-screenshot.png`。

### 示例：驱动 wv compare 做验收

可直接复制的提示词：

```text
你现在连接的是 weapp-vite MCP。请帮我完成一次小程序截图对比验收：
1. 先阅读 node_modules/weapp-vite/dist/docs/index.md、node_modules/weapp-vite/dist/docs/ai-workflows.md 和 node_modules/weapp-vite/dist/docs/mcp.md。
2. 构建 e2e-apps/auto-routes-define-app-json（platform=weapp）。
3. 如果 MCP 提供 `compare_weapp_screenshot` 工具，优先使用它；否则执行 `wv compare`，参数如下：
   - projectPath: e2e-apps/auto-routes-define-app-json/dist/build/mp-weixin
   - page: pages/home/index
   - baselinePath: .screenshots/baseline/home.png
   - diffOutputPath: .tmp/mcp-home.diff.png
   - maxDiffPixels: 100
   - 使用 JSON 结果
4. 如果对比通过，输出 compare-ok；否则输出 compare-failed。
5. 最后汇总：执行命令、关键输出、最终结论。
```

## AI 终端里的 DevTools 日志桥接

除了 MCP，`weapp-vite` 现在也支持把微信开发者工具里的小程序 `console` 日志直接桥接回 AI 终端。

这对下面几类场景特别有用：

1. 你让 AI 帮你改了一个页面或组件，想立刻看运行时日志。
2. 你在做 DevTools automator / 截图验收，希望终端里同时看到页面报错。
3. 你不想在「代码编辑器 / AI 终端 / DevTools 控制台」之间反复切换。

### 最小工作流

前置条件：

1. 微信开发者工具已登录。
2. 已开启「设置 -> 安全设置 -> 服务端口」。
3. 项目使用 `weapp-vite` 默认配置，或显式开启了 `weapp.forwardConsole`。

如果你当前就在 AI 终端里工作，推荐直接执行：

```bash
pnpm dev --open
```

默认配置下，`weapp.forwardConsole.enabled = 'auto'`。这意味着：

- 在普通人类终端里，默认不会自动附加日志桥。
- 在 Codex、Claude Code、Cursor CLI 等 AI 终端里，会自动尝试把小程序日志桥接回当前终端。

如果你希望手动进入持续监听模式，而不依赖自动检测，可执行：

```bash
wv ide logs --open
```

这个命令会：

1. 打开微信开发者工具。
2. 连接小程序 automator 会话。
3. 持续输出 `console.log / info / warn / error` 与未捕获异常。
4. 一直保持运行，直到你按 `Ctrl+C` 主动退出。

## 推荐的 AI 工具优先级

为了减少 AI 误用普通浏览器工具，建议统一约定以下优先级：

| 用户意图                                  | 默认工具                                  |
| ----------------------------------------- | ----------------------------------------- |
| 截图、页面快照、runtime screenshot        | `wv screenshot` / `take_weapp_screenshot` |
| 截图对比、baseline、diff、视觉回归        | `wv compare` / `compare_weapp_screenshot` |
| DevTools 日志、运行时日志、小程序 console | `wv ide logs --open`                      |
| 读取当前安装版本的本地说明                | `node_modules/weapp-vite/dist/docs/*.md`  |

只有当目标明确是 Web runtime，而不是微信开发者工具里的小程序运行时，才改用浏览器自动化、网页截图或 Playwright 一类 Web 工具。

### 推荐给 AI 的提示词

下面这段提示词适合直接发给接入终端能力的 AI：

```text
请在当前 weapp-vite 项目里帮我做一次 DevTools 终端联调：
1. 用 weapp 平台启动开发命令，并打开微信开发者工具。
2. 如果当前终端没有自动看到小程序 console，请改用 `wv ide logs --open` 进入持续监听。
3. 复现页面操作后，汇总终端里看到的 console 输出、warn、error 和未捕获异常。
4. 最后给出结论：问题是否已经复现、最关键的日志是哪一条、下一步建议改哪里。
```

### 相关配置

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    forwardConsole: {
      enabled: 'auto',
      logLevels: ['log', 'info', 'warn', 'error'],
      unhandledErrors: true,
    },
  },
})
```

更多字段说明见：[共享配置：weapp.forwardConsole](/config/shared#weapp-forwardconsole)

## llms.txt

`llms.txt` 负责给模型稳定喂上下文，减少遗漏与误判。

可用资源：

1. `/llms.txt`：轻量索引。
2. `/llms-full.txt`：完整语料。
3. `/llms-index.json`：结构化索引。

推荐喂给顺序：

1. 先 `/llms.txt` 建立目录语义。
2. 再按需读取 `/llms-full.txt`。
3. 最后结合 `/llms-index.json` 做结构化定位。

## 关联阅读

1. [CLI 命令参考](/guide/cli)
2. [AI Skills 使用指南](/guide/skills)
3. [AI 任务工作流](/guide/ai-workflows)
4. [共享配置：weapp.forwardConsole](/config/shared#weapp-forwardconsole)
5. [共享配置：weapp.mcp](/config/shared#weapp-mcp)
6. [调试与贡献](/guide/debug)
7. [@weapp-vite/mcp 包说明](/packages/mcp)
8. [AI 学习入口](/ai)

## 改动验收

页面和组件改动直接使用 Vitest 原生 API、`weapp-vite/test` 的真实构建产物与 headless simulator。涉及微信开发者工具行为时，使用 `weapp-vite/e2e` automator 或仓库 `e2e/ide` 中对应的 provider-compatible suite。详见[小程序改动验收](./acceptance)。
