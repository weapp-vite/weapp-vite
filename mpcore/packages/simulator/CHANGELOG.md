# @mpcore/simulator

## 1.4.4

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @swc/types, @tanstack/vue-query, @typescript-eslint/parser, @vitejs/devtools, @vitejs/devtools-kit, @vue/language-core, ai, eventsource-parser, lru-cache, magic-string, oxc-parser, shiki, tailwind-variants, ts-morph, tsdown, tsx, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：eventsource-parser, tdesign-miniprogram, weapp-tailwindcss。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)；weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：dependencies.glass-easel-template-compiler、devDependencies.glass-easel-miniprogram-adapter、devDependencies.tsx
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - @weapp-vite/volar：dependencies.@vue/language-core
  - weapp-vite：dependencies.@vue/language-core、dependencies.package-manager-detector、dependencies.vue-tsc、devDependencies.glass-easel、devDependencies.glass-easel-template-compiler
  - @weapp-vite/mcp、weapp-vite：将 @modelcontextprotocol/node@2.1.3 的传递依赖 hono 固定在安全修复版 4.13.26。

- Updated dependencies:
  - @weapp-core/constants@0.6.9
  - @weapp-core/shared@3.6.5
  - @weapp-vite/wxml@0.0.11

## 1.4.3

### Patch Changes

- fix(compiler): 修复 Vue 数字 v-for 的循环项和动态样式错位问题

  数字范围的项从 1 开始，索引从 0 开始。非整数、负数和非有限数渲染空列表。模拟器中的原生 wx:for 保持微信的零起始行为。

## 1.4.2

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- Updated dependencies:
  - @weapp-core/constants@0.6.8
  - @weapp-core/shared@3.6.4
  - @weapp-vite/wxml@0.0.10

## 1.4.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- fix(constants): 同步公开事件阶段常量的依赖版本

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

- Updated dependencies:
  - @weapp-core/constants@0.6.7
  - @weapp-core/shared@3.6.3
  - @weapp-vite/wxml@0.0.9

## 1.4.0

### Minor Changes

- feat(mpcore): 新增 `hasMiniProgramEventBinding()`，并修复组件事件收集与分阶段绑定派发。

  组件 `triggerEvent` 会同时通知会话级 `componentEvent` 订阅，供页面测试统一收集组件事件。

  逻辑快照节点新增可选 `component` 字段，标记组件根节点，供交互解析区分组件宿主锚点。

  包根新增 `hasMiniProgramEventBinding()`：判断节点声明中是否存在该事件派发时会执行的 handler，同时识别捕获与冒泡绑定；只有可执行 method 才算命中，空绑定只影响传播，不会遮蔽另一阶段的可执行绑定。

  测试节点句柄的 `trigger()` 先按原生语义派发，原生未处理时回落到匹配节点自身的绑定：捕获与冒泡绑定都识别、可执行的冒泡绑定优先，空绑定不算命中、也不会遮蔽另一阶段的可执行绑定；只有原生未处理且两个阶段都没有可执行 method 时才报错，原生已处理但该事件没有绑定时保持宿主行为、直接返回。原生表单值事件（`input` / `change`）与 `form-type` 按钮触发的表单 `submit` / `reset` 由各自的原生处理入口按同一分阶段规则解析实际绑定。此前只识别冒泡绑定，纯捕获绑定的自定义事件会报未找到绑定，表单值事件与表单动作会静默跳过绑定，空冒泡绑定还会让同类捕获绑定失效或触发误报。

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, @vitejs/devtools, @vitejs/devtools-kit, @vue/language-core, ai, lru-cache, miniprogram-api-typings, postcss, rolldown, sass, sass-embedded, tdesign-miniprogram, tsdown, vite, vite-plus, vue-router, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)；tdesign-miniprogram-fixed(tdesign-miniprogram)。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：dependencies.glass-easel-template-compiler、devDependencies.glass-easel-miniprogram-adapter、devDependencies.playwright
  - @wevu/json-render：dependencies.@json-render/core
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - rolldown-require：dependencies.@rollup/pluginutils
  - @mpcore/weapp-vite：devDependencies.@mpcore/vitest、devDependencies.vitest
  - weapp-vite：dependencies.rolldown-plugin-dts（保持 Rolldown 1.4 兼容）、devDependencies.glass-easel、devDependencies.glass-easel-template-compiler、peerDependencies.@vitejs/devtools-kit
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- chore(deps): 更新 A2UI 核心、终端代理检测和工作区工具链。

  - `@wevu/a2ui` 升级到 A2UI Core 0.18.0。自定义表达式函数和具名参数须使用 UAX #31 标识符，`@checks` 的校验函数须返回布尔类型的 `valid` 字段。
  - `weapp-vite` 使用 `@vercel/detect-agent` 2.0 识别终端代理。
  - 编译与声明生成继续使用 Vite 8.4 支持的 Rolldown 1.4，并同步脚手架依赖和工作区 lint 配置。

- chore(deps): 升级兼容依赖并锁定官方编译工具链

  固定 Vite 8.4.4、Rolldown 1.5.0、tsdown 0.23.10、rolldown-plugin-dts 0.31.2 和 Vitest 5.1.2。Vite+ 升级至 1.11.0，并配套 core 8.4.4000。升级其余兼容依赖并同步模板 catalog。Rust/Oxc 更新至 0.163.0。

  保留 TypeScript 6.0.3，以满足 Volar 的 TypeScript <7 约束及现有编译器 API。已有预发行依赖继续保持原有基线，vite-tsconfig-paths 精确固定为 7.0.0-rc.3。

- chore(deps): 更新兼容依赖与脚手架默认版本，修补可兼容升级的传递依赖安全告警。

  同步 Vite、Rolldown、Vite+、Vue、语言服务、构建工具和模板 catalog，保留现有公开接口、Node 支持范围与主版本兼容边界。
  兼容 Vite 8.4.5 等待 `closeBundle` 的 watcher 生命周期，确保控制器继续接收关闭错误并完成后续事件收尾。

  chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @modelcontextprotocol/client, @modelcontextprotocol/node, @modelcontextprotocol/server, @swc/core, @tanstack/vue-query, @vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, @vue/language-core, @vue/reactivity, @vue/runtime-core, @vue/shared, @weapp-tailwindcss/engine, ai, get-tsconfig, lru-cache, magic-string, rolldown, shiki, tinyexec, tsdown, vite, vite-plus, vue, vue-router, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- Updated dependencies:
  - @weapp-core/constants@0.6.6
  - @weapp-core/shared@3.6.2
  - @weapp-vite/wxml@0.0.8

## 1.3.9

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @vitejs/plugin-vue, @wot-ui/ui, ai, stylelint, tailwind-merge, tsdown, vite, vue-eslint-parser, vue-router, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/openai, @babel/core, @babel/generator, @babel/parser, @babel/preset-env, @babel/preset-typescript, @babel/traverse, @babel/types, @vue/compiler-core, @vue/compiler-dom, @vue/reactivity, @vue/runtime-core, @vue/shared, ai, axios, vite-plus, vue。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @modelcontextprotocol/client, @modelcontextprotocol/server, @swc/core, @tanstack/vue-query, @typescript-eslint/parser, ai, get-tsconfig, oxc-parser, postcss, shiki, tinyexec, tsdown, vue-tsc。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @mpcore/simulator：dependencies.css-what
  - @wevu/a2ui：dependencies.@a2ui/web_core
  - @weapp-vite/glass-easel-web-adapter：devDependencies.playwright
  - @weapp-vite/ast-native：Rust Oxc 0.161 AST API 迁移
  - weapp-vite：dependencies.rolldown-plugin-dts、dependencies.vite-tsconfig-paths
  - socket-io-chat 与 website：通过 workspace overrides 修复 engine.io、Wrangler/miniflare 与 ws 高危依赖
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - rolldown-require：dependencies.@rollup/pluginutils
  - @weapp-vite/volar：dependencies.@vue/compiler-sfc
  - weapp-vite：dependencies.@babel/plugin-transform-dynamic-import、dependencies.@babel/plugin-transform-modules-commonjs
  - @weapp-vite/wxml：devDependencies.dom-serializer
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - @weapp-vite/volar：dependencies.@vue/language-core
  - weapp-vite：dependencies.@volar/language-service、dependencies.@volar/typescript、dependencies.@vue/language-core、dependencies.rolldown-plugin-dts、dependencies.vue-tsc、devDependencies.glass-easel

- fix: 修复用 v-for 声明动态具名插槽时内容为空的问题，并让模拟器按每项实际名称投影插槽。

- fix(simulator): 表单提交读取原生输入和 picker 的实际编辑值

  无需在输入或选择事件中将值写回页面 data。提交时也会读取 `input` 处理函数同步返回的替换字符串。无关的重渲染保留编辑值；控件移除、value 绑定变化或所属表单重置时清除对应编辑状态。

- fix(simulator): 支持 rpx 尺寸的滚动内容盒和固定宽度的横向 flex 行

  滚动范围按窗口宽度换算内联 rpx 尺寸，支持多块纵向堆叠和明确开启 `enable-flex` 的不缩放横向布局。未知样式布局不做推测。

  滚动容器或内容盒显式设置零 `margin`、`padding` 时，双轴滚动范围与省略相应声明时一致；遇到非零或无法确定的间距，仍不推算滚动范围。

  滚动容器或内容盒只设置圆角时，保留横向和纵向滚动范围。

  滚动容器或内容盒仅改变边框颜色，或明确设置零宽度、禁用边框时，仍可测量双轴偏移。

  滚动容器或内容盒使用无偏移的相对定位时，保留双轴滚动范围。内容盒采用显式 `border-box` 尺寸且边框未超出该尺寸时，按声明的外尺寸计算对应轴的偏移。

  采用显式 `content-box` 尺寸的滚动容器即使带边框，也按声明的内尺寸计算双轴偏移。带浮动或清除浮动声明的内容不参与普通块堆叠的滚动范围推算。

- fix(simulator): 点击原生表单中的 `form-type="reset"` 按钮时触发所属表单的 `reset` 事件，使页面可以在 `bind:reset` 中恢复受控字段。禁用或不属于表单的按钮不会触发重置。

- fix(simulator): 修复节点查询结果缺少 `id` 和 `dataset` 的问题。

  `select` 和 `selectAll` 的 `boundingClientRect`、`scrollOffset` 回调现在会返回每个匹配节点自己的标识和数据集，保留绑定值的类型。

- fix(simulator): 支持微信小程序 `navigateTo` 的页面通信通道。打开页和目标页可通过 `eventChannel` 双向收发消息；嵌套打开同一路由时，回复仍发回各自的打开页。

- fix(simulator): 修复原生 `scroll-view` 的 `scroll-left` 和 `scroll-top` 将带 `px` 或 `rpx` 的偏移当作零的问题。查询偏移和滚动事件返回应用视窗尺寸换算后的像素值，仍遵守滚动轴及内容范围。

- fix(simulator): 修复微信小程序模拟器中 `wx.createSelectorQuery()` 的作用域。普通选择器只查询页面或指定组件所声明的节点；使用 `>>>` 可显式跨组件查询，不再触发 CSS 解析错误。

- fix(simulator): 原生点击先从外向内触发捕获监听器，再从内向外冒泡。事件跨组件或插槽时，`target` 和 `mark` 只包含当前监听器所在模板可见的目标和标记。

- fix(simulator): 修复 WXS 在运行时以 `constructor` 为下标读取时返回原生构造函数而不是类型名称的问题。

- fix(simulator): 修复 WXS 静态读取 `constructor` 得不到类型名称的问题，使 Vant 等组件能按数组参数渲染按钮修饰类名。

- fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。

  无 `<script>` 的 Vue 页面和组件也会注册拦截所需的方法，不再生成指向缺失方法的事件绑定。

  修复继承配置中的 TypeScript 通配路径在消费者构建中无法解析的问题。

- Updated dependencies:
  - @weapp-core/constants@0.6.5
  - @weapp-core/shared@3.6.1
  - @weapp-vite/wxml@0.0.7

## 1.3.8

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：vite-plus, vitest。命名 catalog 变更键：tilde(vitest)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, rolldown, tailwind-variants, vite, vue-router。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/preset-env, @babel/traverse, @icebreakers/eslint-config, @icebreakers/stylelint-config, @wot-ui/ui, ai, autoprefixer, eslint, oxc-parser, sharp, vue-router。命名 catalog 变更键：无。

- chore: 同步 `@weapp-core/constants` 发布的公开直接依赖范围，确保依赖该 patch 版本的包一并前进。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/ast-native：devDependencies.vitest

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - weapp-vite：dependencies.@babel/plugin-transform-modules-commonjs
  - create-weapp-vite：oxfmt 0.80.0 -> 0.81.0，并基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- chore(deps): 同步 @weapp-core/constants 依赖范围

  `@weapp-core/constants` 新增 Web Runtime 派生目标与共享判定函数名契约，按发布策略所有公开直接依赖者同步推进依赖范围；本条目不含这些包自身的行为变更。

- Updated dependencies:
  - @weapp-core/constants@0.6.4
  - @weapp-core/shared@3.6.0
  - @weapp-vite/wxml@0.0.6

## 1.3.7

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @tanstack/vue-query, @vue/compiler-core, @vue/compiler-dom, @vue/reactivity, @vue/runtime-core, @vue/shared, ai, autoprefixer, cac, stylelint, tailwind-merge, vue。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：oxc-parser。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @wevu/json-render：dependencies.@json-render/core
  - create-weapp-vite：dependencies.@inquirer/prompts
  - @weapp-vite/volar：dependencies.@vue/compiler-sfc
  - weapp-vite：dependencies.@babel/plugin-transform-modules-commonjs

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：dependencies.glass-easel-template-compiler
  - @weapp-vite/dashboard：dependencies.@devframes/json-render

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types

