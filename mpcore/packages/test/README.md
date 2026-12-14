# @mpcore/test

面向微信小程序编译产物的 runner 无关测试 API。它模拟微信宿主和逻辑 WXML 树，不创建浏览器 DOM，也不计算 CSS layout。

```ts
import { artifactFromProject, createTestProject } from '@mpcore/test'

const project = createTestProject({
  artifact: artifactFromProject(process.cwd()),
})

try {
  const result = await project.renderComponent('components/counter/index', {
    properties: { value: 1 },
    slots: { default: '<text>计数器</text>' },
    events: ['change'],
  })

  await result.user.tap(result.screen.getByRole('button', { name: '增加' }))
  expect(result.emitted('change')).toEqual([{ value: 2 }])
  await result.setProps({ value: 3 })
  await result.setData({ expanded: true })
  await result.unmount()
}
finally {
  await project.close()
}
```

`renderPage('/pages/index/index')` 挂载页面。组件通过内存宿主页挂载，属性更新复用同一组件实例并保留内部状态；`setData()` 更新组件自身数据。`unmount()` 触发组件卸载而保留测试会话，`close()` 释放整个渲染会话，`project.close()` 关闭项目内全部渲染。

## Locator

`renderPage()` 与 `renderComponent()` 的结果直接提供 locator，手感接近 Vitest browser / Testing Library / Vue Test Utils：查询可链式组合，动作自动等待并严格命中单个节点。

```ts
const result = await project.renderPage('/pages/index/index')

await result.getByRole('button', { name: '增加' }).click()
await result.getByTestId('name-input').fill('Ada')
await result.getByTestId('popup').waitFor({ state: 'detached' })
expect(await result.getByTestId('count').text()).toContain('1')
expect(await result.getByTestId('item').count()).toBe(6)
```

```ts
// 以前的写法继续可用
await result.user.tap(result.screen.getByRole('button', { name: '增加' }))

// locator 自带严格命中、自动等待、稳定与刷新
await result.getByRole('button', { name: '增加' }).click()
```

