---
title: Web 运行时配置 experimental
description: weapp-vite 可选集成浏览器端运行时 @weapp-vite/web，用于预览、兼容验证、截图联调与 AI 调试。
keywords:
  - 配置
  - config
  - web
  - 运行时
  - experimental
  - AI
---

# Web 运行时配置 <span class="wv-badge wv-badge--experimental">experimental</span> {#web-config}

`weapp.web` 用于接入浏览器端运行时（`@weapp-vite/web`），让你在 Web 环境里做这些事：

- 快速预览页面结构和样式
- 调试模板编译与运行时表达式
- 做兼容验证
- 在 AI 联调、截图、截图对比前先跑一轮浏览器链路

> [!WARNING]
> `weapp.web` 仍是实验能力。它适合开发和调试，不应作为小程序真机或 DevTools 验收的唯一依据。

[[toc]]

## CLI 快速运行

无需先在 `weapp.web` 中声明配置即可通过 CLI 临时启用 Web runtime。项目根目录需要有引用 `/@weapp-vite/web/entry` 的 `index.html`：

```bash
wv dev -p web --host
wv build -p web
```

推荐将它们固定为 `dev:web` 和 `build:web` scripts。`web` 是浏览器 runtime 的规范平台名，`h5` 仅作为向后兼容别名保留；未选择 Web 平台时，原有小程序构建行为不变。

新项目如果还需要输出微信、支付宝、抖音、百度、京东和小红书，可以按源码风格选择原生 `multi-platform` 或 Wevu + Vue SFC 的 `multi-platform-sfc` 模板。两者都配置了独立的 Web 脚本和输出目录，完整工作流见[多平台构建指南](/guide/multi-platform)。

## `weapp.web` {#weapp-web}

- **类型**：
  ```ts
  interface WeappWebConfig {
    enable?: boolean
    root?: string
    srcDir?: string
    outDir?: string
    pluginOptions?: Partial<Omit<WeappWebPluginOptions, 'srcDir'>>
    vite?: InlineConfig
  }
  ```

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    web: {
      enable: true,
      root: '.',
      srcDir: 'src',
      outDir: 'dist/web',
      pluginOptions: {
        wxss: {
          designWidth: 750,
        },
        form: {
          preventDefault: true,
        },
        runtime: {
          executionMode: 'safe',
          warnings: {
            level: 'warn',
            dedupe: true,
          },
          viewport: {
            mode: 'mini-program',
            maxWidth: 375,
            desktopBreakpoint: 600,
          },
          routing: {
            mode: 'history',
            base: '/mini',
            customRoutes: {
              'pages/index/index': '/',
              'pages/detail/index': ['/detail', '/d'],
            },
            redirects: {
              '/pages/old-detail/index': '/detail',
            },
          },
          seo: {
            defaultTitle: '商城',
            titleTemplate: '%s | Web Demo',
            description: '小程序页面的 Web 运行时演示。',
          },
          resourceHints: {
            links: [{ rel: 'preconnect', href: 'https://cdn.example.com' }],
          },
        },
      },
      vite: {
        server: {
          host: true,
          port: 5173,
        },
      },
    },
  },
})
```

## 字段说明

### `enable`

- **类型**：`boolean`

控制是否启用 Web 运行时。

通常只要配置了 `weapp.web` 且 `enable !== false`，它就会生效。

### `root`

- **类型**：`string`

Web 项目根目录，通常是 `index.html` 所在目录。

### `srcDir`

- **类型**：`string`

Web 运行时侧使用的小程序源码目录。默认会尽量与 `weapp.srcRoot` 保持一致。

### `outDir`

- **类型**：`string`

Web 产物输出目录，默认一般是 `dist/web`。

### `pluginOptions`

- **类型**：`Partial<Omit<WeappWebPluginOptions, 'srcDir'>>`

透传给 `@weapp-vite/web` 插件层。

常见字段包括：

- `wxss`
- `form`
- `templateInput`
- `runtime`

其中比较关键的是：

- `runtime.executionMode`
  - `compat`
  - `safe`
  - `strict`
- `runtime.warnings.level`
  - `warn`：默认，以警告输出
  - `error`：以错误日志输出，不把兼容提示变成编译失败
  - `off`：关闭输出
- `runtime.warnings.dedupe`
  - 默认 `true`；运行时按告警 key 去重，开发期标签诊断按下述作用域去重
- `runtime.viewport.mode`
  - `mini-program`：移动端铺满，宽屏下使用居中的设备容器（默认）
  - `responsive`：保留浏览器全宽布局
- `runtime.viewport.maxWidth`
  - 设备容器最大宽度，默认 `375`
- `runtime.viewport.desktopBreakpoint`
  - 开始使用居中设备容器的浏览器宽度，默认 `600`
- `runtime.routing.mode`
  - `memory`：只维护 Web Runtime 页面栈，不修改地址栏（默认）
  - `history`：使用真实路径，支持深链接与浏览器前进/后退
  - `hash`：使用 `#/pages/...`，适合静态托管
