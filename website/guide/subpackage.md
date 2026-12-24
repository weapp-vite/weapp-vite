---
title: 分包指南
description: 微信小程序的分包机制在 Weapp-vite 中得到完整支持。本页帮你快速搞清楚两件事：
keywords:
  - 调试
  - 分包
  - guide
  - subpackage
  - 分包指南
  - 微信小程序的分包机制在
  - Weapp-vite
  - 中得到完整支持。本页帮你快速搞清楚两件事：
---

# 分包指南

微信小程序的分包机制在 `weapp-vite` 中得到完整支持。本页帮你快速搞清楚两件事：

- **普通分包 vs 独立分包** 有什么区别（哪些能互相引用、哪些不能）
- **Weapp-vite 会怎么分发产物**（共享代码/依赖/样式会落到哪里）

如果你需要原理级配置（`weapp.subPackages`、`weapp.chunks` 等），请继续阅读 [配置文档 · 分包配置](/config/subpackages.md)、[配置文档 · 共享 Chunk 配置](/config/chunks.md) 与 [配置文档 · Worker 配置](/config/worker.md)。

先记住 3 句话：

- **只想开启分包**：直接沿用官方 `app.json.subPackages` 写法即可，Weapp-vite 会识别并按分包输出。
- **想共享主题/基础样式**：用 [`weapp.subPackages[].styles`](/config/subpackages.md#subpackages-styles) 交给构建器注入，别手写一堆相对路径 `@import`。
- **想控制共享代码怎么落盘**：关注 `weapp.chunks.sharedStrategy`（`duplicate` vs `hoist`）。

官方说明可参考：[分包加载 - 微信官方文档](https://developers.weixin.qq.com/miniprogram/dev/framework/subpackages.html)。以下内容聚焦于 `weapp-vite` 的行为和调优手段。

::: tip 分包配置入口
通过 [`weapp.subPackages`](/config/subpackages.md#weapp-subpackages) 可以为每个 `root` 单独开启独立编译、注入 `inlineConfig`、覆盖自动组件导入和共享样式。若还要控制 npm 依赖落位，请配合 [`weapp.npm.subPackages`](/config/npm.md#主包--分包依赖落位) 使用。
:::

> [!NOTE]
> 文档里提到的 **Rolldown** 是 `weapp-vite` 内置的打包器：语法与 Vite/Rollup 插件体系兼容，但针对小程序做了额外的“分包产物分发”优化。可以把它看作「为小程序量身定制的 Rollup」；同一个 Rolldown 上下文意味着编译出的模块、样式和资源可以互相复用。

先看总览模型：

```mermaid
flowchart LR
  SRC[源码模块] --> NORMAL[普通分包: 同一构建上下文]
  SRC --> IND[独立分包: 隔离构建上下文]
  NORMAL --> CH[可用 sharedStrategy 做共享优化]
  IND --> ISO[不与主包/其它分包共享 JS 产物]
```

## 普通分包

普通分包会被视为和整个 `app` 是一个整体：主包 + 所有普通分包在**同一个 Rolldown 上下文**里构建，因此“共享/复制模块”这类优化是可行的。

微信运行时的限制（简化版）：

- `packageA` 不能直接 `require` `packageB` 的 JS，但可以引用主包与自身分包内的 JS。（使用“分包异步化”时此限制会放宽）
- `packageA` 不能引用 `packageB` 的模板（WXML），但可以引用主包与自身分包内的模板。
- `packageA` 不能直接使用 `packageB` 的静态资源，但可以使用主包与自身分包内的资源。

### 代码产物的位置（核心 4 条）

1. 模块只被一个分包引用：产物只在该分包内。
2. 模块被多个分包引用且主包不引用：由 `sharedStrategy` 决定落位。
3. 模块被主包和任一分包同时引用：统一进入主包 `common.js`。
4. 分包 A 不能直接引用分包 B 的源码：需先抽到主包或公共目录。

```mermaid
flowchart TD
  S[识别模块引用方] --> M{主包是否引用?}
  M -->|是| R[落到主包 common.js]
  M -->|否| N{是否被多个分包引用?}
  N -->|否| P[落到单分包产物]
  N -->|是| C[按 sharedStrategy 分发]
```

### sharedStrategy = duplicate（默认）

适合“分包首开优先”。跨分包共享模块会复制到各分包共享产物，避免回主包拉取。

```mermaid
flowchart LR
  A[subpackage A page] --> U[共享模块 util 或 npm]
  B[subpackage B page] --> U
  U --> SA[A/__shared__/common.js]
  U --> SB[B/__shared__/common.js]
```

### sharedStrategy = hoist

适合“减少重复代码优先”。跨分包共享模块统一提升到主包 `common.js`；主包也消费时保留在主包，只被单个普通分包复用的模块输出到该分包并被构建为 `<分包根>/common.js`。

```mermaid
flowchart LR
  A[subpackage A page] --> U[共享模块 util 或 npm]
  B[subpackage B page] --> U
  U --> R[main/common.js]
```

### 何时选 duplicate / hoist

```mermaid
flowchart TD
  T[确定优化目标] --> Q{更在意什么?}
  Q -->|分包首开速度| D[选 duplicate]
  Q -->|包体去重与统一管理| H[选 hoist]
```

### 精细化参数（按需开启）

- `forceDuplicatePatterns`：当导入图里出现“伪主包引用”时，强制某些目录仍按分包复制。
- `duplicateWarningBytes`：给 `duplicate` 的冗余体积设置告警阈值。

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    chunks: {
      sharedStrategy: 'duplicate', // 或 'hoist'
      // forceDuplicatePatterns: ['action/**'],
      // duplicateWarningBytes: 768 * 1024,
    },
  },
})
```

## 分包异步化

跨包自定义组件与跨包 JS 模块使用的是两套微信宿主协议，不要混在一起配置。

### 异步加载分包组件

页面或组件通过 `usingComponents` 指向另一个分包的组件，并用 `componentPlaceholder` 声明下载完成前的占位组件：

```jsonc
{
  "usingComponents": {
    "order-card": "/packages/order/components/order-card/index"
  },
  "componentPlaceholder": {
    "order-card": "view"
  }
}
```

`weapp-vite` 会把 `usingComponents` 纳入逻辑模块图，确保只在 JSON 中引用的组件仍按原分包路径输出；线上下载、占位和替换由微信基础库完成（微信官方文档要求基础库 `2.11.2+`，低于该版本等同于未配置占位组件；配合 `lazyCodeLoading: "requiredComponents"` 时，带占位的组件会按微信“用时注入”语义先渲染占位、再注入替换）。

- **Vue SFC 命名对齐**：在 `.vue` SFC（`definePageJson`、`defineComponentJson` 或 `<json>` 块）中使用 PascalCase 声明 `componentPlaceholder` 时，构建期会自动把键名以及命中的当前已声明自定义占位组件名规范化为 kebab-case，与输出后的 `usingComponents` 保持一致；内置组件（如 `view`）保持原样。
- **构建期静态告警（仅 `weapp` 平台，非阻断）**：在输出最终页面/组件 JSON 时，`weapp-vite` 会校验以下约束并输出警告，不自动静默生成占位组件：
  - 跨分包组件引用缺少 `componentPlaceholder`（普通分包引用主包组件无需占位；独立分包引用主包或其他分包组件需配置占位）；
  - `componentPlaceholder` 存在不在当前文件 `usingComponents` 中的孤立键；
  - 占位值为空、非字符串，或既不是内置组件也未在当前 JSON（或全局 `app.json`）声明；
  - 占位组件自身不可立即可用（例如指向仍需异步加载的跨包组件，或自身也配置了生效中的占位组件）。
- **分析覆盖口径**：`wv analyze` 仅将通过上述有效性校验的 `componentPlaceholder` 计为已覆盖，避免无效占位静默掩盖组件迁移建议。

### 异步加载分包 JS

微信提供 callback 与 Promise 两种写法（微信官方文档要求基础库 `2.11.2+`，发布建议设置最低基础库 `>= 2.11.2`；监听异步加载失败的 `wx.onLazyLoadError` 需基础库 `2.24.3+`）：

```ts
require('../../packages/order/modules/price', (moduleExport) => {
  console.log(moduleExport.formatPrice(100))
}, (error) => {
  console.error(error)
})