| 能力 | 支持 | 说明 |
| --- | --- | --- |
| `getByText` / `getByRole` / `getByTestId` / `getByAttribute` / `getBySelector` | 是 | 前四种遍历完整逻辑树；`getBySelector` 复用 `page.$` 作用域 |
| `getByLabelText` / `getByPlaceholderText` / `getByAltText` / `getByTitle` / `getByDisplayValue` | 是 | 与 Testing Library 同名；`getByLabelText` 在扁平逻辑树内解析 `label[for]`、嵌套 label、`aria-label` 与 `aria-labelledby`，其中 `label[for]` / 嵌套 label 只关联可标注控件（仅逻辑树语义：页面 label 可按 `id` 关联组件内节点；重复 `id` 取与目标共享最近祖先的 label） |
| `getByLabel` / `getByPlaceholder` | 是 | 跨生态别名：`getByLabel` 为 Playwright 风格，`getByPlaceholder` 与 Playwright / Vitest browser 同名；两者分别与 `getByLabelText` / `getByPlaceholderText` 同参同行为、沿用本包 `exact` 默认，错误信息按别名名报告 |
| 文本匹配选项 | 是 | 默认合并连续空白并去除首尾，与 Testing Library / Vitest 一致；`exact: false` 为大小写不敏感的包含匹配；`normalizer` 覆盖默认归一化 |
| role 状态筛选 | 是 | `checked`、`selected`、`disabled`、`expanded`、`pressed`、`level`、`hidden`、`includeHidden`，布尔状态按逻辑树属性值判断（缺失或 `false`/`0`/`off`/`no` 为 false），`level` 读取 `aria-level` / `level` / `h1`–`h6`；`hidden` 与 `includeHidden` 语义相同（`true` 包含、`false` 排除），同时出现时 `includeHidden` 优先；locator 默认排除节点自身或祖先带显式 `hidden` / `aria-hidden` 的节点 |
| 链式查询 | 是 | `getByTestId('card').getByRole('button')` 的候选节点限制在父节点子树内的后代，不含父节点自身；label 关联与隐藏祖先仍按完整逻辑树解析 |
| `nth()` / `first()` / `last()` | 是 | 多重命中时动作必须先用它们收窄 |
| `click()` / `tap()`、`setValue()` / `input()` / `fill()`、`change()`、`blur()`、`trigger()` | 是 | 自动等待、更新后两轮 microtask 与逻辑树刷新；`click` / `setValue` / `fill` 是跨生态写法，`tap` / `input` 保留小程序事件词汇 |
| `waitFor({ state: 'attached' \| 'detached', timeout? })` | 是 | Playwright 形状，默认 5 秒；Vitest browser 侧对应 `await locator.findElement({ timeout })` |
| `element()` / `elements()` / `findElement()` / `count()` | 是 | `element()` 与 `elements()` 会先刷新逻辑快照再读取：`element()` 不轮询等待且要求唯一命中，`elements()` 返回全部命中、无命中为空数组；`findElement({ timeout, strict })` 轮询等待并返回单个节点，`strict` 默认 `true`、传 `false` 取第一个命中；`count()` 是 Playwright 便捷别名 |
| `text()` / `attr()` / `textContent()` / `getAttribute()` | 是 | 读取同样自动等待节点出现（默认 5 秒），但要求唯一命中，多重命中直接报错；`textContent/getAttribute` 是 DOM / Playwright 风格读取别名，与 `text/attr` 完全一致 |
| `classes()` / `text()` / `exists()` | 是 | `MiniProgramNode` 的 Vue Test Utils 风格只读方法；DOM 风格 `textContent` / `isConnected` 是等价的只读属性，两种写法都受支持 |
| 多重命中 | 唯一目标操作报错 | 动作、`element()`、默认 `findElement()` 和读取入口列出查询、命中数量和前 5 个候选，不静默取第一个；`elements()` 返回全部命中，`count()` 返回命中数量，`findElement({ strict: false })` 返回首个命中 |
| 布局、可见性、点击区域、CSS 与 computed style | 否 | 无 DOM/CSS 布局引擎，也不模拟 DOM 冒泡 |
| 跨页面同时渲染、跨会话 storage、KeepAlive 直接访问 | 否 | 一次渲染对应一个会话 |

`getBySelector` 保留既有 `page.$` 作用域：只能匹配页面层节点，链式 selector 也不会进入组件内部；组件内部节点直接用 `getByTestId` / `getByRole` / `getByText` 等完整树查询入口，不要再用 selector 收窄。`getByTestId` 接受字符串或正则。链式查询只收窄候选节点（父节点子树内的后代，不含父节点自身），label 关联与隐藏祖先仍按完整逻辑树解析。locator 的 `text()` / `attr(name)` 是简洁命名（`text()` 与节点侧同名），`textContent()` / `getAttribute(name)` 是对应的 DOM / Playwright 风格别名，两者完全一致；`attr()` / `getAttribute()` 的声明类型沿用基线 `string`（与 `queryBy*` 的既有约定一致），属性缺失时运行时返回 `undefined`，`toHaveAttribute` 的存在性判断依赖该语义。`fill(value)` 与 `setValue(value)` 完全一致。组件宿主锚点只有 `bindclick`、真实 `bindtap` 在后代时，`click()` 会解析到实际绑定点；解析型动作只在组件宿主锚点（组件根节点）上向后代查找绑定，绑定命中不分阶段：`bind*` / `catch*` 与 `capture-bind*` / `capture-catch*` 同样算（只认可执行的 method），多个后代绑定时取逻辑树顺序第一个。普通节点不会重定向到后代绑定：locator 动作报错，`user.*` 回落到节点自身。locator 的 `click()` / `tap()` 还会检查整条冒泡路径：节点、组件宿主锚点子树与祖先都没有可执行的 tap 绑定（含捕获阶段）时才报错；祖先声明 `bindtap` / `capture-bindtap` 等绑定时直接在匹配节点上派发，由原生冒泡/捕获执行，与真实点击一致。`input` / `change` / `blur` 不向祖先传播，仍要求节点或组件宿主锚点子树存在对应绑定；缺失时 locator 动作直接报错，而不是在锚点上伪派发（`user.*` 仍按兼容语义回落到节点自身）。`trigger()` 是原始派发入口：不会重定向到后代绑定；先按原生语义派发（`tap` 仍由原生派发按捕获/冒泡路径执行目标自身与祖先的绑定，`input` / `change` 走原生表单控件），原生未处理的事件回落到匹配节点自身的绑定（捕获与冒泡都算，可执行的冒泡优先，空绑定不算命中），仍无可执行绑定时才报错，原生已处理时保持宿主行为、不报错。