- `runtime.routing.base`
  - Web 项目的部署目录前缀，例如 `/mini`
- `runtime.routing.customRoutes`
  - 页面 `pageId` 到自定义短路径或别名数组（`string | string[]`，首项为主路径）的映射，也支持构建期函数 `(pages) => Record<string, string | string[]>`；完整规则见 [Web 包说明](/packages/web#浏览器路由)
- `runtime.routing.redirects`
  - 旧路径或老 H5 路径到目标路径的重定向映射，不覆盖有效页面与自定义路由，支持 query 透传、防循环保护与 `replaceState` 规范化
- `runtime.seo`
  - 路由切换时同步 `document.title`、description 和 canonical；`enabled: false` 可关闭
- `runtime.seo.defaultTitle`
  - 没有页面标题时使用的默认标题
- `runtime.seo.titleTemplate`
  - 标题模板，`%s` 会替换为当前页面标题
- `runtime.seo.description`
  - 全站 description meta 内容
- `runtime.seo.canonical`
  - 是否维护去掉 query/hash 的 canonical 链接，默认开启
- `runtime.resourceHints.links`
  - 去重注入的 `preconnect` / `dns-prefetch` / `prefetch` / `preload` 链接数组

默认视口同时约束页面滚动、导航栏和 `fixed` 元素；`rpx` 也按设备容器宽度计算，而不是按桌面浏览器窗口计算。

### 模板输入规则

`web.pluginOptions.templateInput` 可覆盖原生模板入口及原生 include/import 依赖的输入规则：

```ts
import { defineConfig } from 'weapp-vite/config'

export default defineConfig({
  weapp: {
    web: {
      pluginOptions: {
        templateInput: { platform: 'weapp', syntax: 'xml' },
      },
    },
  },
})
```

| 字段 | 含义 |
| --- | --- |
| `platform` | 来源平台，支持六个构建平台及历史 `qq`、`ks` 模板入口 |
| `syntax` | `legacy` 或 `xml`；显式值优先于平台、文件后缀的默认规则 |
| `rawTags` | 替换完整原始脚本标签列表，类型为 `readonly string[]` |

未覆盖时，`.wxml` 使用微信 / legacy，其他已知平台模板使用对应平台 / XML，`.html` 使用 XML，未知依赖后缀继承父模板规则。默认原始脚本标签来自实际输入平台，并包含 `script`。

Vue SFC 生成模板（含 `<template src>`）固定使用微信 / XML，不随这个原生模板选项改为 legacy。输入方言只决定源码读取方式，不代表对应平台 runtime 已通过验收。字符串模板的 `createTemplate(source, options?)` 及结构错误处理见 [Web 包说明](/packages/web#模板输入方言)。

### 开发期标签诊断

开发服务使用同一组 `runtime.warnings` 配置，区分未知/未注册标签与官方组件尚未实现 Web 语义。提示包含原始标签、文件、行列；WXML、layout、include/import 依赖和 Vue SFC 内联/外部模板保留真实来源。依赖模板按入口组件的注册作用域检查，合法 HTML/SVG/MathML、已注册组件、模板控制标签和已适配原生组件不告警。

默认按入口注册作用域、源文件、标签和原因去重，同一源码未变的重新编译不会重复输出；源位置变化或修正后再次引入会重新提示。`dedupe: false` 允许每轮编译再次提示。`level: 'error'` 只提高日志级别，不中断编译；`off` 静默。这类模板诊断仅在开发服务输出，生产构建与生产页面保持静默；API 降级等运行时告警仍使用运行时策略。

## 原生组件与 WXSS

当前会保留并注册这些基础组件的 Web 语义：

- `view`
- `text`
- `image`
- `button`
- `input`
- `scroll-view`
- `form`
- `label`
- `textarea`
- `checkbox-group` / `checkbox`
- `radio-group` / `radio`
- `switch`
- `picker`
- `picker-view` / `picker-view-column`
- `slider`
- `icon`
- `progress`
- `rich-text`
- `navigator`
- `swiper` / `swiper-item`

`image.mode`、input 常用属性与事件、scroll-view 滚动轴和事件均由运行时适配。表单组件支持带 `name` 控件的值收集、`submit` / `reset`、label 关联、checkbox/radio 聚合及 switch 状态；脚本同步属性不会触发用户 `change` 事件。`picker` 覆盖 selector、multiSelector、date、time 和 region 高频模式，其中 region 只提供当前层级文本编辑，不内置行政区 code / postcode 数据。`picker-view` / `picker-view-column` 提供受控滚轮与微信形状事件，`slider` 提供范围、步长、颜色、块大小、禁用状态和表单值。`icon` 覆盖九种内建类型，`progress` 支持样式、按每增长 1% 计时的动画与去重的 `activeend`，`rich-text.nodes` 通过 property 保留节点数组并将字符串或数组统一安全归一化，过滤脚本、事件属性、危险 URL 与 CSS 后再构造 DOM。`navigator` 复用 Web 页面栈路由，并覆盖常用 open-type 和 `target="miniProgram"` 回调。`swiper` / `swiper-item` 支持受控 current、item-id、横纵布局、循环、指示点、触摸、autoplay 和微信形状的切换事件，断开 DOM 后会停止 autoplay。WXSS 中的 `page` 会映射为页面组件的 `:host`，上述原生组件类型选择器会映射到对应运行时标签，class、attribute、pseudo 与组合选择器保持不变。

Web 页面栈会保留 `navigateTo` 隐藏页面的 DOM、实例、数据和滚动位置。`navigateBack` 恢复同一页面实例并重新触发 `onShow`，不会重复触发 `onLoad`；`redirectTo` 只卸载当前页，`reLaunch` 卸载整个旧页面栈。`getCurrentPages()` 返回所有存活页面，路由 Promise 与 `success` / `fail` / `complete` 回调使用小程序形状的 `errMsg`。

首次页面挂载前会触发 `App.onLaunch` / `App.onShow`，浏览器进入后台或回到前台时通过 `visibilitychange` 去重触发 `App.onHide` / `App.onShow`。`getLaunchOptionsSync()` 始终返回初始入口，`getEnterOptionsSync()` 会在重新进入前台时更新为当前页面。页面容器 `#app` 的滚动位置持续归属于当前栈项；history/hash 路由会关闭浏览器原生滚动恢复，避免窗口和设备容器重复恢复。

`scroll-view` 的 `scroll-with-animation` 会将滚动属性、公开属性和 `scroll-into-view` 统一交给浏览器平滑定位；基础 refresher 覆盖受控触发、阈值、默认样式/背景、自定义 slot 及 pulling/refresh/abort/restore 事件。鼠标主键拖动可转换为 touch，真实触摸保留原生事件，滚轮不会触发触摸或刷新。事件顺序、刷新结束的数据提交方式与能力限制见 [Web 包说明](/packages/web#scroll-view-刷新与滚动动画)。

尚未完整支持的已知小程序组件保持降级渲染，开发服务通过上述模板诊断提示。音频与平台 API 的降级能力见 [Web 兼容矩阵](/guide/web-compat-matrix)。Web 运行时仍不等价于微信 DevTools 或真机，视觉发布门禁应以 DevTools 基线为真值。

### `vite`

- **类型**：`InlineConfig`

允许你给 Web 运行时单独合并一份 Vite 配置。

常见场景：

- 单独配 Web 的 `server.port`
- 单独配 `resolve.alias`
- 单独加浏览器调试插件

> [!TIP]
> `weapp.web.vite` 里的字段完全遵循 Vite 原生语义。完整说明请看 [Vite 中文官方配置文档](https://cn.vite.dev/config/)。

## 开发态 SFC 快照

Web 重新扫描项目期间，已扫描 Vue SFC 的模板、样式与脚本继续使用上一次成功扫描的完整快照。扫描成功后才切换到新版本；扫描失败会保留旧快照并报告错误，修复后可继续更新。

同一文件的正斜杠与反斜杠路径共用缓存，不会因 Windows 路径写法不同而绕过旧快照、混入尚未发布的磁盘内容。

## 什么时候适合开启

- 你想更快观察模板和交互，而不是每次都回到开发者工具
- 你在做 AI 联调，希望把“截图前的预检”搬到浏览器环境
- 你在查兼容问题，想先缩小到“编译问题”还是“平台问题”

## 和截图 / AI 联调的关系

如果你的目标是增强 AI 对项目的可操作性，`weapp.web` 很适合当第一层调试面：

- 先在 Web 侧打开页面
- 再配合浏览器截图或截图对比能力做快速回归
- 最后再回 DevTools / 真机验证平台差异

这能显著减少“每次截图都必须依赖小程序 IDE”的成本。

## 与 Vite 顶层配置的边界

这组配置只描述“Web 运行时这条附加链路”。

如果你要配置这些原生字段：

- `server`
- `resolve`
- `plugins`
- `css`
- `build`

请直接参考：

- [Vite 中文官方配置文档](https://cn.vite.dev/config/)

---

如果你接下来要处理截图联调、MCP、日志桥接，请回看 [共享配置](./shared.md)。如果你要处理多入口发布，则继续看 [库模式配置](./lib.md)。