const moduleExport = await require.async('../../packages/order/modules/price')
console.log(moduleExport.formatPrice(100))
```

构建时，`weapp-vite` 会把 callback 写法规范化为等价的 `void require.async(path).then(success, fail)`，并将两种写法的目标模块作为异步 chunk 输出。源码路径带 `.ts` 等扩展名时，调用参数会同步改为实际 `.js` 产物路径。这可以避免打包器把 callback `require` 错当成同步 CommonJS 依赖并提升到主包。

除 `.js` / `.ts` 外，同样支持在 `.vue` SFC（`<script>` / `<script setup>`）、`.mts` / `.cts` / `.mjs` / `.cjs` 与 `.tsx` / `.jsx` 中直接编写 `require.async`、回调 `require` 或启用 `dynamicImports: 'native'` 后的跨普通分包 `import()`；计算属性调用（如 `require[async](...)`）不会被误改写。在默认 `sharedStrategy: 'duplicate'` 下，被复制到 `<分包根>/weapp-shared/common.js` 等共享资产中的 `require.async` 路径标记也会同步按最终输出位置重写为相对路径，并保留对应的 sourcemap 映射。

如果希望继续使用标准 `import()` 写法，可以显式启用微信原生分包加载模式：

```ts
export default defineConfig({
  weapp: {
    chunks: {
      dynamicImports: 'native',
    },
  },
})