- Updated dependencies:
  - @weapp-core/constants@0.6.3
  - @weapp-core/shared@3.5.3
  - @weapp-vite/wxml@0.0.5

## 1.3.6

### Patch Changes

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

- Updated dependencies:
  - @weapp-core/constants@0.6.2
  - @weapp-core/shared@3.5.2
  - @weapp-vite/wxml@0.0.4

## 1.3.5

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @devframes/agentic, @devframes/hub, @devframes/hub-ui, @icebreakers/eslint-config, @icebreakers/stylelint-config, @vitejs/devtools, @vitejs/devtools-kit, ai, devframe, eslint, postcss, vue-router, weapp-tailwindcss。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：无。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：devDependencies.playwright
  - @wevu/json-render：dependencies.@json-render/core

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - create-weapp-vite：devDependencies.oxfmt

- fix(simulator): 对齐原生布尔属性、表单字段与富文本的宿主语义。

  保留布尔绑定的原始值，区分空值和裸属性；禁用按钮不派发点击或表单默认动作，重渲染后的保留句柄按当前节点身份处理。原生表单收集参与组件的当前 name/value，保持私有字段隔离。

  原生 rich-text 使用显式的受信任节点和属性策略，移除不支持的整个子树，文本实体仅解码一次，不解释内嵌 WXML；共享工具默认的 Web 规范化行为不变。Web 与原生策略使用独立导出，避免 Web runtime 保留原生校验和额外实体解码代码。

  浏览器预览在中键按下阶段阻止原生富文本链接和表单按钮的宿主默认动作，避免 Windows 自动滚动等行为先于 auxclick 生效；保留主键点击、外层 tap 和非受保护内容的原有行为。

- Updated dependencies:
  - @weapp-core/constants@0.6.1
  - @weapp-core/shared@3.5.1
  - @weapp-vite/wxml@0.0.3

## 1.3.4

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- fix: 修复嵌套文本格式化引入可见空白、setup 初值到达前创建子组件产生属性类型警告，以及外部 script setup 导入组件时路径解析错误的问题。覆盖普通 setup 和纯数据规则下的首帧交付，同步 headless 的宿主属性语义，并补充作者复现与审查边界的真实 DevTools、headless 回归验证。

- feat(react): 增加抖音 Render Mode V2 原生 DOM renderer 配置与后端，保留 legacy 默认行为。

  同步发布共享 constants 的公开直接依赖包，确保依赖范围随新增 renderer 常量一起更新。

- feat(weapp-vite): 为构建输出路径增加 [subpackage] 占位符，支持根据资源或代码所属分包自动生成分包目录，并让 build.assetsDir 与 chunkFileNames 参与该路径解析。

  同步更新 create-weapp-vite 的模板依赖，保持与 weapp-vite 发布版本一致。

  提前解析显式 assetFileNames 模板以保持 CSS 资源引用正确；遵循 preserveSymlinks 统一来源路径身份，并拒绝去重资源落入其他消费者无法访问的分包。

  按最终 JS/CSS 消费者校验同一物理资源的跨包引用，覆盖静态共享 chunk、聚合样式与独立分包访问边界；公共资源配置继续由 bundler 原生发射。

  同步补齐 headless 的 getImageInfo 包内资源读取，使同一运行场景与真实微信 IDE 一致。

- fix: 同步发布 Teleport 配置支持及依赖 `@weapp-core/constants` 的公开包，确保发布后的依赖版本范围保持一致。

- feat(wevu): 为 SFC 增加可选的抖音 Render Mode V2 原生 DOM 编译与渲染，默认保持 legacy。

  通过 `weapp.wevu.renderer` 选择 `legacy`、`auto` 或 `native-dom`。TT 的 auto 在首次 setup 前检测文档能力，缺失时使用原模板；原生路径使用 Wevu 响应式与调度器驱动节点更新，不调用 setData。React 与 Wevu 共享平台能力探针和原生组件创建契约。

  首版支持同步 setup 的 SFC、条件、列表、插槽、组件 props/emit/model、style 清理、事件与卸载；未适配的组合明确报错。真实 TT runtime 验收待补。

- Updated dependencies:
  - @weapp-core/constants@0.6.0
  - @weapp-core/shared@3.5.0
  - @weapp-vite/wxml@0.0.2

## 1.3.3

### Patch Changes

- chore(deps): 同步工程配置、AI SDK、Dashboard、Tailwind 与组件依赖。

  更新工作区与脚手架内置 catalog，采用 TDesign 1.18.0、weapp-tailwindcss 5.7.3 和 devframe 配套包 1.3.3，同步 ESLint、Stylelint、AI SDK、axios 及相关解析器。保持 TypeScript 6.0.3、Vite 8.3.5、Rolldown 1.2.16 和 Vite+ 1.5.0，保留原版本声明形式及公开 peer 最低兼容范围。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, sass, sass-embedded, vue-router, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 升级 AST、构建声明、脚手架和请求传输依赖。

  同步 Oxc JS 类型与可选 Rust 分析器至 0.158.0，更新 oxfmt 0.78.0、ignore 7.0.14、ws 8.22.2、dotenv 18.0.10 和 rolldown-plugin-dts 0.30.1。保留现有公开 API、类型契约及 native 的 JS fallback。

  声明构建改用 rolldown-plugin-dts 的 `dtsOnly`，消除默认构建中的弃用告警，保持声明产物契约。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - create-weapp-vite：dependencies.@inquirer/prompts

- Updated dependencies:
  - @weapp-core/constants@0.5.4
  - @weapp-core/shared@3.4.3
  - @weapp-vite/wxml@0.0.1

## 1.3.2

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.5.3

## 1.3.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@tailwindcss/vite, tailwindcss, tsdown, vue-eslint-parser。命名 catalog 变更键：tailwind4(tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @tanstack/vue-query, ai, sass。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@weapp-tailwindcss/engine, miniprogram-api-typings, sass-embedded, weapp-tailwindcss。命名 catalog 变更键：latest(miniprogram-api-typings)；weapp-tailwindcss-fixed(weapp-tailwindcss)。

  同步脚手架默认依赖和微信 API 清单，支持 typings 5.3.1 新增的六个接口。
  wevu 同步宿主实例查找的可空返回值、glass-easel 静态组件选项及生命周期错误参数类型，并补充公开类型契约验证。

- fix(simulator): 支持相对路径和根路径的组件目录入口解析

  保留显式组件入口优先级及缺失文件错误。

- chore(deps): 升级编译、运行时与开发工具依赖并同步脚手架版本。

  本轮接受 58 个 npm 直接依赖升级目标，同步包内版本声明、默认 catalog、tailwind4 catalog 与脚手架模板，更新 Babel、Vue、Tailwind CSS、Oxc、AI SDK、Devframes、Vite+、Vitest 等编译、运行时和开发工具依赖。Rust Oxc 依赖与 JavaScript parser/types 同步到 0.157，保留原有版本前缀及公开 peer 兼容下限。

  将多包共用的依赖声明归并到 workspace catalog，并同步脚手架内置映射；精确版本、`^`、`~` 的原有范围和锁定结果保持一致，减少后续升级时的重复维护。

  Vite+ 更新到 1.5.0，内置 Vite 8.3.5 与 Vitest 5.1.0。独立 Vite 8.3.6 未通过优化器关闭生命周期诊断，本轮保留 8.3.5；TypeScript 及其余兼容保留项继续沿用原基线。

  修复内联 WXS/SJS 在 Vue SFC、Web 转换和 HMR 解析中的原始脚本保护，保留行注释、运算符与标签字面量，避免组件扫描误读脚本正文。复用统一脚本边界解析，不增加公共 API。

  补齐 VS Code 扩展构建中的 WXML 源码解析依赖，缺失的模块会阻断构建，避免生成不完整的扩展包。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @wevu/web-apis：dependencies.web-streams-polyfill
  - create-weapp-vite：devDependencies.oxfmt
  - weapp-vite：dependencies.rolldown-plugin-dts

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-agent/cli：dependencies.commander
  - weapp-vite：dependencies.@volar/language-service
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- fix(weapp-vite): 修复启用原生插槽上下文时，应用外壳和无脚本 Vue 布局的模板事件缺少对应组件处理方法的问题，并补齐 owner 所需运行时能力及构建重建支持。

  移除 API 映射中结果相同的冗余名单查询，让诊断专用数据可从运行时裁剪，保留原有跨平台映射、adapter 和诊断行为。

  修复 watch 扫描平台配置目录时子文件被删除导致构建报错的竞态，保留根目录和其他文件系统错误。同步流适配器的 4.5.1 版本契约及状态布局回归。

- feat(wxml): 新增可在 Node 和浏览器运行的多平台模板解析与序列化包

  支持保留原文的受控编辑、完整源码范围、裸属性和脚本边界。统一构建、语言工具、Web 和 simulator 的模板解析基础，并提供与 htmlparser2、dom-serializer 对照的可复现性能基准。

- fix: 修复模拟器缺少微信包内 WASM 执行和二进制文件读写能力的问题，支持真实 SQLite 引擎及会话隔离的数据库快照持久化。

  文件系统失败回调补齐微信 `errMsg` 契约，确保数据库首次加载和重复删除时正确识别文件缺失。

  按微信语义，无编码的 `readFileSync()` 返回 `ArrayBuffer`，读取文本需显式传入 `utf8`；`getFileSnapshot()` 的值类型扩展为 `string | ArrayBuffer`，保留二进制快照内容。

- feat(wxml): 新增平台无关模板核心与声明式方言预设，保留编辑上下文并统一模板消费配置；提供冻结主线性能对照，去重相同测量任务并增加快速诊断与组合验收入口。

- Updated dependencies:
  - @weapp-core/constants@0.5.2
  - @weapp-core/shared@3.4.2

## 1.3.0

### Minor Changes

- feat(web): 补齐平台 API、桌面触摸和下拉刷新预览，完善原始模板诊断。

  - 增加基于浏览器音频的 `createInnerAudioContext` 和字节/Base64 转换，补齐性能、实时日志、键盘、内存、调试与息屏等 API 的调用入口，并明确无法等价实现的微信能力及降级告警。
  - 按每次输入处理鼠标主键拖动和真实触摸，保留触摸坐标、现代 2D Canvas 的相对坐标与事件形状，释放取消、失焦和卸载后的交互资源，查询 Canvas 节点可直接绘制。
  - 为 `scroll-view` 增加浏览器平滑定位和基础 refresher，区分显式受控数据提交与无关重渲染；刷新完成后即使数据原值已为 `false`，再次提交也能正确收回。
  - legacy 模板更新保留未变化的节点与组件状态，避免父级数据更新在原生事件传播途中拆除后续监听，并保留原生组件自行维护的 DOM 和样式。
  - 开发服务区分未知标签和未适配官方组件，诊断定位到 WXML、layout、include/import 及内联/外部 SFC 原始模板，并按入口注册作用域检查依赖；复用告警级别与去重配置，生产构建保持静默，并修复 polling 模式的真实保存热更新。
  - 同步 simulator 的受控属性提交、原生刷新状态与测试桥接，保留编译器原始标签来源，并更新随包配置说明及脚手架版本联动。
  - 联动发布 constants 的全部公开直接依赖，确保新的共享运行时标记随依赖版本范围一起更新。

### Patch Changes

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-core/types：devDependencies.tsdown
  - @weapp-vite/glass-easel-web-adapter：devDependencies.tsdown
  - @wevu/web-apis：devDependencies.eventsource-parser
  - @weapp-agent/cli：dependencies.@ai-sdk/anthropic、dependencies.@ai-sdk/openai、dependencies.@ai-sdk/openai-compatible、dependencies.ai、devDependencies.tsdown
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - create-weapp-vite：dependencies.@inquirer/prompts
  - @weapp-vite/dashboard：dependencies.@devframes/agentic、dependencies.@devframes/hub、dependencies.@devframes/hub-ui
  - @weapp-vite/eslint：devDependencies.@typescript-eslint/parser
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - weapp-vite：dependencies.@typescript-eslint/parser、dependencies.rolldown-plugin-dts、devDependencies.@devframes/agentic、devDependencies.@devframes/hub、devDependencies.@devframes/hub-ui、optionalDependencies.@swc/core

  chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @icebreakers/eslint-config, @types/node, @vue/language-core, autoprefixer, axios, devframe, eslint, magic-string, oxc-parser, postcss, rolldown, sass, sass-embedded, tailwind-variants, tslib, uview-plus, vue-tsc。命名 catalog 变更键：无。

  迁移 rolldown-plugin-dts 0.29 的 tsc 配置命名空间，兼容旧顶层配置，保留项目引用、上下文隔离和 Vue 声明生成契约。Rust N-API 与 Oxc 配套升级，保留可选原生路径及 JavaScript fallback；SSE 与样式变体由回归覆盖。TypeScript 保留 6.0.3，Node 支持范围不变。

  修复 classic HMR 的来源证明：React 普通 JSX/TSX 在转换前记录实际输入，原生入口继续由 raw reader 独占；保存事件以 Vite 同次稳定读取结算摘要，避免文件截断阶段污染恢复版本，并保留晚到读取、后续保存和关闭之间的所有权隔离。

  减少 request globals 与 prelude 的构建期重复解析：复用同一产物的 installer 识别结果，先检查已有 runtime 标记，并仅对完全缺少标记、公共导出和转义线索的代码跳过 AST；保留转义输入、跨轮次替换、初始化顺序和原生输出契约。

- fix(simulator): 初始化 Component 页面时保留原生属性默认值，与微信 runtime 保持一致。

