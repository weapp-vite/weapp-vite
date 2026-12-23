# @weapp-vite/miniprogram-automator

## 1. 简介

`@weapp-vite/miniprogram-automator` 是面向 `weapp-vite` 生态维护的 `miniprogram-automator` 兼容实现，目标是在保留官方心智模型的前提下，提供更现代的 ESM 导出、类型支持与 headless 调试能力。

它同时服务于：

- `weapp-ide-cli` 的自动化能力
- 仓库内小程序开发者工具相关 e2e 测试
- 需要直接连接小程序开发者工具自动化协议的 Node 工具

## 2. 特性

- 对齐官方常见对象模型：`MiniProgram`、`Page`、`Element`、`Native`
- 提供 `Launcher` 用于启动、连接和复用 DevTools 会话
- 支持按平台选择自动化后端，默认微信，百度智能小程序提供轻量 TypeScript runtime
- 支持截图、输入、滚动、点击、页面跳转等自动化操作
- 对齐官方 0.13.0 的公开 `send()`、`CDP()` 和可等待断开接口
- 默认输出现代 ESM 与完整类型声明
- 内置二维码打印与解码辅助能力，便于配合登录、连接流程调试
- 支持 headless 自动化启动入口

## 3. 安装

```bash
pnpm add -D @weapp-vite/miniprogram-automator
```

> **注意**：运行前仍需要本机安装对应平台的开发者工具，并开启自动化所需服务能力。

## 4. 快速开始

### 4.1 连接现有会话

```ts
import { Launcher } from '@weapp-vite/miniprogram-automator'

const launcher = new Launcher()
const miniProgram = await launcher.connect({
  wsEndpoint: 'ws://127.0.0.1:9420',
})

const page = await miniProgram.currentPage()
console.log(await page.data())
```

### 4.2 启动并打开项目

```ts
import { Launcher } from '@weapp-vite/miniprogram-automator'

const launcher = new Launcher()
const miniProgram = await launcher.launch({
  platform: 'wechat',
  projectPath: './dist/build/mp-weixin',
})

await miniProgram.reLaunch('/pages/index/index')
```

### 4.3 启动百度智能小程序

```ts
import { Launcher } from '@weapp-vite/miniprogram-automator'

const launcher = new Launcher()
const smartProgram = await launcher.launch({
  platform: 'swan',
  cliPath: '/Applications/百度开发者工具.app/Contents/MacOS/cli',
  projectPath: './dist/build/mp-baidu',
})

await smartProgram.reLaunch('/pages/index/index')
```

`platform: 'baidu'` 也会按百度智能小程序处理。

如果需要使用百度智能小程序自动化的 runtime 能力，可以直接访问内置入口：

```ts
import { SmartappAutomator } from '@weapp-vite/miniprogram-automator'

const devices = await SmartappAutomator.devices?.('simulator')
const device = await SmartappAutomator.launch({
  deviceType: 'simulator',
  wsEndpoint: 'ws://127.0.0.1:9420',
})

await device.close()
```

### 4.4 使用页面与元素对象

```ts
import { Launcher } from '@weapp-vite/miniprogram-automator'

const launcher = new Launcher()
const miniProgram = await launcher.launch({
  platform: 'wechat',
  projectPath: './dist/build/mp-weixin',
})

const page = await miniProgram.currentPage()
const button = await page.$('.submit')

await button?.tap()
await page.waitFor(500)
```

### 4.5 App-Service 降级（route fallback）能力边界

部分 DevTools 版本（如 `2.01.2510290`）的 page-frame 定向协议失效，表现为 `Page.*` RPC 全部超时。此时本库自动切换到 App-Service 降级通道（`App.callFunction` + `wx.createSelectorQuery`），无需任何配置。

降级模式下各能力可用性：

