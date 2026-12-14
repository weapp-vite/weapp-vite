---
title: 小程序页面与组件测试
description: 使用 mpcore、Vitest 与 weapp-vite 真实编译产物测试微信小程序页面和组件。
keywords:
  - mpcore
  - 小程序测试
  - 微信小程序
  - Vitest
  - weapp-vite
  - 组件测试
---

# 小程序页面与组件测试

mpcore 测试环境直接执行微信小程序编译产物，模拟微信宿主与逻辑 WXML 树。它不是 jsdom，不暴露浏览器 `document/window`，因此断言关注页面数据、生命周期、组件 properties/observer、事件和逻辑节点。

## 随包 Skill

`mpcore-test` 覆盖真实产物的页面/组件渲染、查询、交互、事件、更新、快照与资源清理，可手动安装：

```bash
npx --yes skills add sonofmagic/skills --skill mpcore-test
```

也可通过 pnpm 随 `@mpcore/test` 直接依赖安装，详见 [AI Skills 使用指南](/guide/skills)。

## 包职责

| 包                   | 职责                                                       |
| -------------------- | ---------------------------------------------------------- |
| `@mpcore/simulator`  | 编译产物执行、微信宿主、生命周期与资源调度内核             |
| `@mpcore/test`       | 页面/组件 render、查询、交互、mock、diagnostics 与 matcher |
| `weapp-vite/test`    | 构建并缓存真实产物，导出 mpcore simulator、render、query、交互和 matcher |
| `weapp-vite/e2e`     | 导出微信开发者工具 automator API                             |

## 示例

```ts
import { expect, test } from 'vitest'
import { buildTestArtifact, createTestProject } from 'weapp-vite/test'

test('renders and interacts with a component', async () => {
  const artifact = await buildTestArtifact({ cwd: import.meta.dirname })
  const project = createTestProject({ artifact })
  try {
    const result = await project.renderComponent('components/counter/index', {
      properties: { value: 1 },
      slots: { default: '<text>计数器</text>' },
      events: ['change'],
    })

    await result.user.tap(result.screen.getByRole('button', { name: '增加' }))
    expect(result.screen.getByText('2').text()).toBe('2')
    expect(result.emitted('change')).toEqual([{ value: 2 }])
  }
  finally {
    await project.close()
  }
})
```

查询支持 `ByText`、`ByRole`、`ByTestId`、`ByAttribute`、`ByLabelText`、`ByPlaceholderText`、`ByAltText`、`ByTitle`、`ByDisplayValue` 与同步/异步变体，另有 `within()` 作用域限定；locator 另提供复用 `page.$` 作用域的 `getBySelector` 以及 `getByLabel` / `getByPlaceholder` 别名（分别对应 `getByLabelText` / `getByPlaceholderText`），交互支持 `tap/click`、`input/setValue/fill`、`change/blur/trigger`。不提供依赖 CSS layout 的可见性断言。

### Locator

页面和组件渲染结果直接提供 locator，查询可链式组合，动作会自动等待、严格命中单个节点并刷新逻辑树：

```ts
const result = await project.renderPage('/pages/index/index')

await result.getByRole('button', { name: '增加' }).click()
await result.getByTestId('name-input').fill('Ada')
await result.getByTestId('popup').waitFor({ state: 'detached' })
expect(await result.getByTestId('item').elements()).toHaveLength(6)
expect(await result.getByTestId('count').text()).toContain('1')
```

`screen` 侧的文本类 `findBy*` / `findAllBy*`（text、label、placeholder、alt、title、display value）使用 `(matcher, options?, { timeout }?)`，同时兼容第二参数直接传数字 timeout 的写法；`findByRole` / `findAllByRole` 为 `(role, options?, timeout?)`，`findByTestId` / `findAllByTestId` / `findByAttribute` / `findAllByAttribute` 的等待超时位于最后一个参数，这些 `findBy*` / `findAllBy*` 默认等待 1 秒；locator 没有 `findBy*` 变体，读取与等待统一使用 `findElement()` / `waitFor()`。旧的 `result.user.tap(result.screen.getByRole(...))` 写法继续可用，并共用同一交互解析层：解析型动作只在组件宿主锚点（组件根节点）上向后代查找绑定，绑定命中不分阶段（`bind*` / `catch*` 与 `capture-bind*` / `capture-catch*` 同样算，只认可执行的 method），宿主只有 `bindclick`、真实 `bindtap` 在后代时会命中实际绑定点；普通节点不会重定向到后代绑定，`user.*` 没有声明绑定时回落到节点自身，保留 navigator、`form-type` 按钮和原生表单值编辑等宿主行为；locator 的 `click()` / `tap()` 会继续检查祖先的 tap 绑定（捕获与冒泡都算），命中时直接在匹配节点上派发、由原生捕获/冒泡路径执行，节点、宿主锚点子树和祖先都没有可执行绑定时才报错；`input` / `change` / `blur` 不向祖先传播，缺失时仍直接报错。`trigger()` 仍是原始派发，不重定向到后代绑定：原生未处理的事件回落到匹配节点自身的绑定（捕获与冒泡都算、可执行的冒泡优先、空绑定不算命中），`tap` 等原生事件仍按宿主原生路径传播。locator 多重命中会列出查询、数量和候选，需先用 `nth()` / `first()` / `last()` 收窄。