- fix(weapp-vite): 将 package imports 的 query/hash 兼容处理内置到发布包，在主构建、子构建与 Web 路径自动接入，保留精确映射、条件、自定义解析器和 external 语义。

  同步为 `@weapp-core/constants` 的公开直接依赖包发布补丁版本，使消费者的依赖范围随共享常量更新。

  使用官方 Vite/Rolldown，隔离连续构建中的自有插件钩子容器，并在编译插件关闭后释放会话引用。

  高级 tsconfigPaths 配置由内部创建的解析插件同样隔离每代 hook 容器，用户自行提供的同名插件保持对象与元数据语义。

  编译 provider 终结时按注册所有权撤销 HMR 回调，避免配置重启删除或改名后继续调用旧 provider，同时保留新一代同名注册与快照资源生命周期。

  状态保持快照在本轮产物生成时记录编译 provider 能力，保留构建关闭后的能力回退判断，并允许删除或替换 provider 后恢复。

  Vite+ 模板和独立消费者同步使用官方 1.4.0 launcher/core 配对及其内置 Rolldown 1.2.15，并将 Vitest 固定到配套的 5.0.5；独立构建继续使用官方 Vite 8.3.5 和 Rolldown 1.2.16，不再依赖工作区 Vite/Rolldown 补丁。

  开发宿主按每代所有权接管监听，启动和重启等待后端初扫或现存源码登记后再报告就绪；关闭先解除登记等待，再释放本代编译及监听资源，保留幸存 owner 和独立原生监听。

  classic 构建的内部完成边界等待原生发布、样式收尾和已启动的 profile 写入；配置重启与关闭撤销旧代观察，失败后只有实际成功发布才能恢复采样，避免将未完成的构建计为资源验收通过。

  修补后的 Chokidar 继续随发布产物打包交付。PR #1294 按用户授权引入两项持续的临时验收例外：Web optimizer 关闭残留，以及连续构建资源增长。两项均未修复；仅适用于固定官方 Vite 8.3.5 / Rolldown 1.2.16，版本变化时必需入口失败并要求重新评审或移除例外，不自动适用于 Vite+ 内置 Rolldown 1.2.15。

  Web 扫描期间关闭或重启可能留下临时缓存；同一 Node 进程连续构建可能保留旧代编译引用并增加内存。classic 512 SFC / 14 次编辑的产物与 runtime 对照通过，但 RSS 增长 233.938 MiB、强制 GC 后 heap 增长 37.009 MiB，仍超过原 32/16 MiB 门限。该结果不证明线性增长、所有增长同因或 Vite+ 有相同资源表现。

  Vite 必需产品入口固定执行五项并报告完整清单、豁免项和未执行项，通过时标记 accepted-with-waivers。原六项公开产品契约通过 diagnose:vite-product-lifecycle 保留，上游内部及引用回收诊断独立保留，原始失败仍非零退出。资源手动 workflow、原门限和断言不变；其他 CI、coverage、审查与真实 IDE 门禁不自动豁免，不能将例外写成问题已修复或完整验收通过。

- fix(simulator): 修复浏览器预览的 WXSS rpx 换算

  页面 WXSS 与导入样式按模拟设备视口宽度转换 rpx，设备尺寸变化后重新计算，保留字符串、URL 和原始虚拟文件内容。为页面样式解析 API 增加可选 `viewportWidth`，并补充单位转换、视口切换、浏览器布局与类型契约覆盖。

- fix(simulator): 对齐静态 WXML 空白语义并同步无头自动化运行时。

  在插值前移除静态 ASCII 纯空白节点，保留显式绑定空格、非空文本和 WXS 正文。Node、浏览器及 testing fallback 统一使用同一模板解析规则，并同步 automator 内联的运行时副本。

- Updated dependencies:
  - @weapp-core/constants@0.5.1
  - @weapp-core/shared@3.4.1

## 1.2.0

### Minor Changes

- chore(deps)!: 升级工具链依赖，更新 Node.js 支持范围与升级提醒。

  Node.js 官方支持范围为 `^22.23.4 || ^24.22.1 || >=26.12.1`，发布包与生成项目的 `engines.node` 使用此范围。Vite+ 仍使用 `^24.22.1 || >=26.12.1`。

  `weapp-vite` 的 `build`、`dev`、`prepare`、`accept`、`mcp` 和 Tailwind 集成在范围外提示升级并继续运行。提醒通过 stderr 输出中文，按终端颜色设置突出当前版本和推荐范围，并提示“建议升级到受支持 LTS 分支的最新补丁版本，以获得安全修复”；Tailwind 每个插件实例只提醒一次。

  依赖加载、构建和 CSS 入口错误仍按原有方式处理，`prepare` 保留既有容错行为；允许尝试运行不代表承诺兼容所有旧版本。Bun 按独立运行时识别，不因其 Node 兼容版本触发提醒。入门与随包文档同步说明这一行为。

  修复仓库首次安装时，`wv prepare` 因日志依赖尚未构建而提前退出的问题。中文与颜色提示在 workspace 包尚无构建产物时也能正常加载；CLI 尚未构建时仍提示跳过支持文件预生成，不阻断安装。

  此次升级还修复了 Web 路由目录重命名时的重复 reload，以及 Wot UI 2.4.0 宽屏裁剪器白屏问题。TypeScript 编译器版本保持不变。

  升级时请检查以下迁移要求：

  公开构建队列升级至 p-queue 10：事件监听改用 `addEventListener` / `removeEventListener`，事件值从 `event.detail` 读取；清空队列会以 `AbortError` 拒绝尚未执行的任务。

  截图比较升级至 pixelmatch 8 的 OKLab/HyAB 算法：相同阈值可能得到不同差异结果，请保留现有阈值并重新复核截图基线。

  Chokidar 6 自有监听器通过 `build.watch.chokidar` 配置 `backend`、`pollingInterval`、`pollingBinaryInterval`，兼容旧 polling 别名。`server.watch` 仍由 Vite 管理，Rolldown 原生监听选项使用 `build.watch.watcher`。

  本轮依赖升级沿用已确认的发布例外，该条目覆盖 40 个 minor 和 2 个 patch，不代表完全向后兼容。具体依赖版本和迁移步骤见 `docs/plans/2026-10-26-dependency-upgrade.md`。

### Patch Changes

- feat: 支持在微信小程序中使用 Fetch 响应流和 EventSource。

  `@wevu/web-apis` 与 `wevu` 支持增量 UTF-8 解码、标准流消费和取消，以及 SSE 事件解析与重连，可复用 Web 的 Fetch 响应流和 `EventSource` 写法。

  `weapp-vite` 在第三方模块执行前注入所需构造器，避免依赖在初始化时找不到相关 API。

  宿主缺少早期真实 HTTP 状态码或分块 API 时，会明确报告能力限制；普通缓冲请求和现有 Wevu 入口继续可用。

- fix(simulator): 补齐常用 wx API，并修正启动与组件查询行为。

  支持 `wx.login`、`wx.getAccountInfoSync`、`wx.arrayBufferToBase64` 和 `wx.base64ToArrayBuffer`，提供会话级登录 mock 与账号信息配置。

  冷启动导航的 `success` / `complete` 在 App 启动栈退出后、目标页面 ready 前交付。

  区分 WXML 裸属性与显式空字符串，让未限定类型的属性在 Node 与浏览器模拟器中接收正确的布尔值，并保留空值与默认值行为。

  修复未投影组件自身节点查询的作用域和零尺寸结果，在挂载完成后交付查询回调；回调仍可省略，组件销毁后取消尚未派发的回调。

- perf(simulator): 减少复杂组件树挂载时的重复配置读取。

  在单次同步渲染中复用组件配置与路径解析结果；下一轮渲染仍重新读取，确保配置更新继续生效。

- fix(tooling): 改善构建诊断和脚手架依赖配置。

  开发、生产构建及保留模块的拆包分组提供可读计时标签，消除 Rolldown 关于缺少 `debugName` 的告警。

  修复诊断脚本在严格 TypeScript 检查下的类型错误，并明确 simulator 浏览器工具链使用的配置，避免无关应用的配置尚未准备时导致 Vue 转换失败。

  同步脚手架模板的 `@vue/shared` 依赖映射，让模板依赖清单与工作区配置保持一致。

- fix(compiler): 减少无属性冲突时生成的冗余计算状态。

  确认不会与 props 冲突的模板变量直接绑定，减少冗余 `computed`；同名 setup 状态保持隔离，无法确定是否安全的声明或导入仍保守处理。

  props 声明修改、恢复或重导出变化后，引用组件会重新编译。

- fix(web): 保留 data-* 完整表达式的原始值类型。

  编译模板与旧字符串模板的事件、组件事件、选择器和交叉观察器保留数字、布尔值、对象及数组，修复这些值被字符串化的问题；DOM 属性仍可按字符串查询，更新、移除和重新连接时读取保持正确。

  HTML 属性名按 DOM 的 ASCII 大小写规则归一，避免 `data-itemName` 与 `data-item-name` 串值；SVG/XML 保留大小写敏感语义。

  模拟器的交叉观察器回调同样保留 dataset 原始值类型，与事件和选择器读取保持一致。

- Updated dependencies:
  - @weapp-core/constants@0.5.0
  - @weapp-core/shared@3.4.0

## 1.1.0

### Minor Changes

- feat(automator): 完整吸收官方 miniprogram-automator 0.13.0 的公开协议、CDP、触摸字段和诊断能力。新增 `MiniProgram.send()`、共享连接的 `CDP()` 及可取消事件订阅；`changedTouches` 优先于保留的弃用别名 `changeTouches`，启动失败附带脱敏、有界的 CLI 输出。

  `Transport.close()`、`Connection.dispose()`、`MiniProgram.disconnect()` 与共享会话释放方法的返回值改为 `Promise<void>`，调用方应使用 `await` 确认关闭完成。断开立即拒绝未决 RPC，避免上游清理回归；并发清理共享结果，超时或释放失败保留资源归属及重试机会，同时保留业务错误与清理错误。

  headless 同步触摸传递、异步断开和已有真实语义的五个公开协议，CDP 与其他协议明确报告 `HEADLESS_PROTOCOL_UNSUPPORTED`。同步 IDE CLI、MCP、日志、doctor 与重连的等待边界及迁移文档。

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@vitejs/devtools, @vitejs/devtools-kit, eslint, happy-dom, sass, sass-embedded。命名 catalog 变更键：无。

- chore(deps): 升级兼容的 AI SDK、Vue 类型工具及构建依赖，同步脚手架依赖目录和应用模板。TypeScript 保持 6.0.3，截图比较算法及既有 Vite、Rolldown 兼容补丁保持原有契约。

  升级 pnpm、Bun 和 Rust JSON 序列化依赖，并迁移 repoctl 发布说明分类补丁；沿用上游已有的发布 PR 去重修复。

- chore(deps): 升级 Vue、React、Vitest、Rolldown、Oxc 与 AI SDK 等兼容依赖，同步应用、模板和脚手架 catalog。

  迁移 Rolldown 1.2.14 兼容补丁，并对齐 Rust Oxc 0.154.0；保留 Vite 8.3.4、DevTools/Kit 0.7.6、TypeScript 6.0.3 和截图比较语义，p-queue 更新至兼容的 9.3.5。

  默认 catalog 变更键：@icebreakers/eslint-config, @vue/compiler-core, @vue/compiler-dom, devframe, happy-dom, oxc-parser, postcss, react, rolldown, vue, weapp-tailwindcss, zod。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 刷新兼容范围内的运行时与构建依赖。

  升级 AI SDK、TanStack Vue Query、Rollup、weapp-tailwindcss 及其 engine；VS Code 扩展的打包检查脚本改用 adm-zip 自带类型的运行时包。p-queue 与 pixelmatch 保持兼容版本，TypeScript 不在本轮升级范围内。默认 catalog 变更键为 weapp-tailwindcss，命名 catalog 变更键为 weapp-tailwindcss-fixed（均升级至 5.6.3）。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @mpcore/vitest：devDependencies.vitest
  - @weapp-vite/glass-easel-web-adapter：devDependencies.vitest
  - @weapp-agent/cli：dependencies.@ai-sdk/anthropic、dependencies.@ai-sdk/openai、dependencies.@ai-sdk/openai-compatible、dependencies.ai
  - @weapp-vite/ast-native：devDependencies.vitest
  - @weapp-vite/eslint：devDependencies.vitest

- fix: 修复 JSX/TSX 模板热更新绕过注册能力检查、导致页面数据与实际渲染不一致的问题。共享模板、内联事件、计算绑定和动态岛注册语义变化时切换为完整重载，纯方法脚本更新继续保留状态；跨文件静态展开同时沿用当前构建的冻结源码，避免读取后续保存的内容。模拟器增加显式编译模板注册与提交能力，避免仅修改磁盘文件就被误判为宿主模板已更新。

  修复 Wevu、Tailwind CSS 与 TDesign 模板的 npm 文件筛选，保留组件入口实际引用的 `type.js`、配置状态管理和语言包等完整传递依赖，避免 classic 完整发布存在悬空模块依赖；零售模板与示例使用显式媒体组件入口，并检查产物路径完整；脚手架同步提供修正后的模板。

  React 静态模板和 dynamic 模板更新目前均缺少经真实微信宿主验证的状态保留能力，统一按编译结果明确切换为 classic；解析错误与编译错误继续报告。请求的 HMR 模式配置保持原值，后续修改沿用本次开发会话的 classic 决策。

  React 自动渲染选择仅对编译器明确声明不支持的合法结构退回 dynamic；语法、内部编译和原生 bridge 错误保持失败并保留上一份完整模板，不再被包装成成功回退。

  原生 Vue 的 Patch 与 Noop 交付统一根据冻结源码判断模板和样式变化，避免 Tailwind 内容通知覆盖样式分类后继续发布旧 CSS；纯脚本修改仍保留无需视觉快照编译的路径。

  classic 开发发布以完整产物内容更新 App 入口，让微信开发者工具自动完整重载，避免后续 TSX 混合模板和脚本保存出现新事件逻辑配旧模板；保持用户原有热重载开关，stateful 支持的更新继续保留状态。