| 能力                                                      | 状态        | 说明                                                                                           |
| --------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `page.$` / `page.$$`                                      | ✅          | 经 route 查询返回降级元素                                                                      |
| `page.data()` / `page.setData()` / `page.callMethod()`    | ✅          | 经 App-Service 读写页面数据、调用页面方法                                                      |
| `element.offset()` / `element.size()` / `element.style()` | ✅          | 实时经 `createSelectorQuery` 读取 rect 与 computedStyle（每次读取都重新查询，不缓存）          |
| `element.attribute('id')` / `element.attribute('data-*')` | ✅          | 经快照读取 id 与 dataset                                                                       |
| `element.$()` / `element.$$()`                            | ❌ 明确报错 | 元素级查询依赖 page-frame 协议；请改用 `page.$()` / `page.$$()`                                |
| `element.text()`                                          | ❌ 明确报错 | `SelectorQuery` 无法读取 `innerText`；请改用 `page.data()` 或 `page.callMethod()` 断言文案来源 |
| `element.tap()` / `trigger()` 等真实交互                  | ❌ 明确报错 | AppService 无法合成真实触摸事件；请改用 `page.callMethod()` 或 `evaluate` 间接触发页面逻辑     |
| `scroll-view` 容器滚动                                    | ❌          | 需 page-frame 协议支持，降级模式不可用                                                         |

> 降级元素上的不支持操作会**立即抛出带替代建议的错误**，不会再像旧版那样挂起 30s 才超时。

### 4.6 结构化与 view-layer 控制台日志

默认情况下，`miniProgram.on('console', ...)` 和 `enableLog()` 只转发 AppService（逻辑层）日志。WXS 在 view layer 运行，因此默认日志流不会包含 WXS 的 `console` 输出。

`enableLog(timeout, { viewLayer: true })` 可选择转发 view layer（包括 WXS）日志。automator 会在当前 page frame 的空 `view` 节点安装轻量 console wrapper，并在 `navigateTo`、`redirectTo`、`navigateBack`、`reLaunch` 和 `switchTab` 返回新页面后重新安装。宿主缺少 page frame 响应或空 `view` 节点时，安装会安静失败，AppService 日志仍然可用。启用该选项后，事件附带 `source: 'appservice' | 'webview'`，便于区分日志来源。

`enableLog(timeout, { structured: true })` 先通过 `App.CDPEnable` 注册事件通道，再启用 Runtime，保留 CDP 原始日志参数，并读取 Error 的非枚举 `name`、`message`、`stack` 数据属性，避免 SDK 将错误序列化为 `{}`。普通对象仍是原始 RemoteObject；不会执行 getter 或远程函数。默认不传选项时继续使用 SDK 日志格式。

```ts
miniProgram.addListener('console', (entry) => {
  console.log(entry)
})
await miniProgram.enableLog(3_000, { structured: true })
await miniProgram.reLaunch('/pages/index/index')
await miniProgram.flushConsole()
```

同时收集两层日志时可组合选项。已有的 `console` 事件流会接收 WXS 输出，且每条日志带来源标识。

```ts
miniProgram.on('console', (entry) => {
  console.log(entry.source, entry)
})
await miniProgram.enableLog(6_000, { structured: true, viewLayer: true })
```

先用 `addListener` 被动注册，再显式等待 `enableLog`，可以记录初始化期间的日志。`flushConsole()` 等待调用时已收到的错误属性检查完成；每次查询最多等待 1 秒，失败会在原参数上保留 `inspectionError`。断开连接时尚未完成的日志也会携带该诊断发布。只有宿主明确返回 CDP 命令不支持时才回退 SDK 格式；其他初始化错误仍然抛出。重复调用 `enableLog` 会刷新 Runtime 订阅，并保留已选择的格式。

### 4.7 AppService 堆内存探测

`getAppServiceHeapUsage({ timeout })` 通过现有 `App.CDPCommand` 调用 `Runtime.getHeapUsage`，默认超时 2500ms。支持时返回 `{ status: 'available', source: 'appservice-cdp-runtime', usedSize, totalSize }`，两个值均为字节。仅当宿主明确不支持该协议或方法时，返回 `status: 'unsupported'` 及 `protocol-unimplemented` / `method-not-found` 原因。

