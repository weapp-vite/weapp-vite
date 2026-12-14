# weapp-vite 核心代码架构文档

版本、运行环境和公开入口以 [`weapp-vite` 的包清单](../packages/weapp-vite/package.json) 为准。配置字段和兼容形状见 [`WeappViteConfig`](../packages/weapp-vite/src/types/config/main.ts)。

## 架构设计

### 1. 整体架构

weapp-vite 采用**服务导向架构（Service-Oriented Architecture）**。CLI 先通过内部 platform backend registry 生成有序执行计划，再由 backend driver 委托 `CompilerContext` 中的既有服务：

```
┌─────────────────────────────────────────────────────────────┐
│ PlatformBackendRegistry / ResolvedBackendExecution          │
│ miniprogram backend → web backend（按 capability 过滤）      │
└──────────────────────────────┬──────────────────────────────┘
                               │ driver delegation
┌─────────────────────────────────────────────────────────────┐
│                     CompilerContext                         │
├─────────────────────────────────────────────────────────────┤
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ ConfigService│  │ ScanService  │  │ BuildService │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │ NpmService   │  │ WxmlService  │  │ JsonService  │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │WatcherService│  │AutoImportSvc │  │AutoRoutesSvc │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│  ┌──────────────┐  ┌──────────────┐                        │
│  │ WebService   │  │ModuleGraphSvc│  │ RuntimeState │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
└─────────────────────────────────────────────────────────────┘
```

platform backend 是 CLI 与服务层之间的内部编排边界，不是第三方注册 API。第一阶段的详细 contract、执行顺序与后续阶段边界见 [平台后端运行时架构](./architecture/platform-backend-runtime.md)。

## 核心插件系统

### 插件流程 (`src/plugins/index.ts`)

```typescript
export function vitePluginWeapp(ctx, subPackageMeta?): Plugin[] {
  const groups: Plugin[][] = [
    [createContextPlugin(ctx)],  // 上下文提供者
    preflight(ctx),              // 预检查
    asset(ctx),                  // 资源处理
    autoRoutes(ctx),             // 自动路由
    autoImport(ctx),             // 自动导入
    weappVite(ctx, subPackageMeta), // 核心处理
    wxs(ctx),                    // WXS 处理
    css(ctx)                     // CSS 处理
  ]
  return flatten(groups)
}
```

### 核心插件详解

#### 1. **Core Plugin** (`src/plugins/core.ts`)

核心插件包含 4 个子插件：

| 子插件 | 职责 |
|--------|------|
| `createTakeQueryPlugin` | 处理 `take:` 指令，用于模块优化 |
| `createWxssResolverPlugin` | 解析 `.wxss` 文件为 `.css?wxss` |
| `createCoreLifecyclePlugin` | 核心生命周期管理 |
| `createRequireAnalysisPlugin` | 分析 `require()` 调用并按需打包 |

**核心功能**:
- 入口加载和模块解析
- 通过逻辑虚拟入口把 script、template、style、JSON、WXS、layout 与 `usingComponents` 接入真实模块图
- WXML 文件处理和组件注册
- Chunk 共享策略（主包与分包之间）
- 独立分包构建
- 页面预加载移除优化

#### 2. **CSS Plugin** (`src/plugins/css.ts`)

CSS 处理插件，支持：
- PostCSS 集成
- 预处理器支持
- 分包共享样式
- 样式作用域控制

#### 3. **WXS Plugin** (`src/plugins/wxs.ts`)

处理微信小程序的 WXS（WXML Script）文件。

#### 4. **Auto Import Plugin** (`src/plugins/autoImport.ts`)

自动导入组件功能：
- 扫描指定 glob 模式的组件文件
- 监听文件变化自动注册
- 支持自定义 Resolver

#### 5. **Auto Routes Plugin** (`src/plugins/autoRoutes.ts`)

自动路由生成：
- 虚拟模块 `weapp-vite/auto-routes`
- 扫描 `pages/` 目录生成路由清单
- HMR 支持

#### 6. **Workers Plugin** (`src/plugins/workers.ts`)

Web Worker 支持。

---

## 运行时服务

### 1. **ConfigService** (`src/runtime/configPlugin.ts`)

配置管理服务，负责：
- 加载 `vite.config.ts`
- 解析项目配置
- 合并默认配置

### 2. **BuildService** (`src/runtime/buildPlugin.ts`)

构建编排服务，核心功能：

```typescript
interface BuildService {
  queue: PQueue                          // 构建队列
  build: (options?) => Promise<...>     // 执行构建
  buildIndependentBundle: (root, meta)  // 独立分包构建
  getIndependentOutput: (root)          // 获取独立分包输出
  invalidateIndependentOutput: (root)   // 使独立分包失效
}
```

**特性**:
- 开发模式：使用 RolldownWatcher 实现热更新
- 生产模式：执行完整构建
- 并行构建：支持独立分包并行构建
- Worker 构建：独立的 Web Worker 构建

### 3. **ScanService** (`src/runtime/scanPlugin.ts`)

文件扫描服务，负责：
- 扫描 `app.json` 获取页面配置
- 扫描分包配置
- 扫描组件文件
- 检测独立分包

### 4. **NpmService** (`src/runtime/npmPlugin.ts`)

NPM 包构建服务：
- 将 node_modules 构建为 `miniprogram_npm`
- 支持缓存
- 依赖变化检测

### 5. **WxmlService** (`src/runtime/wxmlPlugin.ts`)

WXML 处理服务：
- WXML 模板解析
- 组件注册收集
- 模板增强处理

### 6. **JsonService** (`src/runtime/jsonPlugin.ts`)

JSON 配置处理服务。