- feat(test): 完善组件测试与稳定语义快照

  支持递归子组件替身、保留实例状态的属性和数据更新、独立卸载与显式事件订阅；修复 `within()` 查询快照过期，并提供稳定语义树快照及 Vitest 自动注册。修复渲染或卸载异常导致更新完成回调丢失、测试操作一直等待的问题，并确保异常清理仍释放测试订阅。

- fix(simulator): 修复 headless 原生控件的渲染与默认提交能力

  - Node/browser 共用原生 form submit 默认动作，保留按钮禁用、catch 路径、组件/插槽归属、折叠宿主事件与异步结果边界；具名原生字段从当前渲染绑定收集，picker 数组不再依赖字符串反推。
  - 后续原生监听器同步失败时仍收尾已启动的异步处理；多个失败通过带原始 cause 的 AggregateError 保留，不遗留未处理的 Promise 拒绝。
  - WXML 保留 XML 节点结构，避免 HTML 解析规则丢弃嵌套表单。
  - rich-text 的结构化节点和 HTML 字符串生成可观察的惰性渲染内容，支持替换与清空，不执行 WXML、事件或伪造的模拟器元数据。
  - 浏览器预览阻止富文本链接和 HTML 表单的额外默认导航，保留模拟器自己的 tap/submit 分发；冷启动浏览器验证提前发现依赖，避免测试中途重新优化和重载。
  - 新增独立的 `@weapp-core/shared/rich-text` 安全树子入口，迁移 Web 现有规则供模拟器共同使用，根入口不加载 HTML 解析器。

  此变更不补齐未绑定输入状态、自定义 form-field 值导出、reset 或真实 formId 上报；headless 与浏览器验证不替代微信 IDE、真机验收。

- fix(simulator): 修正路由动画完成事件的载荷和公开类型，不再提供真实微信运行时未包含的 `renderer` 字段。渲染引擎继续通过路由接受事件观测，使 headless 与浏览器测试能发现误用路由完成事件读取渲染引擎的问题。

- perf(simulator): 组件渲染按当前节点需要的别名解析路径，避免反复探测全部组件声明；组件及模块候选改用产物来源的存在性接口，避免重复读取 JavaScript 全文。文件系统存在性判断跟随符号链接并排除目录，保留相对目录和 npm 目录模块的 index 入口解析；配置和实际模块执行继续读取当前源码，保留组件状态与模块加载行为。

- fix(simulator): 修复 WXML include 内容未参与渲染的问题，支持相对路径、嵌套引用、组件绑定和修改恢复，并检查循环引用。新增显式 reloadPageDefinition 接口，按页面入口的源码字节更新已加载定义，保留 App 和共享依赖缓存，失败时恢复模块缓存与注册表；普通导航继续使用原有缓存。

- fix(simulator): 对齐微信原生组件的属性和数据共享语义，未声明的宿主属性不再进入组件实例，同值的自身属性写入只通知数据监听器，避免 scoped-slot 挂载期间重复进入属性监听器导致绑定丢失。

- fix(simulator): 修复模拟器无法加载压缩、多行及同一行多个声明的 ESM 产物问题。Node 与浏览器共用 AST 模块转换，保留导入及再导出的动态绑定、局部作用域和默认函数提升；CommonJS 产物保持原样执行，不支持的异步模块语法明确报错。

- Updated dependencies:
  - @weapp-core/constants@0.4.0
  - @weapp-core/shared@3.3.0

## 1.0.0

### Major Changes

- feat(engines)!: 将框架及编译依赖链的 Node.js 支持范围对齐为 `^22.18.0 || ^24.11.0 || >=26.0.0`，不再承诺 Node 20、23、25 或低于最低补丁版本的环境。CLI 在加载构建依赖前读取发布包声明并明确拒绝不支持的运行时；发布消费检查覆盖三系统最低版本和当前支持的 LTS 补丁版本。已有项目请先升级 Node.js；脚手架自身仍要求 Node 22.22.2、24.15.0 或 26 及以上版本，不降低其依赖所需版本。

### Minor Changes

- feat(vite): 提供 `weapp-vite/vite` 标准插件，使独立 `wv`、普通 Vite 和 Vite+ 共用小程序编译能力与宿主生命周期。

  - 支持微信原生、Wevu Vue 与 React 构建，开放实验性 classic 和微信 stateful 开发模式；纯 Web 目标复用宿主原生流程，不额外加载小程序引擎或第二份配置。
  - 对齐六平台单目标原生与 Vue 构建、classic 开发及生产 watch；支持微信独立分包、插件双产物、worker 和组件库。子构建复用已加载配置与用户插件；stateful 仍为微信实验能力，Web/小程序混合宿主不开放。
  - `vite build --watch` / `vp build --watch` 保留完整产物，支持页面与分包增删、依赖更新、错误恢复及写出后关闭。组件库支持原生/Vue 组件、入口重命名、内存构建和声明文件发布。
  - 独立 CLI 与标准插件共用隔离编译会话及路由宏上下文，stateful 快照复用本轮配置。关闭或构建失败会等待配置、编译、npm、worker 及替换会话结束并释放自有资源，保留原始错误。
  - mpcore worker 补齐消息通信、独立模块缓存和终止能力，保持 Node、浏览器及小程序场景一致。

### Patch Changes

- fix(mpcore): 对齐 mpcore Node/浏览器模拟器的原生生命周期、插槽和导航行为，并完善独立测试产物及会话释放。

  - Component 页面同时声明顶层生命周期和 pageLifetimes 时不再重复回调；双向派发页面事件。`navigateTo` 的 success/complete 等待目标 ready 与渲染提交后执行。
  - 插槽投影保留事件，attached 同步事件沿承载者传播；`selectOwnerComponent()` 遵循 `wx://component-export`，测试桥仍可访问原始实例。
  - 声明生命周期独立于可见投影：初始关闭的默认/具名插槽仍创建有效子组件，关闭不卸载、删除声明才释放；转发复用声明，循环按宿主归一化的有效 key 保持实例身份并无损编码 UTF-16 地址。
  - 对齐私有模板构造、created、初始 observer 和 attached 的顺序；隐藏声明可查询但不进入组合可见树或被就绪探针误报为正尺寸节点。
  - 挂载期间父级写入、条件插入与 observer 重入会同步最新有效属性，避免旧遍历覆盖兄弟节点。created 中 setData 后仍保留私有子树构造/属性交付边界；卸载写入不引发重入循环，事务刷新改为迭代避免兄弟 attached 写入累积调用栈。
  - WXML 插值前移除标签间静态换行缩进，保留绑定表达式生成的显式空格，Node/browser 行为一致。
  - headless 会话提供同步幂等 `disconnect()`，释放所属 runtime，包括启动取消后迟到的资源，保留其他项目；外部 automator bridge 登记会话供 CLI 安全复用。

- fix(web): 修复 Web 原生/Wevu 应用的样式、事件与宿主实例桥接，并保持对应 simulator 事件语义一致。

  - Vue 与原生 App 入口共享应用样式状态，按页面/组件隔离选项处理主题继承和局部覆盖；支持外部与内联样式热更新、移除及重新添加而不重置页面状态。避免选择器权重漂移和样式拼接破坏合法 `@import`。
  - 分离组件自定义事件与同名原生事件，避免一次点击重复回调；保留名称、载荷、冒泡、捕获和手势别名，legacy 模板保留节点时正确复用或替换监听器。
  - 分离 props 输入和 setup 方法，保留同名 Boolean 属性；完整方法快照支持替换与移除，调用时读取最新 runtime 和原生 receiver，setup 方法优先于静态方法，普通实例显式赋值、访问器和不可配置属性保持原边界。
  - 修复嵌套对象、数组和同引用整值提交后的深层输入投影；simulator Node/browser 共用声明树事件路径，保持普通祖先、组件边界、catch、源宿主目标及重渲染监听实例归属。
  - canvas 仅在对应尺寸属性真正变化时调整位图，普通属性同步、重复尺寸或重新挂载不再清空绘图，保留绘图 API 直接设置的尺寸。

- chore(deps): 合并本轮 catalog、生产依赖和构建工具链升级，联动所有受影响可发布包及脚手架，保持现有公开 peer 范围和各包声明的最低运行环境。

  - 同步 Vite、Rolldown、Babel、Oxc、Devframe、Sass、Tailwind 引擎、AI/MCP SDK、CLI 依赖及工作区锁文件；脚手架模板 catalog、React SWC 和生成 AI 指引随构建基线更新。
  - Rust Oxc/N-API 适配新版解析结果与箭头函数 AST，保留批量分析、嵌套函数边界及可选 native 回退。
  - 对齐 React 19.3 / reconciler 0.34 所需异步提交 hook，修复 `startTransition` 因缺失宿主方法而失败。
  - 适配新版 Vite 样式客户端，防止 DOM 客户端进入小程序 stateful HMR 产物；迁移 Vite/Rolldown 生命周期补丁并接入上游 macOS 原生 watch 修复，减少连续保存和拓扑更新丢失事件。
  - 适配上游 stateful ESM 图及内联 helper，在原生输出 hook 保留宿主 CommonJS 格式、sourcemap 和完整 runtime 契约。
  - 更新 uview-plus 与兼容矩阵，保留 `u-flex` / `up-flex` 自动导入、组件交互及 `u-video` 覆盖；条码 nextTick 补丁因上游已修复而移除。
  - 更新 repoctl 并移除上游已实现的发布补丁，保留 catalog 消费者、共享 constants 依赖和固定版本组的联动发布。

- Updated dependencies:
  - @weapp-core/constants@0.3.1

## 0.7.0

### Minor Changes

- 为 `wevu/router` 增加显式启用的会话内滚动恢复：支持 WebView 页面、WebView/Skyline `scroll-view` 和自定义快照，默认按包含 query 的 `fullPath` 与容器 `id` 隔离位置。自动模式只在新建页面的路由、就绪与宿主提交完成后恢复，不覆盖原生返回页或保留 tab 的位置；异步业务内容可手动恢复，并通过活动性检查与清理 API 避免迟到写入。

  编译器识别页面滚动适配器并启用所需页面事件；Web 与 headless 宿主补充带路由事件标识的阶段通知及共享能力契约，协调已有页面滚动恢复的执行权。重复切换当前唯一 tab 保持无操作，不新增历史项、制造路由事件或覆盖滚动快照。页面滚动观察器保留原有业务 hook 的优先级；宿主已发送实际滚动事件时，不再额外合成 API 通知或误通知导航后的页面。模拟器等待实际 renderer 提交，在支持的显式尺寸范围内裁剪滚动位置，并统一预览与测试节点的原生点击传播；途中销毁或重建组件不改变本次交互的原始归属。工作台替换项目时关闭旧会话，阻止旧提交确认新预览；初始化或导入失败时保留当前可用预览。

  修正 `Component` 页面滚动方法的原生注册，确保真实页面滚动进入观察器；对原生同路径 `reLaunch` 的空完成 ID，按已确认新页面的宿主身份严格关联，不接受迟到的旧页面通知。

  同步滚动恢复的接入示例、公开类型、SDK/渲染器边界和会话清理说明，并联动更新脚手架。快照只保留在当前运行会话的内存中，不跨冷启动持久化。

### Patch Changes

- 修复微信状态保持开发中静态资源变更触发 IDE 整页重编译、丢失页面状态的问题。开发会话临时接管输出资源的监听，资源仍由原生构建写出并可在运行时读取最新内容，关闭会话及下次构建前恢复用户配置。JSON 声明的图标等资源仍保留在 IDE 原生索引中，避免 tabBar 启动校验误报文件缺失。自定义配置目录之外的独立构建仍正常运行，不写入越界监听规则。同时为 headless 模拟器补齐包内静态资源的实时读取，覆盖新增、编辑、删除和恢复场景。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：dependencies.glass-easel-template-compiler
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/eslint：devDependencies.@typescript-eslint/parser
  - @weapp-vite/mcp：dependencies.@modelcontextprotocol/server、devDependencies.@modelcontextprotocol/client
  - @weapp-vite/tailwindcss：dependencies.@weapp-tailwindcss/engine
  - weapp-ide-cli：dependencies.@modelcontextprotocol/server
  - weapp-vite：dependencies.@weapp-tailwindcss/engine
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 修复模拟器同步执行 wx 导航导致新页面误继承 HMR 旧状态的问题。正常导航现在捕获提交时的选项与回调，通过后续宿主任务执行；测试桥等待成功或失败回调再返回，并在关闭会话时拒绝未完成的导航等待。与真实微信 DevTools 的异步导航边界保持一致，同时保留冷启动导航顺序和共享 store 状态，工作台选中范围跟随实际页面切换。

  修复关闭会话时生命周期回调抛错导致剩余组件、关联状态与待完成导航未被清理的问题；关闭操作完成清理后仍抛出原始错误，普通导航继续保留原有失败边界。

- 提供实验性的 HMR 批次协作内核与 Tailwind 编译控制器，供小程序构建宿主复用。保留宿主自身的监听、模块图、原生写出和运行时确认协议；weapp-vite 的现有 HMR、tailwindcss 配置与 prepareHmr 类型保持兼容。

  模拟器销毁运行时后取消延迟 Promise 回调新提交的计时任务，避免 React/Taro 卸载期间产生跨会话异步异常；外部页面和节点句柄仍严格失效。

- 修复父子组件共享对象属性引用导致深层更新无法刷新递归组件的问题，保持 Node、浏览器 simulator 与真实微信运行时的属性传递行为一致。