```ts
const heap = await miniProgram.getAppServiceHeapUsage({ timeout: 2_500 })
if (heap.status === 'available') {
  console.log({ usedBytes: heap.usedSize, allocatedBytes: heap.totalSize })
}
else {
  console.log({ unsupported: heap.reason })
}
```

空结果、缺失字段、字符串、负数、非有限数值或已用量超过分配量都会报错；连接超时与其他协议错误原样传播，不会转换为不支持或零内存。每次调用重新探测，不缓存旧会话的能力结果，也不主动触发 GC。该指标仅覆盖 AppService JS 堆，不是 renderer/native 内存、进程 RSS、峰值或可归因的组件独占内存。实际可用性取决于连接的 DevTools/基础库，仍须在目标宿主确认；headless 不提供真实 IDE 堆证据。

### 4.8 原始协议与 CDP

`send(method, params?, { timeout }?)` 公开原始自动化协议入口，返回宿主原始结果；超时、断开和协议错误继续抛出。错误消息为对象时会序列化展示，错误对象保留原始协议信息。

```ts
const info = await miniProgram.send('Tool.getInfo', {}, { timeout: 3_000 })
console.log(info)

const cdp = miniProgram.CDP()
await cdp.enable({ timeout: 3_000 })
const protocol = await cdp.listProtocol()
console.log(protocol)
await cdp.sendCommand('Runtime', 'enable')
const unsubscribe = cdp.onEvent((domain, event, params) => {
  if (domain === 'Runtime' && event === 'consoleAPICalled') {
    console.log(params)
  }
})
try {
  console.log(await cdp.sendCommand('Runtime', 'evaluate', {
    expression: '40 + 2',
    returnByValue: true,
  }, { timeout: 3_000 }))
}
finally {
  unsubscribe()
}
```

同一连接的 `CDP()` 共享启用状态，并发启用只发起一次初始化，失败后可重试。`sendCommand` 和 `listProtocol` 自动等待启用；可选超时包含初始化所用时间。`onEvent` 返回可重复调用的取消订阅函数，断开连接自动移除本连接注册的监听。结构化日志和堆探测复用同一 CDP 通道；重复 `enableLog` 仍会刷新日志订阅。实际域、命令和结果由目标 DevTools 决定，可先用 `listProtocol()` 查询。

### 4.9 触摸事件字段

`touchstart`、`touchmove`、`touchend` 和 `dispatchEvent` 均接受标准字段 `changedTouches`，会将触点坐标和触点数组交给页面事件处理器。

```ts
const point = { identifier: 1, pageX: 40, pageY: 60, clientX: 40, clientY: 60 }
await button?.touchstart({ touches: [point], changedTouches: [point] })
await button?.touchend({ touches: [], changedTouches: [point] })
await button?.dispatchEvent({ eventName: 'touchstart', touches: [point], changedTouches: [point] })
```

旧拼写 `changeTouches` 保留为 deprecated 别名，发送前统一转换为 `changedTouches`；同时传入时以 `changedTouches` 为准。

### 4.10 异步断开与迁移

`MiniProgram.disconnect()`、`Connection.dispose()` 和 `Transport.close()` 现在返回 `Promise<void>`。调用时立即拒绝未完成 RPC、停止事件订阅并终止本连接，Promise 等待 socket 实际关闭；独立关闭默认最多等待 2 秒。并发调用共享同次清理结果，超时会报告关闭未确认，后续可重新确认迟到的关闭。启动失败清理仍使用启动操作剩余的总预算。

原来在同步清理回调或 `finally` 中直接调用 `disconnect()` 的代码，应迁移到可等待的调用链，返回或等待 Promise。`process.on('exit')` 无法等待异步清理，应在主动退出或信号处理流程中先 `await disconnect()`：

```ts
try {
  console.log(await miniProgram.currentPage())
}
finally {
  await miniProgram.disconnect()
}
```

