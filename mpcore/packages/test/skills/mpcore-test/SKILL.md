---
name: mpcore-test
description: 使用 @mpcore/test、weapp-vite/test 或 @mpcore/vitest 测试微信小程序真实编译产物。适用于页面与组件渲染、locator 与逻辑 WXML 查询、tap/input/change/blur/trigger 交互、事件收集、properties/setData 更新、宿主 mock、语义快照与测试资源清理问题时。
---

# mpcore Test

## 用途

直接执行小程序编译产物，对页面、组件、数据、生命周期和事件做快速回归。它是逻辑 WXML 宿主，不是浏览器 DOM、CSS 布局引擎或像素比较工具。

## 边界

- `@mpcore/simulator`：编译产物执行、微信宿主与调度内核。
- `@mpcore/test`：render、query、user、mock、diagnostics 与 matcher。
- `weapp-vite/test`：构建并缓存真实产物，同时导出 mpcore 的测试入口。
- `@mpcore/vitest`：可选的 Vitest 适配器，提供构建/watch 与自动收尾。
- `weapp-vite/e2e`：真实 DevTools automator，不属于本技能的无头测试路径。

## 何时使用

- 验证页面数据、组件 properties/observer、事件或生命周期。
- 从真实 `dist` 产物定位逻辑树与交互问题。
- 修复陈旧 screen、事件未收集、setData 后未刷新或快照不稳定。
- 决定使用 `weapp-vite/test`、直接 `@mpcore/test` 还是 Vitest 适配器。

不用于 CSS 布局、像素可见性、原生 API 全覆盖或真实 IDE 验收。

## 选择入口

| 场景 | 入口 |
| --- | --- |
| weapp-vite 消费项目 | `weapp-vite/test`，Vitest API 从 `vitest` 导入 |
| 已有真实产物、无构建适配需求 | `@mpcore/test` |
| 需要 watch 构建、语义 serializer、自动关闭 | `@mpcore/vitest` |

直接 `@mpcore/test` 示例：

```ts
import { artifactFromProject, createTestProject } from '@mpcore/test'

const project = createTestProject({
  artifact: artifactFromProject(process.cwd()),
})
```

`artifactFromProject(projectPath)` 只描述真实小程序项目目录；render 仍执行编译后的 JS/JSON/WXML 等产物。不要给它未经构建的源码目录并假定会自动编译。

## weapp-vite 项目

```ts
import path from 'node:path'
import { expect, it } from 'vitest'
import { buildTestArtifact, createTestProject } from 'weapp-vite/test'

it('renders the built page', async () => {
  const artifact = await buildTestArtifact({ cwd: path.resolve(import.meta.dirname, '..') })
  const project = createTestProject({ artifact })
  try {
    const page = await project.renderPage('/pages/index/index')
    expect(await page.getByText('Hello weapp-vite').text()).toBe('Hello weapp-vite')
  }
  finally {
    await project.close()
  }
}, 30_000)
```

一次执行只构建一次；`test.concurrent` 时每个测试创建并关闭自己的 project。不要共享同一个 project 跨越并发用例。

## 组件与事件

```ts
const result = await project.renderComponent('components/counter/index', {
  properties: { value: 1 },
  slots: { default: '<text>计数器</text>' },
  events: ['change'],
})

await result.getByRole('button', { name: '增加' }).click()
expect(result.emitted('change')).toEqual([{ value: 2 }])
```

- `events` 从挂载开始收集；也可用 `on` 回调或挂载后 `result.on('change')`。
- `off()` 停止订阅，`emitted()` 保留已经记录的 detail。
- `setProps()` 更新同一个组件实例并经过属性 observer；`setData()` 更新组件自身数据。
- `unmount()` 只卸载当前组件，保留会话；`close()` 关闭整个渲染；`project.close()` 关闭项目内全部渲染。

需要测试 detached 生命周期时先 `unmount()`，最后仍关闭 project。

## 查询、交互与刷新

优先使用 locator，它提供严格命中、自动等待和刷新，手感接近 vitest-browser-vue / Testing Library / Vue Test Utils：

```ts
await result.getByRole('button', { name: '增加' }).click()
await result.getByTestId('name-input').fill('Ada')
await result.getByTestId('popup').waitFor({ state: 'detached' })
expect(await result.getByTestId('item').elements()).toHaveLength(6)
expect(await result.getByTestId('count').text()).toContain('1')
```