`screen` 侧同时提供上述查询（`getBySelector` 与 `getByLabel` / `getByPlaceholder` 别名除外）的 `get/query/find/getAll/queryAll/findAll` 变体——别名请改用对应的 `getByLabelText` / `getByPlaceholderText` 入口，选择器入口保留 `$` / `$$`；文本类 `findBy*` / `findAllBy*`（text、label、placeholder、alt、title、display value）使用 `(matcher, options?, { timeout }?)`，同时兼容第二参数直接传数字 timeout 的写法；`findByRole` / `findAllByRole` 为 `(role, options?, timeout?)`，`findByTestId` / `findAllByTestId` / `findByAttribute` / `findAllByAttribute` 的等待超时位于最后一个参数；这些 `findBy*` / `findAllBy*` 默认等待 1 秒（与 DOM Testing Library 的 `findBy*` 默认值相同），locator 入口默认等待 5 秒。`queryBy*` 变体在无命中时返回 `null`（`queryAllBy*` 返回空数组）；其声明类型为 `MiniProgramNode`，不含 `null`，调用方需自行判空。`screen.*` 保持原有语义：文本只去除首尾空白，需要合并连续空白时显式传 `{ normalizer: defaultNormalizeText }`；属性与 test id 匹配使用原始值；role 默认包含显式隐藏节点，传 `includeHidden: false` / `hidden: false` 才排除节点自身或祖先的 `hidden` / `aria-hidden`。locator 入口则默认套用 Testing Library 文本归一化，role 查询默认排除隐藏节点。role 的 `name` 在 `screen.*` 按原有 `aria-label` / `placeholder` / `alt` / 文本顺序解析；locator 扩展为 `aria-labelledby` → `aria-label` → `label[for]` → 嵌套 label → `placeholder` → `alt` → 文本，其中 `label[for]` / 嵌套 label 与 `getByLabelText` 一样只对可标注控件生效。`getByLabelText` 的 `label[for]` / 嵌套 label 只关联可标注控件（input、textarea、button、switch、checkbox、radio、slider、picker；`input[type=hidden]` 与 HTML 一致不可标注），嵌套 label 只关联其第一个可标注后代、带 `for` 的 label 不隐式标注嵌套控件；同一控件可同时被两者关联、查询按任一文本命中；`aria-label` / `aria-labelledby` 对任意节点生效（含 label 自身），两类来源独立匹配、互不遮蔽；label 关联在扁平逻辑树内解析，不区分页面与组件边界；重复 `id` 时选择与目标共享最近祖先的 label，而不是简单取最后一个。这是本包逻辑树语义；真实微信宿主的 `label[for]` 受组件 WXML 作用域限制，跨组件关联只在本包内成立。`getByDisplayValue` 读取逻辑树上的 `value` 属性（`textarea` 回退到去首尾空白的文本），不是浏览器 DOM 的实时 value；`exact: false` 为大小写不敏感的包含匹配，`normalizer` 只影响匹配前文本，不改写渲染结果。role 布尔状态按 `aria-*` / 同名属性判断（缺失或 `false`/`0`/`off`/`no` 为 false），不构建完整 accessibility tree；`hidden` 与 `includeHidden` 同义（同时出现时 `includeHidden` 优先），`true` 包含、`false` 排除。

### 双端复用

渲染层测试优先使用异步 locator。与 Vitest browser 的共享子集最大；Playwright 共用查询与动作，但计数、等待和读取入口不同。两端只有渲染入口不同：