const moduleExport = await import('../../packages/order/modules/price.ts')
```

当静态相对路径跨入 `app.json` 已声明的普通分包时，这个调用会转换为 `require.async('../../packages/order/modules/price.js')`。目标的静态依赖也会留在目标分包。

需要注意：

- 模块路径必须是静态相对路径字面量，不能使用运行时拼接，也不要使用绝对路径。
- 目标 root 必须出现在最终 `app.json.subPackages` 中；使用自动路由且 root 不符合默认约定时，同时配置 `weapp.subPackages.<root>`。
- `dynamicImports: 'preserve'` 保留 bundler 动态 chunk；只有显式使用 `native` 时才转换符合条件的跨普通分包 `import()`。
- 动态表达式、裸模块、同包导入、独立分包目标、非微信平台及 `requirePlugin` / `requirePlugin.async` 当前不会转换。
- 发布前检查目标模块仍位于对应分包，并通过真机或 DevTools runtime 验证首次下载，不要只依赖本地文件已齐全的开发预览。

## 将现有原生小程序接入为宿主分包

已有原生小程序可以作为宿主应用中的一个普通分包逐步接入。保留宿主作为唯一应用入口，把需要复用的页面、组件和资源放进宿主的 `srcRoot`，再由宿主的 `app.json` 注册分包。原生 `.wxml`、`.wxss`、`.js`、`.json` 和 `.wxs` 文件可以继续使用，不必先改写为 Vue SFC。

```text
src/
├─ app.json
├─ app.ts
├─ pages/
│  └─ home/index.ts
└─ packages/
   └─ legacy/
      ├─ pages/
      │  ├─ index/index.wxml
      │  └─ detail/index.wxml
      └─ components/