`disconnect()` 只断开连接；关闭受管项目窗口仍由持有窗口 owner 的会话 `close()` 负责。重连复用已有窗口的 endpoint，不重新启动 IDE。清理失败会抛出，调用方不能据此记录端口租约、窗口或快照已释放。

headless provider 保留同名 `CDP()` 入口，调用会明确报告 `HEADLESS_PROTOCOL_UNSUPPORTED`，不提供 inspector 后端。原始 `send` 仅支持 `Tool.getInfo`、`App.getCurrentPage`、`App.getPageStack`、`App.callFunction`、`App.callWxMethod`；其他协议明确报不支持。headless 的异步断开释放独占运行时，其结果不能证明真实 IDE 窗口已关闭。

### 4.11 Headless 原生控件边界

`Launcher.launch({ platform: 'wechat', runtimeProvider: 'headless', projectPath })` 使用 simulator 的真实渲染树与原生事件模型。未禁用的 `button form-type="submit"` 可以触发表单默认提交，无需额外调用业务 submit 方法；`rich-text` 的结构化节点和 HTML 内容可以通过通用 `text()` 观察，更新和清空均反映在渲染结果中。

一次原生分发在后续监听器同步失败时，仍等待此前已启动的异步处理。单一错误原样抛出；同步和异步处理同时失败时，以 `AggregateError.errors` 保留各错误，并以原同步错误作为 `cause`。

表单保留组件/插槽归属，字段值来自当前渲染绑定；`wx://form-field` 组件的当前 name/value 在 tap 前取快照，保留对象、false、0 和 null。禁用按钮不派发 tap 或 submit，空值布尔绑定不等同于裸属性；保留句柄会重新定位当前节点，已移除节点拒绝点击。未绑定输入的宿主状态、reset、真实 `formId` 上报不在此能力范围内。富文本仅保留原生支持的节点及属性，不支持的整个子树被移除，文本实体仅解码一次，不作为 WXML 执行；`attr('nodes')` 仍返回字符串表示。Headless 通过不等于微信 IDE 或真机通过，不能替代目标宿主验收。

## 5. 主要导出

| 导出                      | 说明                                     |
| ------------------------- | ---------------------------------------- |
| `Launcher`                | 启动 DevTools、连接 WebSocket、创建会话  |
| `MiniProgram`             | 小程序级操作入口，如页面跳转、获取当前页 |
| `Page`                    | 页面级查询与操作入口                     |
| `Element`                 | 通用节点对象，支持点击、输入、事件触发   |
| `Native`                  | 原生能力桥接                             |
| `launchHeadlessAutomator` | headless 启动辅助函数                    |

## 6. 本地开发

```bash
pnpm --filter @weapp-vite/miniprogram-automator build
pnpm --filter @weapp-vite/miniprogram-automator test
pnpm --filter @weapp-vite/miniprogram-automator typecheck
```

## 7. 相关链接

- 仓库：https://github.com/weapp-vite/weapp-vite
- `weapp-ide-cli`：[../weapp-ide-cli/README.md](../weapp-ide-cli/README.md)

## 启动预算与取消

微信 DevTools 的 `launch` / `connect` 使用一次总 `timeout`（默认 30 秒）。路径准备、端口租约、HTTP 适配、WebSocket、版本与 App ready 均消耗剩余预算，自动重试不重置 deadline。可传 `signal` 取消；成功后连接归调用方管理。

失败保留 `cause`，`error.operation` 包含阶段、最后成功阶段、耗时、剩余预算、尝试次数、未退出操作数量及本次资源清理状态。清理 `pending` 表示在预算内未确认退出，不能当作资源已释放。迟到连接只断开自身 WebSocket；启动器只终止持有句柄的 CLI 子进程，不据此认领 IDE 宿主或清理其他项目。无需在 App ready 后再固定等待五秒。

启动失败还会附加捕获的 CLI stdout/stderr 尾部输出，最多保留 32,768 个字符，截断时明确标记，并隐藏凭据。输出诊断保留原始 `cause`、错误分类和总预算信息。