```ts
// 小程序
const ui = await project.renderPage('/pages/index/index')

// Web / Vitest browser
// const ui = page

await ui.getByRole('button', { name: '保存' }).click()
await ui.getByPlaceholder('邮箱').fill('a@b.com')
expect((await ui.getByTestId('status').element()).textContent).toContain('已保存')
```

| 能力 | `@mpcore/test` | Vitest browser | Playwright |
| --- | --- | --- | --- |
| 查询 | `getByText` / `getByRole` / `getByTestId` / `getByAltText` / `getByTitle` | 同名 | 同名 |
| label / placeholder | `getByLabelText`、`getByPlaceholderText`；也支持 `getByLabel`、`getByPlaceholder` | `getByLabelText` / `getByPlaceholder` | `getByLabel` / `getByPlaceholder` |
| 点击 / 输入 | `click()`、`fill()`；`tap()` / `setValue()` 保留小程序词汇 | `click()`、`fill()` | `click()`、`fill()` |
| 元素读取 | `(await locator.element()).textContent`，要求唯一命中；`textContent()` 为快捷别名 | `locator.element()` 同步读取，无命中或多重命中都报错 | `await locator.textContent()`；没有 `element()` |
| 计数 | `(await locator.elements()).length`；`count()` 为别名 | `locator.elements().length`（同步）或 `locator.length` | `await locator.count()` |
| 等待出现 | `await locator.findElement({ timeout })` | `await locator.findElement({ timeout })` | `await locator.waitFor({ state: 'attached' })` |
| 等待消失 | `await locator.waitFor({ state: 'detached' })` | `await expect.element(locator).not.toBeInTheDocument()` | `await locator.waitFor({ state: 'detached' })` |
| 存在性 | `toBeInTheMiniProgram` | `toBeInTheDocument` | `await expect(locator).toBeAttached()` |
| 组件逻辑 | [`@wevu/test-utils`](/packages/wevu-test-utils) 的 `bindings` | `@vue/test-utils` 的 `wrapper.vm` | `@vue/test-utils` 的 `wrapper.vm` |

共享子集内的 role 限定为 `button`、`textbox`、`checkbox`、`radio`、`img` 及显式 `role`；不构建完整 accessibility tree。文本查询在两端都默认合并空白；role 查询同样归一化 name，并默认排除显式隐藏节点，与 Testing Library / Vitest 一致；小程序侧以 render 结果的 locator 为准，`screen.*` 保持原有首尾 trim 与包含隐藏节点的语义。`exact` 默认值：本包、Testing Library 与 Vitest browser 5 默认精确匹配（Vitest 可用 `browser.locators.exact` 调整），Playwright 默认大小写不敏感的子串匹配；跨端共享时按需显式传 `{ exact: false }`。该默认也适用于 `getByLabel` / `getByPlaceholder` 等跨生态别名：它们与对应主入口同参同行为，不会自动切换成 Playwright 原生的子串默认。可见性、布局、点击区域、CSS、DOM 冒泡和真实浏览器事件不在逻辑树能力范围内，不进入共享子集。断言自动重试也不一致：小程序 matcher 读取当前稳定树，异步更新先用 `findBy*`、`findElement()` 或 `waitFor()`。

`@wevu/test-utils` 负责不依赖模板的逻辑层：`mount`、`props()`、`emitted()`、`setProps()`、`flushPromises()` 与 Vue Test Utils 同形；需要 WXML 树、交互或宿主 mock 时使用本包。

`configureSession()` 在首次导航和 `onLoad` 之前执行，可写入 storage、登录态或调用宿主 API；`onSessionCreated()` 更早拿到会话句柄。两者都会在每次 `renderPage()` / `renderComponent()` 新建会话时执行。项目声明的 `host` mock 会在两个钩子执行前安装，钩子内可直接调用被 mock 的宿主 API。

```ts
const consoleLogs: unknown[] = []
const project = createTestProject({
  artifact: artifactFromProject(process.cwd()),
  configureSession: session => session.callWxMethod('setStorageSync', 'token', 'seeded'),
  onSessionCreated: sessionHandle => sessionHandle.on('console', entry => consoleLogs.push(entry)),
})
```