- 查询族：`getByText`、`getByRole`、`getByTestId`、`getByAttribute`、`getBySelector`、`getByLabelText`、`getByPlaceholderText`、`getByAltText`、`getByTitle`、`getByDisplayValue`；`getByLabel` / `getByPlaceholder` 是对应别名。除 selector 外遍历完整逻辑树；`getByTestId` 接受字符串或正则。`getByLabelText` 的 `label[for]` 与嵌套 label 只关联可标注控件（input、textarea、button、switch、checkbox、radio、slider、picker；`input[type=hidden]` 不可标注），嵌套 label 只关联第一个可标注后代、带 `for` 的 label 不隐式标注嵌套控件；同一控件可同时被两者关联、查询按任一文本命中；`aria-label` / `aria-labelledby` 对任意节点生效（含 label 自身）。
- 双端共享写法：使用 `ui.getByRole(...).click()`、`ui.getByPlaceholder(...).fill(...)`、`(await ui.getByTestId(...).element()).textContent`；小程序侧 `ui` 是 render 结果，Web 侧是 vitest-browser-vue 的 `page`。不要共享可见性、布局、CSS、DOM 冒泡断言。`exact` 默认值：本包、Testing Library 与 Vitest browser 5 默认精确匹配（Vitest 可用 `browser.locators.exact` 调整），Playwright 默认子串匹配，跨端时显式传 `{ exact: false }`；`getByLabel` / `getByPlaceholder` 等别名沿用本包默认。
- 文本查询支持 `{ exact: false, normalizer }`，locator 默认合并连续空白并去除首尾；role 支持 `checked/selected/disabled/expanded/pressed/level/hidden/includeHidden` 状态筛选，`hidden` 与 `includeHidden` 同义（`true` 包含、`false` 排除，`includeHidden` 优先），locator 默认排除节点自身或祖先带显式 `hidden` / `aria-hidden` 的节点；locator 的 name 还会解析 label 关联与 `aria-labelledby`（label 关联只对可标注控件生效，`aria-*` 对任意节点生效）；label 关联按扁平逻辑树解析，不区分页面与组件边界，重复 `id` 取与目标共享最近祖先的 label（逻辑树语义，真实宿主的 `label[for]` 受组件作用域限制）；`screen.*` 保持原有首尾 trim、属性原始值、默认包含隐藏节点，role name 按 `aria-label` → `placeholder` → `alt` → 文本顺序解析，需要时显式传 `normalizer` / `includeHidden`。`getByDisplayValue` 读取逻辑树 `value` 或 textarea 去首尾空白后的文本，不是浏览器实时 value；role 布尔状态按属性值判断：缺失或 `false`/`0`/`off`/`no` 视为 false，不构建完整 accessibility tree。
- 支持链式查询、`nth()` / `first()` / `last()` 和 `element()` / `elements()` / `count()` / `findElement()` / `text()` / `attr()` / `textContent()` / `getAttribute()`；`element()` / `elements()` 先刷新逻辑快照再读取：`element()` 不轮询等待且要求唯一命中，`elements()` 无命中返回空数组，`findElement({ timeout, strict })` 轮询等待并返回单个节点（`strict` 默认 `true`，传 `false` 取第一个命中）；`text()` / `attr()` / `textContent()` / `getAttribute()` 与动作一样自动等待节点出现（默认 5 秒）且要求唯一命中，多重命中直接报错，属性缺失时 `attr()` / `getAttribute()` 返回 `undefined`；`MiniProgramNode` 另有 `classes()`、`text()`、`exists()`，DOM 风格 `textContent` / `isConnected` 是等价的只读属性。
- `click()` / `tap()`、`setValue()` / `input()` / `fill()`、`change()`、`blur()`、`trigger()` 会等待更新稳定并刷新逻辑树；多重命中直接报错并列出候选。同名动作与读取别名同参同行为。`trigger()` 是原始派发入口，不重定向到后代绑定：先按原生语义派发（`tap` 仍由原生派发执行目标自身与祖先的捕获/冒泡绑定，`input` / `change` 走原生表单控件），原生未处理的事件回落到匹配节点自身的绑定（捕获与冒泡都算，可执行的冒泡优先，空绑定不算命中），仍无可执行绑定时才报错，原生已处理时保持宿主行为、不报错。
- 解析型动作（`click()` / `tap()`、输入、change、blur）只在组件宿主锚点（组件根节点）上向后代解析绑定：宿主只有 `bindclick`、真实 `bindtap` 在后代时会命中实际绑定点（多个后代绑定时取逻辑树顺序第一个）；绑定命中不分阶段，`capture-bind*` / `capture-catch*` 与 `bind*` / `catch*` 同样算（只认可执行的 method）；普通节点不会重定向到后代绑定，locator 动作报错，`user.*` 回落到节点自身。`click()` / `tap()` 还会沿祖先检查 tap 绑定（捕获与冒泡都算）：节点、宿主锚点子树和祖先都没有可执行 tap 绑定时才报错，祖先有 `bindtap` / `capture-bindtap` 时直接在匹配节点上派发；`input` / `change` / `blur` 不向祖先传播，仍按节点与宿主锚点子树判断。
- `getBySelector` 复用 `page.$` 作用域，只能匹配页面层节点，链式调用也不会进入组件内部；组件内部节点直接用 `getByTestId` / `getByRole` / `getByText` 等完整树查询入口，不要再用 selector 收窄。
- 链式查询只限制候选节点范围（父节点子树内的后代，不含父节点自身）；label 关联与隐藏祖先仍按完整逻辑树解析。
- 旧的同步查询与 `user.tap/input/change/blur` 继续可用，并与 locator 同名动作共用同一解析层；没有声明绑定时 `user.*` 回落到节点自身，保留 navigator、`form-type` 与原生表单值编辑等宿主行为，而 locator 动作在节点、宿主锚点子树与祖先 tap 绑定都缺失时直接报错；`user.trigger()` 与 locator `trigger()` 一样直接派发到传入节点。
- `screen.within(node)` 按 runtime `nodeId` 限定范围；不是按 test id 重新定位。
- 直接调用 Page 或组件的 `setData()` 后，按对应 API 的刷新/稳定约定等待，再查询新状态；不要沿用交互前的旧节点假设。
- `screen` 侧的文本类 `findBy*` / `findAllBy*`（text、label、placeholder、alt、title、display value）使用 `(matcher, options?, { timeout }?)`，同时兼容数字第二参 timeout；`findByRole` / `findAllByRole` 为 `(role, options?, timeout?)`，`findByTestId` / `findAllByTestId` / `findByAttribute` / `findAllByAttribute` 的等待超时位于最后一个参数，这些 `findBy*` / `findAllBy*` 默认等待 1 秒；locator 没有 `findBy*` 变体，使用 `findElement()` / `waitFor()`。`waitFor({ state })` 是 Playwright 形状，Vitest browser 侧用 `await locator.findElement({ timeout })`。
- `screen.refresh()` 可显式重载逻辑快照。
- 完整能力表、默认值与边界以 `@mpcore/test` 包 README 的 Locator 一节为准。