```

在宿主的 `app.json` 中保留主包页面，并声明旧项目页面所属的分包。`pages` 中的路径相对于 `root`：

```json
{
  "pages": ["pages/home/index"],
  "subPackages": [
    {
      "root": "packages/legacy",
      "name": "legacy",
      "pages": ["pages/index/index", "pages/detail/index"]
    }
  ]
}
```

应用级的 `App()`、`app.json`、全局样式、`window`、`tabBar`、插件和云开发配置仍由宿主统一承载，需要合并或适配。不能将另一套完整小程序直接作为第二个应用嵌入；页面跳转路径也要包含分包根目录，例如 `/packages/legacy/pages/detail/index`。

开发时可以只构建宿主主包和这个分包：

```bash
wv dev --scope main,packages/legacy
```

`--scope` 只筛选同一个应用本轮参与构建的主包和分包，不会合并另一个独立项目的构建产物。发布前使用宿主配置执行完整的 `wv build`，再检查完整路由、依赖落位和包体积。只有分包需要在主包尚未下载时独立启动，才设置 `independent: true`，并按独立分包规则处理对主包资源的依赖。

## 独立分包

独立分包和整个 `app` 是隔离的：它们会在**不同的 Rolldown 上下文**里构建，因此不会和主包/其他分包共享复用的 JS 代码。

独立分包引用公共目录中的图片时，会在自己的包内保留可访问的产物。如果主包或普通分包还通过 `tabBar.iconPath`、脚本字符串或模板属性访问原路径，构建器会同时保留该路径。仅在独立分包使用时，不会因为这次引用再复制一份到主包。动态拼接的文件名无法可靠推断，建议使用显式导入。

```mermaid
flowchart LR
  MAIN[主包 + 普通分包] --> MCTX[上下文 A]
  IND[独立分包] --> ICTX[上下文 B]
  MCTX -. 不共享 JS 产物 .-> ICTX
```

- **独立分包不能依赖主包和其他分包的内容**，包括 JS、模板、WXSS、自定义组件、插件等。（使用“分包异步化”时，JS/自定义组件/插件会放宽）
- 主包的 `app.wxss` 对独立分包无效：不要依赖主包全局样式。
- `App` 只能在主包里定义：独立分包里不要定义 `App()`，否则行为不可预期。
- 独立分包中暂时不支持使用插件。

### 只构建主包和指定分包

如果你的项目有很多分包，但当前只需要开发订单、会员等少数业务域，可以使用 scoped build：

```bash
wv dev --scope main,packages/order
wv build --scope packages/order
```

`--scope` 不是简单地在构建结束后删除目录，而是在入口阶段裁剪本次构建的 app 注册图：

- `main` 表示主包。
- `packages/order` 匹配 `app.json.subPackages[].root`。
- `wv build --scope packages/order` 默认仍包含主包。
- 最终产物 `app.json.subPackages` 只包含参与 scope 的分包。
- 未参与 scope 的分包页面不会被注册到本次产物。
- `preloadRule.packages` 会按参与 scope 的分包 `root` / `name` 裁剪；主包标记 `__APP__` 也会跟随主包范围。
- `tabBar.list` 会删除未注册的页面，剩余不足 2 项时直接删除整个 `tabBar`，避免生成微信无法加载的配置。
- 开启 `autoRoutes` 时，`weapp-vite/auto-routes` 也只导出参与 scope 的主包页面和分包页面。

也可以把常用 scope 固化到配置里：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    buildScope: {
      includeMainPackage: true,
      include: ['packages/order'],
    },
  },
})
```

> [!NOTE]
> scoped build 更适合开发和局部验证。发布前仍建议跑一次不带 scope 的完整构建，确认所有分包注册、依赖落位和包体分析都覆盖完整小程序。

### 单独开发某个分包

如果目标只是聚焦开发一个业务分包，而它运行时仍属于宿主应用，优先使用前文的 `--scope` 局部构建。它会按 `app.json` 中登记的主包和分包构建所选范围，不需要改变分包的运行时属性。

`independent: true` 表示独立分包的运行时契约，不是单独开发的开关。只有当分包需要在不下载主包的情况下启动时，才在 `app.json` 中将其标记为独立分包，并确保页面和依赖符合独立分包限制：

```jsonc
// src/app.json
{
  "pages": ["pages/index/index"],
  "subPackages": [
    {
      "root": "packages/order",
      "pages": ["pages/index", "pages/detail"],
      "independent": true,
      // 可选：分包级入口（基于 root 的相对路径），用于放分包初始化逻辑
      "entry": "index.ts"
    }
  ]
}
```