### 7. **WatcherService** (`src/runtime/watcherPlugin.ts`)

文件监听服务：
- 管理 RolldownWatcher 实例
- 支持 sidecar watcher（独立分包、插件）
- 文件变化事件分发

### 8. **AutoImportService** (`src/runtime/autoImportPlugin.ts`)

自动导入服务：
- 组件自动发现
- 组件自动注册
- Resolver 机制

### 9. **AutoRoutesService** (`src/runtime/autoRoutesPlugin.ts`)

自动路由服务：
- 路由文件扫描
- 路由清单生成
- 虚拟模块导出

### 10. **WebService** (`src/runtime/webPlugin.ts`)

Web 运行时服务，用于 H5 平台构建。

### 11. **Platform Backend** (`src/backends/`)

平台后端层负责：

- 通过 `PlatformBackendDescriptor` 声明 backend id、别名、runtime 和 capabilities。
- 通过 `PlatformBackendRegistry` 校验唯一性、解析平台别名并确定执行顺序。
- 通过 `ResolvedBackendExecution` 向 CLI 提供单一执行计划，替代散落的 `runMini` / `runWeb` 控制流。
- 通过内置 driver 生成目标 inline config，并委托 `BuildService`、`WebService` 与现有 config merge 实现。
- 在命令结束时关闭 backend 持有的 watcher 或 Vite dev server 资源。

`runtimeTarget.ts` 继续保留公开兼容门面，但其目标解析来自 backend registry。六个小程序平台的标识、别名与静态平台能力仍统一来自 `@weapp-core/shared` 的 `MiniProgramPlatformDescriptor`。

### 12. **ModuleGraphService** (`src/moduleGraph/`)

`ModuleGraphService` 是 `CompilerContext` 内部的 compiler/build infrastructure，不是公开 API，也不是 platform backend。它通过窄 adapter 统一读取两类真实图：

- 构建期 `PluginContext` 的 `getModuleIds()`、`getModuleInfo()`、`resolve()` 与 `load()`。
- Vite dev server 的只读 `moduleGraph` 查询和模块失效。

源码 import/importer 关系只由 Vite/Rolldown 图持有。app、page、component 与 layout 使用稳定的逻辑虚拟入口；逻辑入口静态导入物理 script，并通过 sidecar virtual module 静态关联 template、style、JSON、WXS、layout 和 `usingComponents`。sidecar source 使用带稳定 marker 的 raw module request，仍经过正常 resolver 链，因此 alias、npm 和 `srcRoot` 外部 linked module 与普通源码依赖采用相同解析语义。

`addWatchFile` 只用于配置依赖、glob/目录拓扑、缺失 sidecar 候选和预处理器 include 等不能合理表示为模块的外部输入。无法直接映射到现有模块的 create/delete 会进入唯一的 topology full rescan 请求，不存在静默全量 fallback。

源码图与输出图分开管理：`ModuleGraphService` 负责源码 importer 追溯和失效；core plugin 只缓存 chunk module membership、chunk imports 与 chunk 到逻辑入口的输出归属。`generateBundle` 不再从 bundle 反推源码 import graph，最终文件仍完全由 Vite/Rolldown emit/generate/write。

### 13. **Runtime Provider** (`src/runtimeProviders/`)

Runtime provider 是 backend 与编译器之间的内部运行时绑定层，不是第三方注册 API。backend 决定构建目标和生命周期，编译模式决定当前产物需要哪一种 runtime：

| Provider | Backend | 编译模式 | 注入方式 |
|----------|---------|----------|----------|
| `native-miniprogram` | miniprogram | native | 不注入框架 runtime |
| `wevu-miniprogram` | miniprogram | Vue SFC | 通过稳定虚拟入口注入 wevu runtime |
| `web-runtime` | web | Web | 通过稳定虚拟入口注入 `@weapp-vite/web/runtime` |

编译器只生成 `virtual:weapp-vite/runtime` 模块族，不直接引用具体 runtime 包路径。`@weapp-core/constants` 持有 contract version 和虚拟 ID，`@weapp-core/shared` 持有跨包 descriptor 类型，`RuntimeProviderRegistry` 根据 backend 与编译模式选择唯一 provider。Vite resolver 再把虚拟入口解析到 provider 声明的 development/production 入口。Web provider 会先按 Node package exports 定位自身物理入口，避免应用 tsconfig alias 把包子路径改写到错误位置，然后仍交给 Vite resolve/load 和 Rolldown bundle。

wevu 保留 runtime、reactivity 与 template 三个语义入口，避免破坏既有 shared chunk 拆分。Web 编译器的 runtime import 与 HMR accept footer 都由 `web-runtime` provider 注入。provider 缺少入口、入口无法解析或 contract version 不匹配时直接报错，不允许静默切换到其他 runtime。

该层只负责模块绑定和 HMR contract，不拥有源码 import graph、output graph 或文件写入。最终 runtime chunk 仍由 Vite/Rolldown 的 resolve、load、emit 和 write 生命周期生成。

---

## Chunk 共享策略

**配置** (`src/runtime/chunkStrategy/`):

```typescript
type SharedChunkStrategy = 'hoist' | 'duplicate'
```

| 策略 | 行为 |
|------|------|
| `duplicate` (默认) | 将共享代码复制到各自的分包中 |
| `hoist` | 将跨分包共享代码提炼到主包 common.js；仅被单个普通分包复用的模块输出到该分包 common.js |

**优化逻辑**:
1. 分析主包和分包的共享模块
2. 根据策略决定如何处理共享代码
3. 支持强制复制模式（忽略主包引用）
4. 冗余体积警告（默认阈值 512KB）

---