不提供布局、可见性、点击区域、CSS/computed style、DOM 冒泡、固定 `waitForTimeout` 或多页面同时渲染。需要这些语义时不要用 stub 几何伪造通过。

`configureSession()` 在首次导航和 `onLoad` 之前执行，可写入 storage、登录态或调用宿主 API；`onSessionCreated()` 更早拿到会话句柄，可提前订阅日志。项目声明的 `host` mock 在两者之前安装，钩子内可直接调用被 mock 的宿主 API。页面渲染收集组件 `triggerEvent()`，组件渲染仍按 `events` / `on` / `result.on()` 显式订阅。`result.props()` / `result.props('value')` 返回与内部状态隔离的深快照（只含测试传入的值，不含组件在 `Component()` 中声明的默认值，默认值通过渲染结果断言），与 `setProps()` 对称；旧 `setProperties()` 同参兼容但已弃用。`emitted()` 省略参数时返回全部已记录事件。

## 稳定快照

优先断言公开语义：

```ts
expect(result.screen).toMatchSnapshot()
expect(result.screen.getByTestId('counter')).toMatchSnapshot()
```

- `@mpcore/vitest` 自动注册语义 serializer。
- 其他 runner 可注册 `@mpcore/test` 的 `mpcoreSnapshotSerializer`，或用 `toMiniProgramSnapshot(...)` 转为普通对象。
- 稳定快照过滤 runtime ID、样式 scope，并归一 handler 名。
- `page.snapshot()` 是完整诊断数据，不作为稳定断言表面。

## 宿主与失败处理

- 默认启用严格宿主 mock；不要把未知 API 一律替换为宽松 stub。
- 未捕获异常与 `console.error` 默认使测试失败。
- `failOnConsoleError: false` 只改变日志策略，不吞异常。
- 为覆盖平台能力补充 mock 时，保留输入、调用和错误语义，不伪造业务返回值。
- `project.close()` 会尝试关闭全部渲染并保留首个清理错误；`finally` 中不要覆盖原始测试错误。

## 验证流程

1. 先确认 `dist` 是当前源码构建，再选入口。
2. 建立最小 project，在 `finally` 关闭。
3. 从页面或组件真实数据、事件与逻辑节点断言，不绑定编译 helper 名。
4. 交互后重新查询；直接 setData 后显式稳定。
5. 将 mock 诊断、Vitest 结果和业务源码覆盖率分开记录。
6. 涉及真实微信差异时继续运行 DevTools；无头通过不能宣称 runtime 已验收。

## 输出

报告构建入口、产物、render 路径、查询/交互/事件断言、快照策略、mock 与清理结果，以及仍需真实 DevTools 验证的差异。