查询、动作、等待、读取与边界的完整能力表见 [README 的 Locator 一节](https://github.com/weapp-vite/weapp-vite/blob/main/mpcore/packages/test/README.md#locator)；这里只保留与 weapp-vite 集成相关的约定：

- locator 文本默认合并连续空白，role 查询默认排除显式隐藏节点；`hidden` 与 `includeHidden` 同义（`includeHidden` 优先），`exact` 默认精确匹配。
- 链式查询只收窄候选节点（父节点子树内的后代，不含父节点自身）；label 关联与隐藏祖先按完整逻辑树解析，label 关联不区分页面与组件边界，重复 `id` 取与目标共享最近祖先的 label。`getByLabelText` 的 `label[for]` / 嵌套 label 只关联可标注控件，嵌套 label 只关联第一个可标注后代、带 `for` 的 label 不隐式标注嵌套控件；同一控件可同时被两者关联、查询按任一文本命中；`aria-label` / `aria-labelledby` 对任意节点生效（含 label 自身）。这是逻辑树语义，真实宿主的 `label[for]` 受组件作用域限制。
- `element()` 与 `elements()` 先刷新逻辑快照再读取：`element()` 不轮询等待且要求唯一命中，`elements()` 无命中返回空数组；`findElement({ timeout, strict })` 负责轮询等待，`strict: false` 取第一个命中。读取入口 `text()` / `attr()` / `textContent()` / `getAttribute()` 与动作一样自动等待节点出现（默认 5 秒）且要求唯一命中。
- `result.screen.*` 是同步兼容入口，保持原有首尾 trim、属性原始值、默认包含隐藏节点与原有 role name 解析顺序。

`configureSession()` 在首次导航和页面 `onLoad` 之前执行，可写入 storage、登录态或调用宿主 API；`onSessionCreated()` 更早拿到会话句柄。项目声明的 `host` mock 会在两个钩子执行前安装。组件渲染的 `result.props()` / `result.props('value')` 返回与内部状态隔离的深快照（只含测试传入的值，不含组件在 `Component()` 中声明的默认值，默认值通过渲染结果断言），与 `setProps()` 对称。

默认在 `.weapp-vite/test-artifacts/` 下按进程、配置和构建批次创建独立产物。缓存检查源码、配置、编译依赖和产物内容；新构建不会覆盖仍被测试使用的批次。显式 `outDir` 由调用方保证不被并发构建或运行中的测试共享。全部测试关闭后可清理生成目录。冷构建和 watch 重建都通过 Vite/Rolldown 写产物，保留真实分包、chunk 和编译结果。

### 双端复用

渲染层建议统一使用异步 locator。与 Vitest browser 的共享子集最大；Playwright 共用查询与动作，但计数、等待和读取入口不同，只替换渲染入口：

```ts
const ui = await project.renderPage('/pages/index/index')
// Web / Vitest browser：const ui = page

await ui.getByRole('button', { name: '保存' }).click()
await ui.getByPlaceholder('邮箱').fill('a@b.com')
expect((await ui.getByTestId('status').element()).textContent).toContain('已保存')
```

查询与动作写法共享，计数、读取、等待和存在性断言的入口不同：Vitest browser 的 `element()` 同步读取且要求唯一命中（无命中或多重命中都报错），`elements()` / `length` 同步返回计数；Playwright 没有 `element()` 而用 `await locator.textContent()` 与 `await locator.count()`。完整对照表见 [README 的双端复用一节](https://github.com/weapp-vite/weapp-vite/blob/main/mpcore/packages/test/README.md#双端复用)。

组件逻辑仍使用 [`@wevu/test-utils`](/packages/wevu-test-utils) 的 `bindings`，对应 Vue Test Utils 的 `wrapper.vm`。共享子集内的 role 限定为 `button`、`textbox`、`checkbox`、`radio`、`img` 及显式 `role`，不构建完整 accessibility tree。`exact` 默认不同：本包、Testing Library 与 Vitest browser 5 默认精确匹配（Vitest 可用 `browser.locators.exact` 调整），Playwright 默认大小写不敏感的子串匹配；`getByLabel` / `getByPlaceholder` 等别名沿用本包默认。可见性、布局、CSS、点击区域和 DOM 冒泡不在逻辑树能力范围内，不进入共享子集。小程序 matcher 读取当前稳定树，不自动重试；异步更新先用 `findBy*`、`findElement()` 或 `waitFor()`。

## 组件更新、替身与事件

组件在内存宿主页中挂载。`setProps()` 经过宿主的属性绑定更新同一个组件实例，保留组件内部状态并执行属性 observer；`setData()` 更新组件自身数据。两者完成后会刷新查询树。旧 `setProperties()` 与 `setProps()` 同参同行为，仅保留兼容并已弃用。

```ts
await result.setProps({ value: 3 })
await result.setData({ expanded: true })

const received: unknown[] = []
const unsubscribe = result.on('change', detail => received.push(detail))
await result.user.tap(result.screen.getByRole('button', { name: '增加' }))
unsubscribe()
```

事件必须显式登记：`events: ['change']` 从挂载开始收集；`on: { change(detail, event) {} }` 同时收集并回调；挂载后 `result.on('change')` 可只启用收集。`off()` 取消订阅，`emitted('change')` 保留已记录的 detail，省略参数时 `emitted()` 返回全部已记录事件。动态订阅不会重新挂载组件。`renderPage()` 会收集页面内组件 `triggerEvent()`，可直接断言；`renderComponent()` 仍按显式订阅收集，避免未声明事件被静默记录。

复杂子组件可在当前渲染内按标签名递归替换，既支持编译后的替代组件路径，也支持纯声明式替身：

```ts
const result = await project.renderComponent('components/profile/index', {
  usingComponents: {
    'remote-avatar': {
      properties: { label: '' },
      data: { ready: true },
      template: '<text>{{label}}</text><slot />',
    },
    'remote-panel': '/components/local-panel/index',
  },
})
```

`properties` 指定替身属性的默认值；省略 `template` 时使用 `<slot />`。替换通过当前渲染的内存 artifact overlay 完成，磁盘编译产物及其他渲染会话不受影响。

`unmount()` 触发组件卸载并保留测试会话，适合断言 detached 生命周期和清理结果；`close()` 关闭整个渲染会话。`project.close()` 统一释放该项目仍打开的渲染。

## 查询与稳定快照

保留的 `screen.within(node)` 与根 screen 共享最新快照，交互和显式更新后可继续查询。作用域按原 runtime `nodeId` 确定范围；该 ID 缺失时查询报错，不会按相同 test id 重定位。runtime 可能在条件节点恢复等情况下复用同一路径的 `nodeId`，此时保留的节点和作用域会解析到当前快照中该 ID 对应的节点。

`@mpcore/vitest` 自动注册语义树 serializer，可直接审阅页面或局部节点的 snapshot：

```ts
expect(result.screen).toMatchSnapshot()
expect(result.screen.getByTestId('counter')).toMatchSnapshot()
```

使用其他 runner 时，可注册 `@mpcore/test` 导出的 `mpcoreSnapshotSerializer`，或显式调用 `toMiniProgramSnapshot(screenOrNodeOrPageSnapshot)` 得到普通对象。稳定快照保留标签、排序后的公开属性、文本、事件绑定类型及子树；过滤内部 runtime ID 和样式作用域标记，并将 handler 名归一为 `[handler]`，避免编译 helper 改名导致快照漂移。`page.snapshot()` 继续返回完整诊断数据。

## Vitest 与 Vite+ 测试

测试文件直接使用 Vitest 原生 API，并从 `weapp-vite/test` 导入构建产物与 headless simulator：

```ts
import { beforeAll, expect, test } from 'vitest'
import { buildTestArtifact, createTestProject } from 'weapp-vite/test'

let artifact: Awaited<ReturnType<typeof buildTestArtifact>>
beforeAll(async () => {
  artifact = await buildTestArtifact({ cwd: import.meta.dirname })
})
```

每个测试应创建并关闭自己的 project。这样可以直接使用 Vitest 的 `test.concurrent`、`test.each` 和其他原生 API：

```ts
test('首页', async () => {
  const project = createTestProject({ artifact })
  try {
    const page = await project.renderPage('/pages/index/index')
    expect(page.screen.getByText('欢迎').text()).toContain('欢迎')
  }
  finally {
    await project.close()
  }
})
```

一次性执行只构建一次。watch 监听源码、配置依赖和编译模块图，完整产物发布后只重新运行所属测试项目；退出会等待构建和回调完成，并释放自己的监听资源。Vite+ 项目沿用同一配置与 `vp test` 所提供的 Vitest 实例，不由适配器另起 runner。

Vitest 源码覆盖率、生成的小程序 JS 覆盖率和模拟器自身覆盖率应分别记录；不能将模拟器被执行的代码量当成业务源码覆盖率。真实微信宿主的行为仍需开发者工具验收。

## worker 测试

`@mpcore/simulator` 的 Node 与浏览器执行器可运行编译后的 worker，支持 CommonJS 依赖、双向消息复制与终止。测试项目沿用 `app.json.workers`；页面卸载时应终止自己创建的 worker。首条消息、消息往返及重新进入页面后的状态有真实微信 IDE 对照。此能力验证消息与生命周期语义，不用于评估并行线程性能或系统进程回收。