- 新增统一的 `weapp.wxml.remove` 最终模板清理入口，支持精确及通配符属性规则、标签限定属性、显式整节点删除和普通注释清理。原生模板、Vue SFC、组件与分包使用同一清理阶段，并保护平台指令、事件及框架运行时元数据；不安全的结构删除提供文件位置诊断。

  新增函数式 `weapp.wxml.transform`，支持同步、异步和顺序函数数组，并提供精确编辑最终标签及属性的 `ctx.edit` 工具。转换先于 `remove` 执行，通过显式外部依赖登记支持完整模板热重建，保留关键运行时元数据保护及 bundler 输出流程。

  关闭状态保持 HMR 时等待正在执行的配置重启，避免关闭返回后仍写入模板产物。

  新增函数式 `weapp.wxml.validate`，支持异步规则数组、只读遍历和带位置诊断。在输出插件处理后、HMR 比较及发布前校验最终模板，汇总错误阻止本轮输出；转换与校验共用外部依赖监听并分别登记，支持规则文件删除恢复及分包校验失败后的重试，避免失败时提前推进主包输出缓存。独立分包在配置合并后强制使用一次性内存构建，防止继承开发态 watcher 后绕过主包校验提前写盘。

  同步修正 simulator 对 WXML 属性转义和模板插值边界的解析，使转换后包含引号、反斜杠和字面量模板定界符的属性与微信开发者工具表现一致。

  清理器分别处理微信现行 WXML 双层转义与其他平台的 XML 属性边界，保护下划线或数字开头的自定义事件、原生插槽别名及类名/样式绑定。通配符采用有界匹配，避免重复星号触发正则回溯；纯注释清理复用词法边界而不分配清理用的元素树，也不重复执行平台归一化。

  WebView glass-easel 专项适配延期，等待官方正式支持后再实现；依赖最新 nightly 的实验配置不纳入本次支持和验收范围。

  Vue 编译器新增 `preserveComments` 选项，让构建工具在最终输出阶段统一决定注释清理。独立调用编译器的默认注释行为不变。

  兼容说明：保留 `weapp.wxml.removeComment` 和 `weapp.vue.template.removeComments` 的公开类型并标记为弃用，延续原先未接入编译流程的行为；它们不作为新配置的别名，也不影响 `weapp.wxml.remove`。注释清理请使用 `weapp.wxml.remove.comment`。未配置 `remove` 时维持历史普通注释清理，不新增属性或节点删除；`remove: true` 不隐含生产环境限制。本次新增能力按 minor 发布。

  增强函数式 WXML 子树编辑：支持直接子节点 `children`、异步后代遍历 `walk` 与当前遍历的 `skipChildren`。所有访问共享编辑状态，删除父节点立即使后代句柄失效；最终校验同步支持只读子节点结构检查。

  优化模板处理的构建成本：外部依赖采用增量引用计数，连续失败合并恢复依赖，成功或关闭后释放失效记录；没有依赖时不保留空登记表。编辑句柄、只读父节点、属性记录与源码位置按需创建，跳过子树不再初始化全部后代，并保持异步遍历和保护语义。

  simulator 对无需反斜杠解码的普通属性直接使用 tokenizer，只有转义属性进入占位恢复流程；不含 WXS 和转义属性时省去额外的全树恢复遍历。

  独立分包的一次性内存构建将源码依赖交由主构建监听，保持连续源码热更新与最终校验、统一发布一致，避免关闭子 watcher 后漏更新。

  降低普通 WXS 模板恢复阶段的逐节点开销，保持转义属性和内联脚本的解析语义。

  classic HMR 更新已有独立分包源码时，仅失效受影响的分包及共享入口，不再把无关主包入口全部标脏；仍由主构建校验并统一发布，保留失败后的产物和恢复重试。

  修复性能验收发现的 Vue App 附属 JSON 热更新遗漏：加载入口时将本轮解析出的 sitemap/theme 路径交给模块图，连续编辑和恢复均重新发布；配置改换路径后移除旧 JSON 依赖，避免沿用过期扫描记录。

- 新增 json-render 的 Wevu 小程序适配包，提供组件目录、状态绑定、动作调度、事务化流式更新和可通过泛型组件扩展的递归 SFC。修复 lib 模式递归引用 SFC 时的重复组件注册，以及 simulator 未继承父级泛型映射的问题，使自定义业务节点及事件转发与真实微信运行时一致。

- Updated dependencies:
  - @weapp-core/constants@0.3.0

## 0.6.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- Updated dependencies:
  - @weapp-core/constants@0.2.7

## 0.6.2

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：tsx, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：oxc-parser。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/glass-easel-web-adapter：devDependencies.tsx

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/eslint：devDependencies.@typescript-eslint/parser

- 新增职责独立的 `definePage({ name, meta })` 路由编译宏及 `wevu/router/auto-routes` 纯数据入口。路由声明要求应用内唯一的非空静态 `name`，可选 `meta` 必须是有限静态 JSON 对象；未声明该宏的页面保持未命名。该能力复用现有页面发现、分包、scope、缓存和更新链路生成稳定名称、最终路径及元信息，不恢复已移除的同名页面注册能力，也不解析 `PageMeta.route`；旧名 `definePageRoute` 不提供兼容别名。旧协议的持久化命名记录会随缓存 schema 自动失效并重新扫描，无需手动清理。

  生成声明按路由名称关联并结构化拓宽 `meta`，贯穿导航、守卫、当前路由和动态记录类型，同时保留未命名页面及无生成映射项目的兼容行为。支持小程序和现有 Web 构建目标；路由 `meta.title` 与 `meta.layout` 只是业务数据，不会改变宿主标题或页面 layout。页面元信息与布局继续由 `definePageMeta` 负责，宿主 JSON 由 `definePageJson` 负责，组件选项由 `defineOptions` 负责。

  支持全局无导入 `definePage`，以及从 `wevu/router` 导入（含别名）的宏调用，并正确处理绑定、遮蔽和支持路径中的源位置映射。宏在编译期移除，不提供运行时注册或兜底函数。自动导入声明为 Volar 和 vue-tsc 提供参数补全与类型诊断；公共路由声明类型独立于编译器 AST 依赖。外部 SFC 脚本、alias 和包导出继续保留相对模块引用。既有 `definePageMeta` 的 `layout`（包括 Vue SFC 的动态 `layout.props` 值）和其他字段保持原语义，不会进入路由 `meta`；模板表达式仍交给平台编译链路处理。仅修改路由元信息时同步更新原生增量产物与生成类型，并保留 JSON 元信息的自有键。

  自动路由关闭时清理过期声明与缓存，并串行发布并发刷新结果，避免旧产物覆盖新版本。Web 开发模式在路由元信息或页面拓扑变化时重新加载应用入口，确保活动 Router 使用新快照；Web 扫描完成后原子发布状态，刷新期间和失败后保留完整的上一份虚拟模块。页面新增和删除在 Vite 结构性 HMR 前完成扫描，并在快照发布时同步失效 Web 入口、路由模块及扫描拥有的脚本、模板和 SFC 合成样式，避免入口引用已删除页面、模板保留已删除布局、脚本遗漏新增模板和样式或 SFC 样式缓存滞留。修复 Web 页面未保留原生 `options` 查询参数导致重定向后活动页面状态丢失的问题。

- Updated dependencies:
  - @weapp-core/constants@0.2.6

## 0.6.1

### Patch Changes

- 升级 weapp-tailwindcss 至 5.5.6，同步工作区默认依赖、固定版本回归环境及脚手架模板映射，使新建项目与仓库验证使用一致的 Tailwind 集成版本。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, eslint, lru-cache。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - weapp-vite：dependencies.@babel/preset-env
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 修复模拟器冷启动时的导航调度，使 App 首次入口页面先完成真实宿主生命周期，再执行 `onLaunch` 中排队的重定向，并保持回调顺序与后续导航一致。

- 修复模拟器未向小程序脚本提供 app.json 宿主 tabBar 配置的问题，使未显式传入 tabBarEntries 的 wevu 路由可以识别 tabBar 页面。

- Updated dependencies:
  - @weapp-core/constants@0.2.5

## 0.6.0

### Minor Changes

- 为请求 mock 补充分块、响应头监听和取消契约，支持显式配置分块及连接失败，保持默认无网络访问。enableChunked 模式按真实微信 DevTools 观测通过分块回调交付数据，成功回调的 data 为空字符串；补齐 RequestTask 监听与解绑类型。

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- 修复 `v-for` 解构默认值与对象剩余属性的降级语义，并让模拟器事件与 selector dataset 保留整段绑定表达式的值类型，确保模板插值、事件参数和真实运行时一致，同时对无法等价转换的模式输出源码定位诊断。数字循环在应用默认值前保留原有数值项，避免将正常循环项错误替换为默认值。

- 修复原生组件选择器未应用 wx://component-export 导出行为的问题，并支持模板 import 省略 .wxml 后缀，使 headless 与浏览器模拟器对齐微信开发者工具的行为。

- 修复微信向未挂载的初始条件分支发送 ready 时误触发 Vue 补挂载的问题，并补齐模拟器对初始分支创建、替换和 ready 顺序的兼容。

- Updated dependencies:
  - @weapp-core/constants@0.2.4

## 0.5.1

### Patch Changes

- 修复模拟器首次启动时 App 生命周期内的导航被初始页面覆盖的问题，并对齐 headless、浏览器和测试启动入口。

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- 对齐真实微信运行时，自定义 tabBar 本身不触发页面 show、hide 和 resize 生命周期；保留主线已有的页面所有权、独立渲染和缓存实例机制。

- Updated dependencies:
  - @weapp-core/constants@0.2.3

## 0.5.0

### Minor Changes

- 新增独立的 `@wevu/query` 服务端状态管理包，提供类型关联查询键、共享请求与缓存、失效刷新、作用域隔离、mutation、分页查询，以及 Wevu 响应式和页面生命周期接入。应用前后台与网络状态通过显式微信宿主适配器驱动，不内置持久化或自动重试策略。

  为 simulator 增加应用显示/隐藏监听和显式测试控制，并支持在执行小程序入口前等待 `configureSession` 配置完成。查询回归通过仅限指定回环源与查询路径的测试传输访问真实 HTTP 服务，默认 request mock 和 strict mock 策略保持不变。

  应用事件分发对齐真实微信开发者工具：保留同一监听器的重复注册，按事件快照处理派发期间的增删，取消监听时移除全部同引用注册；冷启动保持 App 显示钩子先执行，后续恢复与隐藏则先执行 wx 监听器。

  自定义 `HeadlessWxDriver` 实现需要补齐 `onAppShow`、`offAppShow`、`onAppHide`、`offAppHide` 四个方法；内置 Node 与 browser driver 已同步迁移。

  Web runtime 同步支持 `wx.onAppShow`、`wx.offAppShow`、`wx.onAppHide`、`wx.offAppHide`，保持相同的监听快照、重复注册与回调顺序。浏览器隐藏事件向 wx 监听器与 App 钩子传递同一份 `{ reason: 3 }`，表示无法区分微信退出来源的“其他”原因；同时修正公开类型入口，使其指向实际生成的 `.d.mts` 声明文件。

### Patch Changes

- 修复页面与组件处理器更新后，预览点击和自定义事件派发丢失实例上下文的问题。渲染作用域始终读取当前方法并绑定对应实例，使混合脚本、模板和样式更新后的交互继续保留页面状态。

- 重构 Wevu 可选运行时能力的安装边界：编译产物会按模板元数据和应用选项显式安装所需能力，未使用 patch、模板 ref、内联事件、高频告警、作用域插槽或 layout 的小程序不再携带对应实现；公开 `wevu` 入口继续保留原有动态配置行为。

  能力分析沿用配置初始化表达式所属的词法作用域，不再被调用位置的同名局部变量误导；提取后的作用域插槽组件也会依据自身 layout host 元数据安装 layout 能力。

  按需 patch 与 diff 共用宿主提交跟踪，保证 setData 派发期间新增的 computed 变更不会丢失；清空模板 ref 绑定时会使旧异步查询失效，避免实例 `$nextTick` 读到已移除的引用。

- 补齐组件实例的关系节点查询与作用域选择器查询，支持双向组件关系的建立和解除，并让 Node 与浏览器容器中的嵌套原生组件复用同一套关系状态。修复 TDesign 等组件调用 `getRelationNodes` 和 `createSelectorQuery` 时出现的方法缺失错误。

- 修复浏览器模拟器在同步加载依赖后无法读取新增全局变量、已有全局更新仍使用旧值的问题。模块现在共享会话内的动态全局作用域，同时保留 CommonJS 参数和局部声明的遮蔽规则，并避免跨会话异步更新污染浏览器全局对象。

- 对齐微信开发者工具的 WXML 文本插值行为：原始 null 值显示为 "null"，在首次渲染和后续更新中保持一致；保留未定义绑定的空文本和现有属性处理。

- 保留组件渲染宿主的 ID、类名和绑定属性，使 headless 测试能查询真实组件边界及内部节点；同步 browser 渲染器，并支持通用组件和组件标签选择器。

  修复 slot 投影绕过条件分支选择的问题，确保关闭后重新打开的默认和具名 slot 反映最新父级状态。

  支持页面及组件的 WXML 模板导入，保持导入文件的私有依赖作用域；防止 Component 页面配置覆盖宿主保存的导航参数。

  支持独立作用域的 WXS 外部与内联模块、对象 WXML 循环和普通属性选择器，使平台标签、API 执行结果和导航链接的渲染与真实微信 IDE 保持一致。

  新增启动前 session 订阅钩子，便于完整采集 App 和首屏初始化日志；启动失败时自动释放 session。

  渲染时仅卸载当前页面消失的组件，保留隐藏 tab 和导航栈页面的组件实例，使返回页面后的状态与 show/hide 生命周期连续。

  补齐测试 page handle 的 setData 接口和原生组件的 __data__ 描述符，使状态更新及第三方组件 template ref 的检查可在两种 provider 中复用。