页面渲染会收集组件 `triggerEvent()`，`result.emitted('ping')` 可直接断言；省略参数时 `result.emitted()` 返回全部已记录事件。组件渲染仍按 `events` / `on` / `result.on()` 显式订阅，避免未声明事件被静默收集。`result.props()` 返回与内部状态隔离的深快照（初始 `properties` 入参与 `setProps()` 的合并视图，只含测试传入的值，不含组件在 `Component()` 中声明的默认值；默认值请通过渲染结果断言），`result.props('value')` 读取单个属性；`setProps()` 是主推的 Vue Test Utils 名称，旧 `setProperties()` 保持同参兼容但已弃用。

查询支持 text、label、placeholder、alt、title、display value、role、test id、attribute 及 `get/query/find/getAll/queryAll/findAll` 变体，另有 `within()` 作用域限定，并保留 `$` / `$$` 选择器逃生口。`tap/input/fill/change/blur/trigger` 会等待同步更新和 microtask 稳定后刷新逻辑树。locator 的 `trigger(name, detail)` 第二个参数直接作为事件 `detail`；旧 `user.trigger(node, name, event)` 仍接收完整事件对象。保留的 `within()` 查询共享最新快照，并按原 runtime `nodeId` 确定范围；该 ID 缺失时查询报错，不会按相同 test id 重定位。runtime 可能在条件节点恢复等情况下复用同一路径的 `nodeId`，此时保留的节点和作用域会解析到当前快照中该 ID 对应的节点。

`mpcoreMatchers.toHaveTextContent(node, expected)` 保留部分字符串与正则匹配，数字按文本比较；省略 `expected` 检查文本非空；`toHaveAttribute(node, name, expected)` 省略 `expected` 时检查属性存在（空字符串也算存在）。第三个参数 `{ normalizeWhitespace: true }` 显式合并连续空白并去除首尾空白，默认保持原文本。`toBeInTheMiniProgram` / `toHaveTextContent` / `toHaveAttribute` / `toHaveDataset` 也接受 locator，均为异步断言：`toBeInTheMiniProgram` 按当前快照的命中数判断存在性（无命中返回失败结果，因此支持 `.not`；多重命中仍报错），其余三个经 `element()` 解析并要求唯一命中；节点入参保持同步返回。`@mpcore/vitest` 将这些 matcher 注册到 `expect`，类型可与 Vitest browser 的 DOM matcher 同时加载。

事件需要显式订阅：`events: ['change']` 从挂载阶段开始收集，`on: { change(detail, event) {} }` 同时收集并回调。挂载后可调用 `result.on('change', listener)`，返回取消订阅函数；省略 listener 时只收集。`off()` 取消对应订阅，已收集的 `emitted()` 历史保留。动态订阅复用组件实例。

子组件可按标签名递归替换：

```ts
const result = await project.renderComponent('components/profile/index', {
  usingComponents: {
    'remote-avatar': {
      properties: { label: '' },
      template: '<text>{{label}}</text><slot />',
    },
    'remote-panel': '/components/local-panel/index',
  },
})
```

替换应用于当前渲染中的整个组件依赖树，不修改磁盘编译产物，也不影响同项目的其他渲染。字符串指向替代组件；声明式替身支持 `template`、属性默认值 `properties` 和初始 `data`，默认模板为 `<slot />`。

`toMiniProgramSnapshot(result.screen)` 将 screen、节点或 `page.snapshot()` 转为稳定语义树，保留标签、公开属性、文本、事件类型和子节点，过滤 runtime ID 与作用域标记，事件 handler 名统一显示为 `[handler]`。`mpcoreSnapshotSerializer` 可注册到支持 Jest serializer 协议的 runner；`@mpcore/vitest` 会自动注册。完整诊断快照仍可通过 `page.snapshot()` 获取。

未匹配的网络 mock 会抛错；未捕获运行时异常和 `console.error` 默认令测试失败。可通过 `diagnostics()` 断言 warning，负向 console 测试可显式设置 `failOnConsoleError: false`。宿主请求可通过 `createWxMock()` 显式配置。