2. 在 `vite.config.ts` 或 `weapp-vite.config.ts` 里为该 `root` 配置 `weapp.subPackages`（关键是 `independent`，其余按需）：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    subPackages: {
      'packages/order': {
        independent: true,
        inlineConfig: {
          // 在这里添加独立分包的大包配置
          define: {
            'import.meta.env.ORDER_DEV': JSON.stringify(true),
          },
        },
      },
    },
  },
})
```

> [!TIP]
> `independent` 会影响运行时依赖边界和构建上下文。开发与发布配置应保持一致；如果只需要减少本轮构建范围，使用 `--scope`，发布前再执行不带 scope 的完整构建。

## 分包样式共享

[`weapp.subPackages[].styles`](/config/subpackages.md#subpackages-styles) 能把重复的 `@import` 交还给构建器处理：声明一次主题、设计令牌或基础布局，普通分包与独立分包都会在生成样式时自动插入对应的共享入口。

```mermaid
flowchart LR
  STYLES[styles 配置] --> NORMAL[普通分包]
  STYLES --> IND[独立分包]
  NORMAL --> NINJ[复用样式产物并注入 @import]
  IND --> IINJ[在独立上下文编译并注入 @import]
```

> [!TIP]
> 分包根目录下若存在 `index.*` / `pages.*` / `components.*`（默认扫描 `.wxss`/`.css`），Weapp-vite 会自动识别它们作为共享入口，零配置即可复用。

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    subPackages: {
      'packages/member': {
        // 普通分包：共享主题变量和页面级样式
        styles: [
          'styles/tokens.css',
          { source: 'styles/layout.wxss', scope: 'pages' },
        ],
      },
      'packages/offline': {
        independent: true,
        // 独立分包：会在独立上下文重新编译并注入 @import
        styles: [
          {
            source: 'styles/offline-theme.scss',
            include: ['pages/**/*.wxss', 'components/**/*.wxss'],
          },
        ],
      },
    },
  },
})
```

- 普通分包与主包共享 Rolldown 上下文，样式产物只生成一次，并在分包页面/组件头部自动注入 `@import`。
- 独立分包会在专属上下文重新编译同一份源文件，保持样式同步且无需手动维护相对路径。
- `scope` / `include` / `exclude` 可精准控制注入范围，配合 HMR 调试体验与主包一致。

更多细节（如产物位置与对象写法）可查看[配置文档 · 样式共享实战](/config/subpackages.md#subpackages-styles)。

### 调试建议

1. 确认 `app.json` 中的 `independent: true` 是否与 `vite.config.ts` 或 `weapp-vite.config.ts` 中的 `weapp.subPackages` 保持一致。
2. 利用 `weapp.debug.watchFiles` 查看产物位置，确认独立分包是否生成独立的 `miniprogram_npm`。
3. 如果分包引用到了主包路径，构建会报错提示，请及时调整引用方式或拆分公共模块。

### 分析产物布局

快速核对“源码最终落在主包 / 分包 / 共享 chunk”的最短路径：

```json
{
  "scripts": {
    "analyze": "wv analyze"
  }
}
```

然后执行：

```bash
pnpm run analyze
```

默认会输出人类可读摘要，并在可用时打开分析仪表盘。需要对接 CI 或自定义检查时，用 JSON、Markdown 或预算检查模式：

```bash
pnpm run analyze -- --json --output report/analyze.json
pnpm run analyze -- --markdown --output report/analyze.md
pnpm run analyze -- --budget-check
```

输出文件会包含主包、分包、共享 chunk、源码映射和组件依赖建议，便于做体积预警和规则校验。若配置了 `weapp.analyze.budgets`，`--budget-check` 会在超限时返回非 0 退出码；若保持默认历史快照，Markdown / PR 报告会对比上一份快照并输出增量归因。

更多预算和历史快照配置见 [Analyze 报告配置](/config/analyze.md)。

## 常见问题

- **本地运行时报路径错误？** 检查页面是否引用了其他分包的资源，或在 `weapp.chunks` 中启用了与你项目不符的策略。
- **产物体积过大？** 使用 `weapp.npm.mainPackage.dependencies` 与 `weapp.npm.subPackages.<root>.dependencies` 精确声明主包/分包 npm 依赖落位。
- **想在分包中调试 Worker？** 记得同时在 `weapp.worker` 中声明入口，并确保 Worker 文件位于对应分包目录。