- 为测试页面提供只读的 `pageId`，重新查询同一页面时保持稳定，同路由重新创建页面时生成独立身份，防止验收工具把旧页面的渲染结果归入新页面。

- 对齐微信运行时省略 `App()` 时的默认空应用行为，保留入口异常与显式注册语义；补齐同步 `wx.getLogManager()`，将显式日志接入 Node 和浏览器模拟器的诊断通道。

  支持自定义 tabbar 作为页面布局之外的独立组件根节点，通过 `Page.getTabBar()` 访问实例，并为自动化补齐跨根节点 XPath 查询，保持普通 CSS 查询限定在页面内。

  对齐页面 ready 生命周期调度，将 onReady 与 onRouteDone 延后到后续宿主任务，让 onLoad/onShow 发起的微任务先完成；初始导航期间已被卸载的页面不再补发 ready 回调。

- 对齐微信开发者工具的组件注册校验：拒绝未经 `Behavior()` 构造的行为对象，避免构建占位符被 headless 静默忽略而产生错误的验收通过结果。保留合法嵌套行为与内置行为字符串的现有语义。

- 修复 headless 测试启动器提前以空路径触发 App 生命周期的问题，改为使用实际首屏入口启动。普通启动的 referrerInfo 与微信一致保留空对象，并修复 Node 与浏览器模拟器启动快照丢失 scene、来源字段和同步查询时补入不存在字段的问题。

- 修复组件 `triggerEvent` 错误继承内部原生按钮 `target` 的问题。自定义事件的 `target` 与 `currentTarget` 使用组件宿主的 id 和 dataset，转发的原生事件保留在 detail 中，恢复 TDesign 弹窗取消与确认等依赖宿主 dataset 的交互。

- 修复使用 Component 注册的页面挂载晚于后代组件的问题，在页面 onLoad 前独立执行页面自身的 created 与 attached，使子组件首次挂载即可读取页面上下文，并保留原生 Page 的组件生命周期顺序。

- 修复组件通过 setData 打开弹窗时仅数据变化、界面未显示的问题。同步声明属性与 data，执行字符串方法形式的属性 observer，并按顺序调用 Behavior 和组件生命周期。保留组件自身更新的属性，避免无关父级渲染将其重置，保持 Node 与浏览器模拟器行为一致。

- 使用完整 CSS 选择器解析与查询引擎，修复属性子串、带空格属性值、组合选择器和重复匹配，并保留小程序组件别名查询。无效查询明确报错，避免误判为节点不存在。

  修复循环展开与组件渲染后父节点仍指向原始模板的问题，让动态 ID 的祖先、直接子节点和相邻兄弟选择器按实际渲染树匹配。自动化原生交互事件补齐随宿主时钟变化的 timeStamp，同时保持未提供 detail 时的原生事件形态。

- 修复 headless 页面和原生节点查询跨入子组件内部的问题，按节点声明作用域对齐微信开发者工具的普通插槽与 generic 插槽查询边界。

  对齐真实 IDE 的组件属性初始化与 observer 顺序：created 阶段保留默认值，初始属性整体注入后先运行数据 observer、再按声明顺序运行属性 observer，兄弟组件完成初始化后统一 attached，避免 scoped slot 的派生数据缺失。

- 修复测试桥接 evaluate 无法读取应用全局状态的问题，统一使用当前小程序上下文，并随会话关闭清理测试函数创建的定时任务。

- 对齐真实微信 IDE 中 Page 与 Component 实例的 `properties` 数据视图，使自身 data 与 setData 新增或修改的字段可被读取，同时保留组件未声明宿主属性和模板 data 的隔离，以及父级声明属性与 observer 的同步行为。

- 修复原生组件将未声明属性和父页面同名数据误渲染为组件数据的问题。仅声明属性参与组件数据初始化与更新，同时保留原始属性读取和父作用域插槽渲染。

- 修复模拟器无法加载小程序组件包内 npm 依赖的问题。Node 与浏览器共用产物目录解析规则，优先查找组件包嵌套的 miniprogram_npm，再逐级查找到小程序根目录，支持作用域包和子路径，同时避免回退宿主 node_modules 或越过产物边界。

  usingComponents 中的裸包路径也使用上述解析规则，并保留显式相对路径；浏览器组件的配置、脚本和模板统一按小程序产物根目录读取。

- 对齐微信 IDE 页面方法调用的栈顶约束：禁用降级时拒绝调用被覆盖的页面；显式 AppService 模式继续访问页面栈中保留的原页面实例，支持等待该页面发起的异步操作，避免误调用同路由的新页面。

- 修复页面异步生命周期或请求回调调用 setData 后，模拟器界面仍显示旧状态的问题。页面更新复用现有渲染队列，完成渲染后再执行 setData 回调，并同步通知浏览器工作台刷新。

- 为浏览器页面渲染提供真实 WXSS 依赖解析，按层叠顺序加载全局、页面及递归本地导入样式，也支持页面内联全局样式快照的连续更新和仅样式更新，保留页面自有样式优先级及页面、App 和交互状态。支持 Component 页面的 `page-*` 选项关闭隐式全局样式，按最终页面 JSON 优先于 JS 定义的规则解析隔离配置，并明确报告缺失、循环及不支持的导入；Web 预览使用解析结果，避免示例皮肤遮盖页面样式。

- 修复模拟器测试协议将插件内部路由直接作为页面路径返回的问题。页面 handle、页面栈和快照中的插件路径现在对齐微信开发者工具的 `__plugin__/提供方/页面路径`，等待页面时支持该协议路径，并保留 runtime 内部路由及原有插件导航地址语义。

- 修复 headless 测试导航未消费宿主 fail 回调的问题，保留原始错误原因，避免导航失败后返回旧页面或仅报告空页面。

- 修复无类型限制的原生组件属性将显式传入的 `null` 错误替换为默认值的问题，并在 WXML 动态属性绑定结果为 `undefined` 时按真实微信 IDE 传入 `null`。首次渲染与后续父组件更新保持一致，省略属性、有类型限制属性及直接实例 API 的现有默认值规则保持不变。

- Updated dependencies:
  - @weapp-core/constants@0.2.2

## 0.4.3

### Patch Changes

- 收敛小程序运行时兼容边界：React static bindings 不再依赖 `Object.fromEntries`，simulator 补齐 `toolInfo()`、隔离 headless evaluator 的 Node/浏览器宿主全局，并对齐微信开发者工具的 `switchTab` 成功回调与页面栈提交顺序，Wevu 页面路由状态可通过 setup instance bridge 正确识别当前原生页面；同时隔离 stateful HMR snapshot 的产物缓存，确保重复文件事件下样式更新仍由最新 snapshot 正确提交。

## 0.4.2

### Patch Changes

- 修复 Wevu 首屏异步导航对宿主 `queueMicrotask` 和现代内建的隐式依赖，收紧 headless simulator 的 AppService 全局边界，并新增仅作用于小程序运行时代码的 ESLint API 门禁、模板配置与真实 DevTools 验证规范。

## 0.4.1

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.2.1

## 0.4.0

### Minor Changes

- 完善 glass-easel 全链路兼容：补齐宿主 JSON schema 与显式启用配置，统一 WXML 序列化和旧指令归一化，新增 `wv analyze --glass-easel-check` 稳定诊断，并扩展组件泛型、插件产物与 DevTools/headless 插件运行时回归。WebView glass-easel 保持为基础库 `3.8.12` 以上由用户主动开启的兼容方案，脚手架不默认启用。

### Patch Changes

- 修复 Wevu 模板中 `v-for` 使用嵌套或复杂 `:key` 表达式时被截断的问题。编译器现在会自动生成带内部基础类型 key 的列表投影，覆盖父子多层、兄弟、对象映射、解构循环和基础类型列表，并在用户数据占用 `__wv_key_*` / `__wv_value_*` 保留字段时输出明确诊断。mpcore 同步按循环作用域解析自定义组件事件的动态 dataset，保持 headless 与真实宿主语义一致。

## 0.3.4

### Patch Changes

- 同步共享常量依赖版本，确保相关公开包可以与 Wevu 样式运行时能力一起发布。

- 新增可脱离 Vite 使用的 `@weapp-vite/i18n` 运行时、编译器、原生 catalog 命令和微信构建 npm 入口。运行时统一采用 `createI18n()` 工厂实例和 `i18n.global`，通过 `i18n.behavior` 接入组件、通过 `i18n.page()` 适配传统 Page，并移除未发布的旧 singleton 入口；weapp-vite 同时提供 locale JSON 扫描校验、简单占位符预编译、WXS 模板改写、HMR，以及主包、普通分包和独立分包的资产与实例边界。

- Updated dependencies:
  - @weapp-core/constants@0.2.0

## 0.3.3

### Patch Changes

- 修复 headless simulator 对入口页、ESM/CJS 模块、测试桥接事件与运行时状态的处理，并修复支付宝 SJS 顶层 CommonJS 导出转换，补充对应回归测试。

## 0.3.2

### Patch Changes

