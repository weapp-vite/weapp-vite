---
"@mpcore/test": minor
---

feat(mpcore): 新增与 Testing Library / Vue Test Utils 手感一致的 MiniProgramLocator，并修复组件宿主锚点的真实交互链路。

- `renderPage()` / `renderComponent()` 结果新增 `getByTestId`、`getByText`、`getByRole`、`getByAttribute`、`getBySelector` locator，支持链式查询、`nth()` / `first()` / `last()`、自动等待与 `waitFor({ state })`。链式查询只限制候选节点范围；label 关联与祖先隐藏状态按完整逻辑树解析。
- `click()` / `tap()`、`setValue()` / `input()` / `fill()`、`change()`、`blur()`、`trigger()` 会等待更新稳定；多重命中直接报错并列出候选，而不是静默取第一个。
- `user.tap()` / `user.input()` / `user.change()` / `user.blur()` 统一走共享解析层：解析型动作只在组件宿主锚点（组件根节点）上向后代查找绑定，宿主只有 `bindclick` 时也能找到后代真实的 `bindtap`（多个后代绑定时取逻辑树顺序第一个）；绑定命中不分阶段，捕获绑定的 `capture-bindtap` / `capture-catchtap` 与冒泡绑定同样能被 locator 动作和 `trigger()` 解析，并在原生 tap 派发中按捕获阶段执行；普通节点不会重定向到后代绑定，没有声明绑定时回落到节点自身，保留 navigator、`form-type` 按钮与原生表单值编辑等宿主行为；locator 的 `click()` / `tap()` 在节点、组件宿主锚点子树和祖先都没有可执行的 tap 绑定（含捕获阶段）时才报错，祖先声明 tap 绑定时直接在匹配节点上派发，由原生捕获/冒泡路径执行；`input` / `change` / `blur` 不向祖先传播，仍要求节点或组件宿主锚点子树存在对应绑定；`trigger()` 仍是原始派发，不重定向到后代绑定，原生未处理的事件回落到匹配节点自身的绑定（捕获与冒泡都算、可执行的冒泡优先、空绑定不算命中），原生已处理时保持宿主行为、不报错，`tap` 仍由原生派发按捕获/冒泡路径执行目标自身与祖先的绑定。
- `createTestProject()` 新增 `configureSession()` / `onSessionCreated()`，项目声明的 `host` mock 在两者之前安装；组件渲染结果新增 `props()`（只含测试传入的值，不含 `Component()` 默认值）；页面渲染会收集组件 `triggerEvent()`。
- matcher 接受 locator：`toBeInTheMiniProgram` 无命中时返回失败结果（因此 `.not` 可断言缺失），多重命中仍报错；其余三个经内部 `element()` 解析并要求唯一命中；节点入参保留原有同步签名。
- 新增 `getByLabelText`、`getByPlaceholderText`、`getByAltText`、`getByTitle`、`getByDisplayValue` 及 screen 侧完整 `get/query/find/getAll/queryAll/findAll` 变体。label 关联在扁平逻辑树内解析，不区分页面与组件边界；重复 `id` 时，label 与 `aria-labelledby` 选择与目标共享最近祖先的节点，重复组件的同名 id 不会互相串用。这是逻辑树语义，不等同真实宿主的组件作用域；`label[for]` 与嵌套 label 只关联可标注控件（input、textarea、button、switch、checkbox、radio、slider、picker；`input[type=hidden]` 与 HTML 一致不可标注），嵌套 label 只关联第一个可标注后代、带 `for` 的 label 不隐式标注嵌套控件；同一控件可同时被两者关联、label 查询按任一文本命中，accessible name 仍只取优先级最高的一项；`aria-label` / `aria-labelledby` 对任意节点生效（含 label 自身），两类来源独立匹配。
- 新增跨生态入口：`getByPlaceholder`（与 Playwright、Vitest browser 同名）、`getByLabel`（Playwright 风格）、`fill()`、`textContent()`、`getAttribute()`，分别与既有入口同参同行为。
- 文本查询支持 `{ exact, normalizer }`，locator 默认合并连续空白并去除首尾；role 支持 `checked/selected/disabled/expanded/pressed/level/hidden/includeHidden` 状态筛选，`hidden` 与 `includeHidden` 语义相同（`true` 包含、`false` 排除，`includeHidden` 优先），locator 默认排除节点自身或祖先带显式 `hidden` / `aria-hidden` 的节点。
- 上述默认值只作用于 locator；`screen.*` 保持原有首尾 trim、属性与 test id 原始值、默认包含隐藏节点和原有 role name 解析顺序，需要合并空白或排除隐藏时显式传 `{ normalizer: defaultNormalizeText }` / `{ includeHidden: false }`，并导出 `defaultNormalizeText`。
- `element()` / `elements()` 先刷新逻辑快照再读取，本身不等待：`element()` 要求唯一命中，`elements()` 无命中返回空数组；需要等待时用 `findElement({ timeout, strict })` / `waitFor()`（`strict` 默认 `true`，传 `false` 取第一个命中）。`text()` / `attr()` / `textContent()` / `getAttribute()` 与动作一样自动等待节点出现（默认 5 秒）且要求唯一命中。`getByTestId` 接受字符串或正则，`count()` 保留为 Playwright 风格别名。
- `exact` 默认值与 Testing Library、Vitest browser 5 一致（精确匹配，Vitest 可用 `browser.locators.exact` 调整）；Playwright 默认大小写不敏感的子串匹配，跨端共享时按需显式传 `{ exact: false }`。`getByLabel` / `getByPlaceholder` 等跨生态别名沿用本包默认。
- `MiniProgramNode` 新增 `classes()`、`text()`、`exists()`；组件结果支持 `props(name)`、`setProps()` 和无参 `emitted()`。
- `click()` / `tap()`、`setValue()` / `input()` 为同参同行为的动作词汇；`MiniProgramNode` 的 `text()` 与只读属性 `textContent`、`exists()` 与只读属性 `isConnected` 等价，均受支持。
- `setProperties()` 保留兼容但标记 `@deprecated`，新代码使用 `setProps()`。
- `screen` 侧的文本类 `findBy*` / `findAllBy*`（text、label、placeholder、alt、title、display value）支持 `(matcher, options?, { timeout }?)`，同时兼容数字第二参 timeout；`findByRole` / `findAllByRole` 为 `(role, options?, timeout?)`，`findByTestId` / `findAllByTestId` / `findByAttribute` / `findAllByAttribute` 的等待超时位于最后一个参数。
- 渲染层测试与 Vitest browser 共用 `getBy*`、`click()`、`fill()`、`findElement()`、`(await locator.elements()).length` 与 `(await locator.element()).textContent`；Playwright 使用同名的查询与动作，并通过 `getByLabel` / `getByPlaceholder`、`waitFor()`、`count()`、`textContent()` / `getAttribute()` 读取。组件逻辑层继续使用 `@wevu/test-utils` 的 Vue Test Utils 风格 API。