- 🐛 **修复 JSX/TSX 动态属性表达式中的字符串引号导致生成的 WXML 无法编译、dynamic island 模板自递归被微信运行时截断、模拟器未展开 WXML template 调用，以及 `weapp-ide-cli --help` 被错误透传到微信 CLI 的问题。** [`952d280`](https://github.com/weapp-vite/weapp-vite/commit/952d2801c97c962448348acd92b8a57ecd151662) by @sonofmagic
- 📦 **Dependencies** [`e5a8f23`](https://github.com/weapp-vite/weapp-vite/commit/e5a8f23e9bdceadaaebc0c9d747303ba221b42b8)
  → `@weapp-core/constants@0.1.17`

## 0.3.1

### Patch Changes

- 📦 **Dependencies** [`b055929`](https://github.com/weapp-vite/weapp-vite/commit/b055929f8c18a2a9be800eff88f8f7806a9a4f46)
  → `@weapp-core/constants@0.1.16`

## 0.3.0

### Minor Changes

- ✨ **新增面向真实小程序编译产物的页面与组件测试基础设施，提供共享运行时内核、逻辑 WXML 查询与交互、严格宿主 mock、Vitest 隔离适配和 weapp-vite 程序化测试构建入口。** [#761](https://github.com/weapp-vite/weapp-vite/pull/761) by @sonofmagic

- ✨ **新增实验性的 uni-app Vue SFC 组件库兼容层与 `WotUiResolver()`，支持显式白名单依赖的条件编译、外部组件图、样式资源和双端注册，并补齐 Wot UI 2.2.0 全部 99 个公开组件在微信小程序、Web 与 headless 运行时所需的编译和运行时语义。外部组件产物使用微信允许的稳定目录名，避免组件文件因命中双下划线保留目录规则而被开发者工具忽略。** [#757](https://github.com/weapp-vite/weapp-vite/pull/757) by @sonofmagic

### Patch Changes

- 🐛 **新增 uview-plus 3.8.86 全组件解析器与三端兼容示例，并完善 uni-app SFC 的条件编译、sidecar、Web 子组件解析、样式预处理和 headless 宿主 API 兼容。** [#758](https://github.com/weapp-vite/weapp-vite/pull/758) by @sonofmagic

- 🐛 **修复真实微信开发者工具自动化中的会话复用、页面重启、日志收集与截图清理稳定性问题，避免 `forwardConsole` 重复连接现有会话，并降低完整 IDE E2E 在组件库和 GitHub issue 回归场景中的重复启动成本。** [#770](https://github.com/weapp-vite/weapp-vite/pull/770) by @sonofmagic

- 🐛 **新增微信普通分包原生动态导入模式，将符合条件的静态 `import()` 转换为 `require.async()`，同时修复异步 require 源码扩展名未改写的问题，并补齐模拟器兼容支持。** [#759](https://github.com/weapp-vite/weapp-vite/pull/759) by @sonofmagic
- 📦 **Dependencies** [`878073f`](https://github.com/weapp-vite/weapp-vite/commit/878073f8819a21f7e6baa96d13cf3f7e552d2158)
  → `@weapp-core/constants@0.1.15`

## 0.2.0

### Minor Changes

- ✨ **修复 stateful HMR 对脚本 sidecar 源文件的边界识别与更新传播，增强 mp core 模拟器的宿主 `wx` 调用、页面方法超时、路由元数据和页面生命周期栈语义，使真实微信开发者工具与 headless 测试在导航及运行时状态上保持一致。** [`86cfba7`](https://github.com/weapp-vite/weapp-vite/commit/86cfba7065ec5bd9915e9023edba3ad7f3a67bb1) by @sonofmagic

### Patch Changes

- 🐛 **支持在 headless 和浏览器模拟器中加载通过 `Component()` 注册的组件式页面，并修复 wevu 创建期 setup 同步状态被原生初始数据覆盖的问题。** [`b9be44a`](https://github.com/weapp-vite/weapp-vite/commit/b9be44a929932241af31cdb284ee6271c6ff8ac3) by @sonofmagic

## 0.1.4

### Patch Changes

- 🐛 **修复多个发布包在严格 TypeScript 校验下的类型问题，补齐 `tsd` 类型回归测试，并同步收敛 `wevu`、`@weapp-vite/mcp`、`@wevu/web-apis` 与 `create-weapp-vite` 的类型契约，减少后续重构时的类型回退风险。** [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75) by @sonofmagic

## 0.1.3

### Patch Changes

- 🐛 **继续补齐 `@mpcore/simulator` 的 loading 能力验证链路：为 `wx.showLoading` / `wx.hideLoading` 增加 demo、browser e2e 与 session/workbench 快照覆盖，让 Web 模拟器可以稳定观察 loading 显隐状态，并在类型测试中锁定对应 API 与快照契约。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 补齐 `wx.showShareMenu`、`wx.updateShareMenu`、`wx.hideShareMenu` 的 demo 与端到端验证链路。新增 component-lab fixture、headless 集成断言和 browser e2e 断言，确保 web 模拟器里的分享菜单状态快照可以被稳定触发、观察与回归验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.getFileInfo` 能力，支持读取临时文件与保存文件的稳定文件大小和摘要信息，并兼容 `md5`、`sha1` 两种摘要算法。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证文件摘要查询链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **补强了 `@mpcore/simulator` 对 `wx.createCanvasContext().drawImage(...)` 常见参数形态的覆盖，新增对 3 参数、5 参数与 9 参数调用形态的 headless runtime、browser runtime、类型契约与 Web demo 验证，方便在 Web 模拟器里稳定回归更接近微信小程序的图片绘制调用流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 路径能力，新增 `quadraticCurveTo`、`bezierCurveTo`、`arcTo`，并同步覆盖 headless runtime、browser runtime、类型契约与 Web demo 场景，方便在 Web 模拟器里验证更接近微信小程序的曲线路径调用流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.saveImageToPhotosAlbum` 能力，用于消费 `canvasToTempFilePath` 产生的临时文件，并在文件缺失时返回与小程序风格一致的失败信息。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证导出画布后的保存链路可验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.createVideoContext`、`createIntersectionObserver`、`createMediaQueryObserver`、`wx.createAnimation` 与 `wx.createCanvasContext` 的基础能力，在 headless/runtime/browser 三层统一支持按页面或组件作用域定位目标节点，并补齐常见上下文方法、初始可见性/尺寸匹配计算、动画队列导出、Canvas 绘制命令快照与事件回调派发。同时修复组件实例选择器把后代组件误判为当前选择结果的问题，确保 `selectComponent` / `selectAllComponents` 在单段选择器与后代选择器场景下都更接近微信小程序行为。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 文本布局能力，新增 `setTextAlign` 与 `setTextBaseline`，并把最终文本对齐状态同步暴露到 canvas snapshot 中，方便在 headless runtime、browser runtime 与 Web demo 中验证更接近微信小程序的文本绘制配置。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 canvas 导出链路，新增 `wx.canvasToTempFilePath` 支持：会把当前 canvas snapshot 导出到 headless 临时文件并返回 `tempFilePath`，同时覆盖 headless runtime、browser runtime、类型契约与 Web demo 场景，方便在 Web 模拟器里验证更接近微信小程序的绘制后导出流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **修复 `@mpcore/simulator` 在直接调用组件方法后触发 `triggerEvent` 时复用旧交互目标的问题。现在 browser runtime、headless runtime 与 Web demo bridge 在无显式事件上下文的直接组件方法调用下，都会回落到组件宿主节点作为事件目标，避免把上一次内部节点交互的 `target` 泄漏到新的组件事件里。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.chooseVideo` 能力，返回可预测的临时视频文件与基础元数据，并允许直接串联 `wx.saveVideoToPhotosAlbum` 做后续验证。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证视频选择与保存链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 路径填充规则能力，支持 `fill(rule)` 与 `clip(rule)` 透传 `evenodd` 等填充规则参数，并同步覆盖 headless runtime、browser runtime、类型契约与 Web demo 场景，方便在 Web 模拟器里验证更接近微信小程序的路径填充行为。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.chooseMessageFile` 能力，支持按稳定顺序返回可预测的临时消息文件结果，并允许与 `wx.getImageInfo`、`wx.getVideoInfo` 串联验证图片与视频附件场景。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证消息文件选择链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 补齐了更多 `wx.createCanvasContext` 的路径与变换能力，包括 `arc`、`rect`、`closePath`、`save`、`restore`、`translate`、`rotate`、`scale`，并同步更新了 headless runtime、browser runtime、类型声明与 browser e2e 覆盖，方便在 Web 模拟器里还原更接近微信小程序的 canvas 交互流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.setClipboardData` 与 `wx.getClipboardData` 能力，支持在 headless/browser runtime 中稳定读写剪贴板字符串，并把当前剪贴板内容暴露给 session/workbench 快照。同步补齐 demo fixture、单元测试、browser e2e 与类型测试覆盖，保证剪贴板交互链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 线条样式能力，新增 `setLineCap`、`setLineJoin`、`setMiterLimit`，并把最终样式状态同步暴露到 canvas snapshot 中，方便在 headless runtime、browser runtime 和 Web demo 里验证更接近微信小程序的描边行为。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.previewImage` 能力，并在 runtime 中暴露稳定的预览快照状态，便于 headless/browser 场景下验证当前预览图片与候选列表。同步补齐 demo fixture、单元测试、browser e2e 与类型测试覆盖，确保图片预览调用与调试桥快照保持一致。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.startPullDownRefresh` 能力，直接复用现有下拉刷新事件流与停止状态跟踪，让页面可以主动触发 `onPullDownRefresh` 并维持稳定的 `active/stopCalls` 快照结果。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证主动下拉刷新链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 虚线状态观察能力，在 canvas snapshot 中新增 `lineDashOffset`，让 `setLineDash(pattern, offset)` 的偏移配置也能在 headless runtime、browser runtime 与 Web demo 中被稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 绘制状态能力，新增 `clip`、`setGlobalAlpha`、`setLineDash`，并把最终透明度与虚线状态同步暴露到 canvas snapshot 中，方便在 headless runtime、browser runtime 与 Web demo 中验证更接近微信小程序的绘制流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **继续补齐 `@mpcore/simulator` 的 `wx.createCanvasContext` 文本与阴影能力，新增 `strokeText` 与 `setShadow`，并把最终阴影状态同步暴露到 canvas snapshot 中，方便在 headless runtime、browser runtime 与 Web demo 中验证更接近微信小程序的文本绘制流程。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.getVideoInfo` 能力，支持读取 `wx.chooseVideo` 与 `wx.chooseMedia` 生成的临时视频文件元数据，并返回稳定的时长、尺寸、码率、帧率与文件大小信息。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证视频元数据读取链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.chooseImage` 能力，返回可预测的临时图片文件与 `tempFilePaths` / `tempFiles` 结果，并让生成的图片元数据能够被 `wx.getImageInfo` 继续读取。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证图片选择与后续信息查询链路可稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.saveVideoToPhotosAlbum` 能力，允许基于 headless/browser runtime 中的临时文件完成视频保存调用，并在文件不存在时返回稳定的失败信息。同步补齐 demo fixture、单元测试、browser e2e 与类型测试覆盖，确保视频临时文件保存链路与图片保存能力保持一致。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.chooseMedia` 能力，支持按稳定顺序返回图片与视频混合的临时媒体文件结果，并允许与 `wx.getImageInfo`、`wx.saveVideoToPhotosAlbum` 串联验证。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证混合媒体选择链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.openDocument` 能力，支持校验临时文件与保存文件是否存在、推断或接收文档类型，并把最后一次打开的文档状态稳定暴露给 session/workbench 快照。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证文档打开链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.compressImage` 能力，支持基于已有临时图片文件生成新的压缩结果文件，并让压缩后的输出继续被 `wx.getImageInfo` 读取元数据。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证图片选择、压缩与信息读取链路可以稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.getImageInfo` 能力，支持读取 `canvasToTempFilePath` 导出的临时图片元数据，并在普通文件场景下回退到基于路径扩展名的图片类型推断。同步补齐 headless runtime、browser runtime、demo fixture、单元测试、browser e2e 与类型测试覆盖，保证图片信息查询与导出链路可稳定验证。** [#403](https://github.com/weapp-vite/weapp-vite/pull/403) by @sonofmagic

## 0.1.2

### Patch Changes

- 🐛 **增强 `@mpcore/simulator` 的选择器相关行为。现在 headless runtime 与 browser runtime 都支持根据当前渲染树处理 `wx.pageScrollTo({ selector })`，`createSelectorQuery` 可匹配 `tag/id/class/data-*` 组合形式的简单复合选择器，页面/组件实例上的 `selectComponent` 与 `selectAllComponents` 也支持同类复合选择器与后代组件选择器，testing bridge 也补齐了这些查询链路的显式覆盖以及缺失场景下的超时/空结果边界验证。与此同时补充对应单测、browser e2e 断言，以及 `mpcore/demos/web` 中 `commerce-shell` 与 `component-lab` 场景的验证入口。** [#397](https://github.com/weapp-vite/weapp-vite/pull/397) by @sonofmagic

## 0.1.1

### Patch Changes

- 🐛 **修复 headless 文件系统在已保存文件之间重命名覆盖时错误继承源文件 `createTime` 的问题，确保覆盖后保留目标文件的创建时间。** [`87d46af`](https://github.com/weapp-vite/weapp-vite/commit/87d46af684229aa5e79edb5ed89fdd343279541d) by @sonofmagic

## 0.1.0

### Minor Changes

- ✨ **为 `@mpcore/simulator` 增加了 `wx.downloadFile`、`wx.saveFile`、`wx.uploadFile` 的 headless/browser 模拟能力，并补充对应的文件快照、mock 日志与类型覆盖。同时修复 browser e2e Vitest 配置，使其与 `mpcore/demos/web` 一致注册 Tailwind Vite 插件，保证测试环境能够正确处理 Tailwind v4 样式入口。** [#367](https://github.com/weapp-vite/weapp-vite/pull/367) by @sonofmagic

## 0.0.3

### Patch Changes

- 🐛 **为 `@mpcore/simulator` 的页面事件补充可观测的下拉刷新状态，使 `wx.stopPullDownRefresh()` 在 headless runtime 与 browser runtime 中都能被稳定验证。** [`6bc8273`](https://github.com/weapp-vite/weapp-vite/commit/6bc82739a083333a08389e49e7ae4052b3aeb8ac) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 页面句柄补充组件定位与等待能力，使页面级测试可以直接等待组件出现并获取对应组件句柄，而无需回到会话级接口。** [`4c3c23e`](https://github.com/weapp-vite/weapp-vite/commit/4c3c23e8ff133fc3135f101bfbb9fcd1f8815f67) by @sonofmagic

- 🐛 **完善 `@mpcore/simulator` 的 headless runtime 能力，新增 `wx.createSelectorQuery`，并为文件系统运行时补齐自定义组件渲染、组件实例选择与测试桥接支持，使更多小程序页面和组件场景可以直接在模拟器中运行与断言。** [`540be9b`](https://github.com/weapp-vite/weapp-vite/commit/540be9bcde9120bb9171e1f19db33a8928eab53b) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 节点句柄补充到作用域句柄的桥接能力，使测试可以从节点直接获取所属作用域并继续进行组件级调试。** [`f2b2bf3`](https://github.com/weapp-vite/weapp-vite/commit/f2b2bf30aeb35a9f1cb887564e3956fb77ce46d7) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 补充等待式组件定位能力，使 headless 测试可以直接等待异步出现的组件与组件列表，无需手工轮询页面渲染结果。** [`f1180ee`](https://github.com/weapp-vite/weapp-vite/commit/f1180eed3e38bea6ecb5d9726cb3f9552eb6bcc6) by @sonofmagic

- 🐛 **补充 `@mpcore/simulator` 中组件作用域的选择器查询支持，使 `wx.createSelectorQuery().in(component)` 能在 headless runtime 与 browser runtime 中按组件根作用域执行节点查询。** [`fb60bb5`](https://github.com/weapp-vite/weapp-vite/commit/fb60bb5758cce10f8d9f05d0f640f0e2998abe02) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 节点句柄补充页面句柄桥接能力，使测试可以从任意节点直接回到当前页面上下文继续读取页面数据。** [`77deafd`](https://github.com/weapp-vite/weapp-vite/commit/77deafdc6637f8563f0c56afb9a4fe0129b54ff0) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充等待式组件定位能力，使嵌套组件测试可以直接在组件作用域中等待子组件出现并继续调试。** [`220debd`](https://github.com/weapp-vite/weapp-vite/commit/220debd1543f1da269b72967f38fc98818f3d094) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充父组件等待能力，使嵌套组件测试可以在组件作用域中直接等待宿主组件可用后继续断言。** [`f961982`](https://github.com/weapp-vite/weapp-vite/commit/f96198270198e754b13f3bde10a74b658516c602) by @sonofmagic

- 🐛 **完善 `@mpcore/simulator` 中组件事件对象的对齐行为，使 testing bridge 命中组件内部节点后，冒泡到页面的事件可以保留更准确的 `target`、`currentTarget` 与 `mark` 信息。** [`fa855da`](https://github.com/weapp-vite/weapp-vite/commit/fa855daee0061eb1581a40c34d02719a93ea11ce) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 增加组件句柄定位能力，使 headless 测试可以直接按选择器获取组件作用域句柄并读取快照，减少对内部渲染标记的依赖。** [`410bb1a`](https://github.com/weapp-vite/weapp-vite/commit/410bb1a8332cc1bc8c4bea714103422db621bf39) by @sonofmagic

- 🐛 **补充 `@mpcore/simulator` 的选择器查询回归覆盖，验证 `selectAll(...).fields(...)` 在页面与组件作用域下都能稳定返回数组结果，减少后续选择器行为回退风险。** [`6ce4cf6`](https://github.com/weapp-vite/weapp-vite/commit/6ce4cf67a5dfb950ceb57e20077aee9626717eca) by @sonofmagic

- 🐛 **完善 `@mpcore/simulator` 的选择器查询结果形状，支持从节点属性中解析 `mark`，并为 `context` 与 `node` 字段返回可辨识的占位结果，便于测试中区分未实现能力与缺失节点。** [`1c61128`](https://github.com/weapp-vite/weapp-vite/commit/1c61128471a03604effe932eedeaf3e48f68ea04) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 节点句柄补充页面作用域与组件作用域的显式区分能力，便于从节点直接切换到正确的调试上下文。** [`2f2d79d`](https://github.com/weapp-vite/weapp-vite/commit/2f2d79d23ee7d27f29e7d7b3c98189859cc93163) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 补充作用域快照读取能力，使 headless 测试可以直接通过会话句柄查看组件作用域状态，而不必依赖页面外部断言路径。** [`fd49af8`](https://github.com/weapp-vite/weapp-vite/commit/fd49af886c95a22a98c3ff6ebafbde4b8ed6d62d) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充直接方法调用能力，使测试可以不经过节点事件分发，直接驱动组件实例方法并观察页面与组件状态变化。** [`c4fe66e`](https://github.com/weapp-vite/weapp-vite/commit/c4fe66e079760091cf0fa0942b380b3425d53650) by @sonofmagic

- 🐛 **补充 `@mpcore/simulator` 中文件系统 headless runtime 的组件生命周期覆盖，确保自定义组件的 `lifetimes` 与 `pageLifetimes` 在运行时和回归测试中都有明确验证。** [`0ee9669`](https://github.com/weapp-vite/weapp-vite/commit/0ee96698f7ed6ae9ce4a7d5b6508c06305b5919f) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充嵌套组件选择能力，使 headless 测试可以从父组件句柄继续定位子组件并读取子组件作用域快照。** [`a602ff0`](https://github.com/weapp-vite/weapp-vite/commit/a602ff06c674a988823a270c3268b8616aa09e6b) by @sonofmagic

- 🐛 **增强 `@mpcore/simulator` 的 testing bridge 组件表单事件支持，使组件内部节点上的 `input`、`change` 与 `blur` 事件可以在 headless 测试中正确驱动组件实例状态更新。** [`4aa66c6`](https://github.com/weapp-vite/weapp-vite/commit/4aa66c645cec231365709990b4afb28462deac4e) by @sonofmagic

- 🐛 **增强 `@mpcore/simulator` 的 testing bridge 组件事件分发能力，使测试中命中的组件内部节点可以按作用域调用对应组件实例方法，并正确回流到页面事件断言。** [`37d0856`](https://github.com/weapp-vite/weapp-vite/commit/37d0856aafc582699d437664f131c33cb47a60d5) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充页面句柄桥接能力，使测试可以从组件上下文直接回到当前页面并继续读取页面数据。** [`f771374`](https://github.com/weapp-vite/weapp-vite/commit/f77137473effc562be77258fd9686379e80fad44) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充页面作用域桥接能力，使测试可以从组件上下文直接切换到页面作用域并读取页面级快照。** [`2a19ebd`](https://github.com/weapp-vite/weapp-vite/commit/2a19ebd0ad73d5615107607f86954f8f4f12db0b) by @sonofmagic

- 🐛 **重构 `@mpcore/simulator` 的测试结构：将浏览器 e2e 用例独立到 `e2e/` 目录，并新增 `test-d/` + `tsd` 类型验证机制。现在该包具备清晰的单元/集成、浏览器 e2e 与类型契约三层测试入口。** [`406fce2`](https://github.com/weapp-vite/weapp-vite/commit/406fce2b80b8cf969a2c326a438d749d3a9dde95) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的文件系统 headless runtime 补充组件作用域快照能力，便于在运行时直接检查组件的 `data`、`properties` 与方法暴露情况。** [`abb8481`](https://github.com/weapp-vite/weapp-vite/commit/abb8481f845c6a0f578b54e1c86ce7470c8498f4) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 节点句柄补充父组件作用域桥接能力，使嵌套组件内部节点可以直接回到宿主组件上下文继续调试。** [`06bd1d9`](https://github.com/weapp-vite/weapp-vite/commit/06bd1d996afd06418a6365d8f540ac739e63fb56) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 的 testing bridge 组件句柄补充父组件定位能力，使嵌套组件测试可以直接从子组件句柄回溯到其宿主组件并读取宿主作用域快照。** [`8afa5d9`](https://github.com/weapp-vite/weapp-vite/commit/8afa5d9d617c7a8ec80edf16046f59938fa583fb) by @sonofmagic

- 🐛 **修复 `@mpcore/simulator` 在真实浏览器环境中的兼容性问题，并新增浏览器 e2e 测试基线。现在 web demo 会暴露稳定的 e2e 调试桥，且 `test:e2e` 可在真实浏览器中验证场景加载、路由跳转、请求、存储与页面事件等核心能力。** [`2a16fe6`](https://github.com/weapp-vite/weapp-vite/commit/2a16fe64acb1ecc95fedc6d42c5636cfe40d2895) by @sonofmagic

## 0.0.2

### Patch Changes

- 🐛 **为宿主 `wx` 对象补充异步 storage API，包括 `setStorage/getStorage/removeStorage/clearStorage`。** [`6e0b129`](https://github.com/weapp-vite/weapp-vite/commit/6e0b12939ec90d52a9bcefa01f0c1eb1834a945b) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `setBackgroundTextStyle` 宿主能力，支持页面默认背景文本样式继承、运行时更新以及非法参数失败分支，并暴露 session 级背景样式断言。** [`dcaf280`](https://github.com/weapp-vite/weapp-vite/commit/dcaf280dc1dccb7fd6b2063c91656314e38aff68) by @sonofmagic

- 🐛 **为 headless testing 页面句柄补充 `waitForTextGone()`，方便对异步消失内容做断言与等待。** [`6d98869`](https://github.com/weapp-vite/weapp-vite/commit/6d988699a3342ccca30dc3b2c3ae7fb8603036de) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `showLoading/hideLoading`，并增加 loading 状态快照能力。** [`eda3ae8`](https://github.com/weapp-vite/weapp-vite/commit/eda3ae80f895aa0a63847580664783c4b03cc2cb) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `setBackgroundColor` 宿主能力，支持页面默认背景颜色继承、运行时更新，并将背景颜色与文本样式统一暴露为 session 级页面背景快照。** [`006c677`](https://github.com/weapp-vite/weapp-vite/commit/006c6774bbec118d562af58932fc8207a727d1cf) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 tabBar item 状态宿主能力，支持 red dot 与 badge 的显示、隐藏、更新，并暴露 session 级 tabBar snapshot 用于 runtime/browser 断言。** [`3c71135`](https://github.com/weapp-vite/weapp-vite/commit/3c711351d759ca6d3eba51d0c6984c8316a3cedf) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.setNavigationBarTitle` 宿主能力，支持页面默认导航栏标题初始化、运行时更新以及 session 级标题断言。** [`8ea2f56`](https://github.com/weapp-vite/weapp-vite/commit/8ea2f5619be60c119b9ca5679d670971309dd018) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `getStorageInfoSync/getStorageInfo`，支持读取 storage keys 与容量信息。** [`df99cf6`](https://github.com/weapp-vite/weapp-vite/commit/df99cf633daf33bd8e1be39237a77638ed0e08d4) by @sonofmagic

- 🐛 **为 headless 与 browser runtime 补充 `wx.nextTick` 宿主能力，并增加对应时序回归测试。** [`d94f3e4`](https://github.com/weapp-vite/weapp-vite/commit/d94f3e44c0cf2c4538e49afea592d0eb15f110de) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `getSystemInfoSync/getSystemInfo`，并让结果跟随 `triggerResize()` 更新。** [`ff5b79c`](https://github.com/weapp-vite/weapp-vite/commit/ff5b79cfa3bf5c746db569aab9d6710c0e44e39c) by @sonofmagic

- 🐛 **为 headless testing 节点句柄补充 `tap()` 交互能力，并修复相关类型定义，使测试桥可以直接从渲染节点触发事件并稳定读取 `dataset`。** [`052914b`](https://github.com/weapp-vite/weapp-vite/commit/052914bc3fb6cd7fdf3eccd4befb156690ad42f6) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `getWindowInfo/getAppBaseInfo/canIUse`，并让窗口信息跟随 `triggerResize()` 更新。** [`7f9c289`](https://github.com/weapp-vite/weapp-vite/commit/7f9c289dcf5e322d57a9dfe0367af802659ce2fc) by @sonofmagic

- 🐛 **为 headless testing 页面句柄补充 `waitForData()`，支持对异步 `setData` 结果进行值匹配与谓词等待。** [`f1827dd`](https://github.com/weapp-vite/weapp-vite/commit/f1827dde8691339632db90f852cb792bdefd3748) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `getLaunchOptionsSync/getEnterOptionsSync`，并与现有冷启动入口信息保持一致。** [`b08c1f4`](https://github.com/weapp-vite/weapp-vite/commit/b08c1f42abab22f202bb8f2d15a25083a16349a2) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `getNetworkType` 与 `on/offNetworkStatusChange` 宿主能力，并允许通过 session 在 headless/browser 测试里切换网络状态。** [`84997c1`](https://github.com/weapp-vite/weapp-vite/commit/84997c1a90fc4225d33c2a0abd8dd3d0046d2658) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加分享菜单宿主能力，支持 `showShareMenu/updateShareMenu/hideShareMenu` 状态切换，并暴露 session 级分享菜单快照用于 runtime/browser 断言。** [`7175e14`](https://github.com/weapp-vite/weapp-vite/commit/7175e147897655a8e35af71295ae34cdcb5b7889) by @sonofmagic

- 🐛 **为 headless testing 节点句柄补充 `input()`、`change()`、`blur()` 等表单交互辅助方法，简化对输入类事件的测试驱动。** [`ef888b4`](https://github.com/weapp-vite/weapp-vite/commit/ef888b44d8bc57ec2e61b21e5433cd4d12ab9d53) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加导航栏颜色与 loading 宿主能力，支持页面默认导航栏配置继承、运行时更新，以及 session 级导航栏状态断言。** [`717d067`](https://github.com/weapp-vite/weapp-vite/commit/717d067dc1575524c4fbd3bbbfb50e117be722e2) by @sonofmagic

- 🐛 **为 headless testing 节点句柄补充通用 `trigger(eventName)` 事件触发能力，支持在渲染节点上直接驱动 `input` 等绑定事件。** [`ce60645`](https://github.com/weapp-vite/weapp-vite/commit/ce6064557d3cbe30d21b61cc8fb8de5c78e587fd) by @sonofmagic

- 🐛 **为 headless testing 会话句柄补充 `waitForCurrentPage()`，支持对异步导航结果进行轮询等待。** [`d903ba3`](https://github.com/weapp-vite/weapp-vite/commit/d903ba30ae93f457604b78a12bfbd6d141df5b4f) by @sonofmagic

- 🐛 **增强 `wx.request` mock，支持延迟响应与 `RequestTask.abort()` 语义。** [`0438161`](https://github.com/weapp-vite/weapp-vite/commit/0438161f3d83c1384a5b475eaf93910a44796065) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.showActionSheet` 宿主能力，支持默认选中第一项、按次 mock 取消或指定选项，并暴露 action sheet 调用日志用于 runtime/browser 断言。** [`531a2c7`](https://github.com/weapp-vite/weapp-vite/commit/531a2c725b79326946c267273779af3144840a2d) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `wx.showModal` 宿主能力，支持默认确认返回、按次 mock 弹窗结果，并暴露 modal 调用日志用于 runtime/browser 断言。** [`7fc105c`](https://github.com/weapp-vite/weapp-vite/commit/7fc105c2bba77c2ed3817468a8bf53f91416183e) by @sonofmagic

- 🐛 **为宿主 `wx` 对象补充 `getMenuButtonBoundingClientRect()`，并让结果基于当前窗口尺寸派生。** [`f4e396b`](https://github.com/weapp-vite/weapp-vite/commit/f4e396b5df5cbee66f6d08b3abed80526dd7ded4) by @sonofmagic

- 🐛 **为 `@mpcore/simulator` 增加 `showTabBar/hideTabBar` 宿主能力，并暴露 session 级 tabBar 可见状态用于 runtime/browser 断言。** [`c83a184`](https://github.com/weapp-vite/weapp-vite/commit/c83a184d6e161b915212aa62fd47ed83676e47be) by @sonofmagic

- 🐛 **为 headless testing 页面句柄补充 `waitForSelector()` 与 `waitForText()`，简化对异步渲染内容的轮询等待。** [`d2d6aa7`](https://github.com/weapp-vite/weapp-vite/commit/d2d6aa7bb25a7c788a2db89c51f43c90b8ca4fb4) by @sonofmagic

## 0.0.1

### Patch Changes

- 🐛 **补齐 simulator 与微信开发者工具在页面导航、生命周期、页面事件与应用启动参数上的关键行为对齐，并为这些运行时语义补充稳定的测试覆盖。** [#355](https://github.com/weapp-vite/weapp-vite/pull/355) by @sonofmagic

- 🐛 **增强 `@mpcore/simulator` 的宿主能力与浏览器控制台体验：补齐 `triggerEvent` 在组件宿主链上的冒泡/截断行为，新增 `showToast`、`setStorageSync/getStorageSync` 与基于内存路由表的 `wx.request` mock 通道，并让 web demo 的代码面板统一使用 Shiki 高亮展示。** [#355](https://github.com/weapp-vite/weapp-vite/pull/355) by @sonofmagic

- 🐛 **补齐浏览器模拟器对高频 WXML 结构指令与交互细节的支持，新增 `wx:if` / `wx:elif` / `wx:else`、`wx:for`、`catchtap` 等能力，并修正组件属性在循环场景下的同步更新与 demo 预览点击解析。** [#355](https://github.com/weapp-vite/weapp-vite/pull/355) by @sonofmagic
