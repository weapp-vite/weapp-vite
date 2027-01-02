# @wevu/compiler

## 7.17.0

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

- perf(compiler): 复用 Vue 和 JSX 同源脚本解析、静态宏改写与映射，在显式选择 Oxc 时复用可回退的模板表达式分析

- Updated dependencies:
  - @weapp-core/constants@0.6.9
  - @weapp-core/shared@3.6.5
  - @weapp-vite/ast@7.17.0
  - @weapp-vite/wxml@0.0.11
  - rolldown-require@2.1.14

## 7.16.2

### Patch Changes

- fix(compiler): 修复页面调用 useAsyncPullDownRefresh 时未注入下拉刷新特性的问题

  微信原生下拉刷新由页面事件触发一次。兼容宿主按页面处理同步和异步事件，缺少事件时补发，页面隐藏或卸载后取消补发。

- fix(compiler): 修复 Vue 数字 v-for 的循环项和动态样式错位问题

  数字范围的项从 1 开始，索引从 0 开始。非整数、负数和非有限数渲染空列表。模拟器中的原生 wx:for 保持微信的零起始行为。

- Updated dependencies:
  - @weapp-vite/ast@7.16.2
  - rolldown-require@2.1.13

## 7.16.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- perf: 减少模板组件元数据清理时的 AST 遍历和 wevu 数据转换时的路径拼接，整理有状态热更新的会话处理。

- perf: 合并 WXML 表达式规范化和预加载扫描中的重复遍历，跳过无关脚本的处理。

- perf: 减少 wevu 类名和样式归一化的临时分配，优化组件导入与页面宏扫描，修复嵌套可选链转换。

- fix: 更新微信内置组件识别清单。

- Updated dependencies:
  - @weapp-core/constants@0.6.8
  - @weapp-core/shared@3.6.4
  - @weapp-vite/ast@7.16.1
  - @weapp-vite/wxml@0.0.10
  - rolldown-require@2.1.12

## 7.16.0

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

- feat(compiler): 为显式启用微信 Skyline 的页面提示 navigator 直接包含 view 或 button 的风险

- fix(weapp-vite): 修复分包异步分析边界、复制共享块路径重写与 componentPlaceholder 校验

  - `@weapp-vite/ast`：`getRequireAsyncLiteralToken` 忽略计算属性 `require[async]`，避免将其误改写为内部异步目标标记。
  - `@wevu/compiler`：编译 Vue SFC 配置时同步将 `componentPlaceholder` 键名及已声明自定义占位组件名对齐为 kebab-case，与规范化后的 `usingComponents` 保持一致。
  - `weapp-vite`：
    - 扩展 `requireAnalysis` 模块过滤至 `.vue` SFC 及 `.mts`/`.cts`/`.mjs`/`.cjs`/`.tsx`/`.jsx`（并跳过虚拟模块与非脚本子请求），防止跨分包异步代码在 `.vue`/`.mts` 中漏转或泄漏至主包；
    - 支持改写 `sharedStrategy: 'duplicate'` 复制/本地化生成的 `.js` `OutputAsset` 中的 `require.async` 目标标记并同步组合 `.map` 源码映射，同时让 classic HMR 局部发布保留此类异步目标依赖；
    - 在 `weapp` 平台输出最终 JSON 时新增非阻断 `componentPlaceholder` 静态校验警告，并收紧 `wv analyze` 的占位覆盖判定口径。

- Updated dependencies:
  - @weapp-core/constants@0.6.7
  - @weapp-core/shared@3.6.3
  - @weapp-vite/ast@7.16.0
  - @weapp-vite/wxml@0.0.9
  - rolldown-require@2.1.11

## 7.15.0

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

- perf(wevu-compiler): 缓存 nativeSlotContext 共享模块静态分析结果并早停冗余 AST 遍历

  开启原生插槽上下文后，共享模块减少重复解析。重新编译时仍检查实际依赖目标，避免并发保存或同名文件切换后沿用旧结果。保留带注释的动态导入及泛型、括号和转义写法的 `require` 依赖。

- Updated dependencies:
  - @weapp-core/constants@0.6.6
  - @weapp-core/shared@3.6.2
  - @weapp-vite/ast@7.15.0
  - @weapp-vite/wxml@0.0.8
  - rolldown-require@2.1.10

## 7.14.0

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

- fix(wevu-compiler): 修复 WXS class/style 绑定把运行时对象传入 helper。

- fix: 修复用 v-for 声明动态具名插槽时内容为空的问题，并让模拟器按每项实际名称投影插槽。

- fix(wevu-compiler): 避免模板已有警告时重复返回 WV1011

  `autoSetDataPick` 因绑定清单不完整而跳过时只返回一条诊断，并保留其他模板警告和手动设置的裁剪规则。

- fix(wevu): 为自动 setData.pick 降级补充绑定清单原因诊断。

- fix(react): 修复嵌套节点的一次点击重复触发祖先处理函数的问题。子节点调用 `stopPropagation()` 后，即使随即移除自身，也不会再触发 React 祖先的点击处理函数。

  静态原生组件同时声明 `onTap` 和 `onTapCapture` 时仍保留两个原生绑定，以接收只捕获或只冒泡的自定义 `tap`；同时经过两个阶段的点击在该组件上仍可能重复触发。

- fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。

  无 `<script>` 的 Vue 页面和组件也会注册拦截所需的方法，不再生成指向缺失方法的事件绑定。

  修复继承配置中的 TypeScript 通配路径在消费者构建中无法解析的问题。

- fix(wevu-compiler): 修复 WXS class/style 绑定中嵌套调用未回退到 JS、驼峰样式属性名未转换的问题。

- Updated dependencies:
  - @weapp-core/constants@0.6.5
  - @weapp-core/shared@3.6.1
  - @weapp-vite/ast@7.14.0
  - @weapp-vite/wxml@0.0.7
  - rolldown-require@2.1.9

## 7.13.0

### Patch Changes

- fix(wevu-compiler): 修复 Babel 8.1.4 下导入绑定被误判为非静态值的问题。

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

- perf: 复用 Rust 批量 AST 遍历收集页面特性并减少脚本重复分析。

- chore(deps): 同步 @weapp-core/constants 依赖范围

  `@weapp-core/constants` 新增 Web Runtime 派生目标与共享判定函数名契约，按发布策略所有公开直接依赖者同步推进依赖范围；本条目不含这些包自身的行为变更。

- Updated dependencies:
  - @weapp-core/constants@0.6.4
  - @weapp-core/shared@3.6.0
  - @weapp-vite/ast@7.13.0
  - @weapp-vite/wxml@0.0.6
  - rolldown-require@2.1.8

## 7.12.2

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
  - @weapp-vite/ast@7.12.2
  - @weapp-vite/wxml@0.0.5
  - rolldown-require@2.1.7

## 7.12.1

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@7.12.1

## 7.12.0

### Minor Changes

- feat(wevu): 新增 `weapp.wevu.setupInitialRenderBarrier` 总开关，可退回 setup 首帧按静态初值直接渲染。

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
  - @weapp-vite/ast@7.12.0
  - @weapp-vite/wxml@0.0.4
  - rolldown-require@2.1.6

## 7.11.1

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

- fix: Teleport 基础库版本提示改为按项目配置判断并只提示一次。

  编译器现在读取 `project.config.json` / `project.private.config.json` 的 `libVersion`（私有配置优先）：满足 `>= 2.26.1` 时不再输出 `WV1010`；低于门槛或 `latest` / `trial` 等无法静态判断的别名，同一次构建只提示一次。

- Updated dependencies:
  - @weapp-core/constants@0.6.1
  - @weapp-core/shared@3.5.1
  - @weapp-vite/ast@7.11.1
  - @weapp-vite/wxml@0.0.3
  - rolldown-require@2.1.5

## 7.11.0

### Minor Changes

- feat(compiler): 支持将 Vue `<Teleport>` 映射为微信小程序原生 `root-portal`。仅静态 `to` 为顶层容器（`body` / `html` / `#app` / `#root`）时转换，`disabled` 取反输出 `enable`，`to` / `defer` 被移除；锚点目标、动态 `:to`、缺少 `to` 以及非微信平台均剥掉标签原位渲染子节点并给出诊断。转换直接输出 `enable`，要求微信基础库不低于 2.26.1，不再为低版本做降级；编译期无法获知运行时基础库，映射成功时给出一次 `WV1010` 版本门槛提示，不再在 `wevu` 运行时读取 `SDKVersion`。`v-bind` 对象展开改为专用诊断，不再误报缺少 `to`。新增 `vue.template.teleport.enabled`（默认 `true`）关闭开关；`unsupported` 仅控制诊断级别，各降级场景使用稳定子码 `WV1004`–`WV1009`，class/style 透传新增 `WV1009` 提示，映射成功时新增 `WV1010` 基础库版本提示。JSX `<Teleport>` 复用同一套映射规则（静态 `to` 映射、`disabled` 取反、动态 `to` / spread / 缺少 `to` 降级），不再退化为 dynamic island，并在 `wevu/jsx-runtime` 中补充全局 `<Teleport>` 类型声明与 `WevuJsxTeleportProps` 导出。同时补齐微信 `root-portal` 的 `enable` / `externalClass` 类型声明与模板 schema，并修复 PascalCase `<Teleport>` 被误收集为自动导入组件的问题。

  补齐 Teleport 边界行为：JSX 在关闭映射、无效目标及不支持平台时仍保留 `v-if`；模板与 JSX 遇到对象展开时统一降级，避免忽略展开后的 `to` / `disabled`。JSX 与模板共用稳定诊断子码，`unsupported: 'error'` 在独立 TSX 和 Vue SFC 的 JSX 入口都中止构建，版本和样式提示保持 warning。新增模板与 JSX 的双 provider runtime 回归，并同步完整套件清单。

- feat(wevu): 为 SFC 增加可选的抖音 Render Mode V2 原生 DOM 编译与渲染，默认保持 legacy。

  通过 `weapp.wevu.renderer` 选择 `legacy`、`auto` 或 `native-dom`。TT 的 auto 在首次 setup 前检测文档能力，缺失时使用原模板；原生路径使用 Wevu 响应式与调度器驱动节点更新，不调用 setData。React 与 Wevu 共享平台能力探针和原生组件创建契约。

  首版支持同步 setup 的 SFC、条件、列表、插槽、组件 props/emit/model、style 清理、事件与卸载；未适配的组合明确报错。真实 TT runtime 验收待补。

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- fix: 修复嵌套文本格式化引入可见空白、setup 初值到达前创建子组件产生属性类型警告，以及外部 script setup 导入组件时路径解析错误的问题。覆盖普通 setup 和纯数据规则下的首帧交付，同步 headless 的宿主属性语义，并补充作者复现与审查边界的真实 DevTools、headless 回归验证。

- fix(weapp-vite): 修复对象字面量与 compact Mustache 定界符冲突。

- fix(weapp-vite): 修复合法 Vue void 标签导致自动组件登记中断的问题，保留原生模板依赖、脚本限制与外部模板路径定位；修复动态布局字符串默认值的属性转义，并补齐布局示例的首屏属性配置。

- feat(react): 增加抖音 Render Mode V2 原生 DOM renderer 配置与后端，保留 legacy 默认行为。

  同步发布共享 constants 的公开直接依赖包，确保依赖范围随新增 renderer 常量一起更新。

- Updated dependencies:
  - @weapp-core/constants@0.6.0
  - @weapp-core/shared@3.5.0
  - @weapp-vite/ast@7.11.0
  - @weapp-vite/wxml@0.0.2
  - rolldown-require@2.1.4

## 7.10.0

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

- fix(wevu): 修复模板内联事件错误读取 reactive 对象的 `.value`，恢复独立区域的展开和收起，并保留 ref 赋值与作用域插槽事件行为。

- fix: 更新微信内置组件识别清单。更新组件库自动导入清单，并同步脚手架依赖版本。

- Updated dependencies:
  - @weapp-core/constants@0.5.4
  - @weapp-core/shared@3.4.3
  - @weapp-vite/ast@7.10.0
  - @weapp-vite/wxml@0.0.1
  - rolldown-require@2.1.3

## 7.9.0

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.5.3
  - @weapp-vite/ast@7.9.0

## 7.8.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@tailwindcss/vite, tailwindcss, tsdown, vue-eslint-parser。命名 catalog 变更键：tailwind4(tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @tanstack/vue-query, ai, sass。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@weapp-tailwindcss/engine, miniprogram-api-typings, sass-embedded, weapp-tailwindcss。命名 catalog 变更键：latest(miniprogram-api-typings)；weapp-tailwindcss-fixed(weapp-tailwindcss)。

  同步脚手架默认依赖和微信 API 清单，支持 typings 5.3.1 新增的六个接口。
  wevu 同步宿主实例查找的可空返回值、glass-easel 静态组件选项及生命周期错误参数类型，并补充公开类型契约验证。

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

- fix(compiler): 统一 uni-app 条件编译在普通转换、组件元数据和开发资产刷新的输入，按声明的块类型处理外部 SFC 模板、脚本和样式，避免被平台裁剪的组件残留引用导致发布产物缺件。补充 Vue 资产阶段和代码重写的 HMR 观察数据，复用会话内的纯内容分析，减少未变化组件的重复工作。

  区分组件导入分析的成功空结果与解析失败，并为 JSON 宏提供明确的静态分析标记；开发构建仅复用已证明静态的配置事实，动态配置继续逐轮求值。

  原生组件资产按当前逻辑入口图发布，避免普通脚本导入残留孤立模板和 JSON；组件路径映射与构建代次的入口发射分开管理，静态与动态入口共享本代去重账本，完整重扫后仍保留所需的共享组件产物。无脚本布局依据当前父入口、布局依赖和实际 JS 资产确认归属，保留模板、JSON 和样式的完整发布。

  完整入口扫描与局部扫描分别记录本代发射统计，避免异步新事件污染上一代的观察值。uni-app 的纯兼容转换结果使用会话内有界缓存，实际源码仍逐代读取；本地组件候选路径的存在性检查在单代合并，下一代、注册变化和失败继续重新观察，不跳过与内置标签同名的本地组件。

  普通脚本的归属检查与同步输入通知共享本次真实路径解析，发布阶段沿用通知捕获的输入身份，避免冻结输入因符号链接随后改指而错配。路径事实不跨操作或异步边界保留。

  外部组件的输出路径规划在同一同步作用域内复用成功的目标、父目录及配置根解析，保留缺失路径的重新探测、相对路径 override 和作用域结束后的符号链接、配置更新。

- fix(web): 修复 Web 覆盖率在 Vitest 5 中漏采集源码的问题，补齐 Web 运行时、Web API 和命令入口的边界回归，并合并由内部输入约束保证的重复兜底。

  修复现代 Sass 编译接口未按缩进语法处理 `lang="sass"` 的问题，保留 SCSS、预处理配置及模板构建行为。

- Updated dependencies:
  - @weapp-core/constants@0.5.2
  - @weapp-core/shared@3.4.2
  - @weapp-vite/ast@7.8.1
  - rolldown-require@2.1.2

## 7.8.0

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

- fix(wevu): 修复 defineModel 合并 props 时误投影无关 setup 绑定。

- feat(create-weapp-vite): 为多平台模板、样式与脚本模块提供统一的语言诊断、格式化和编辑器能力。

  新增共享语言内核，统一九种模板语言、原生样式和 WXS/SJS/KS/filter 的平台归属、作用域及模块引用。项目通过 `weapp.language` 配置按文件覆盖；CLI 与 VSCode 复用同一份离线平台资料和分析结果，提供语法与平台限制诊断、补全、悬浮、跳转、引用和重命名，不新增完整模板类型检查器。

  格式化保留模板文本、属性值、实体、引号、顺序与显式闭合形式，原生脚本采用方言校验与 AST 等价保护；全部候选文件通过检查后才写入，源码变化或非法输入会拒绝覆盖。保留 `formatWxml` 入口，新增通用格式化与组合 lint 命令。生成项目同步多平台文件关联、唯一格式化提供者和检查脚本，Wevu 保留专项 ESLint，Stylelint 扩大原生样式范围。

  项目文件扫描统一 Windows 路径表示，并将忽略规则查找限制在所属项目内，避免混合路径分隔符导致格式化命令无法结束。

  构建的脚本模块格式与标签属性按平台描述统一处理，修正抖音 SJS 的 CommonJS 输出和百度 import-sjs 的 src/module 属性。支持范围以公开矩阵与静态、CLI、VSCode host、构建回归为准，不代表已完成真实小程序 IDE runtime 验收。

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

- feat(web): 补齐平台 API、桌面触摸和下拉刷新预览，完善原始模板诊断。

  - 增加基于浏览器音频的 `createInnerAudioContext` 和字节/Base64 转换，补齐性能、实时日志、键盘、内存、调试与息屏等 API 的调用入口，并明确无法等价实现的微信能力及降级告警。
  - 按每次输入处理鼠标主键拖动和真实触摸，保留触摸坐标、现代 2D Canvas 的相对坐标与事件形状，释放取消、失焦和卸载后的交互资源，查询 Canvas 节点可直接绘制。
  - 为 `scroll-view` 增加浏览器平滑定位和基础 refresher，区分显式受控数据提交与无关重渲染；刷新完成后即使数据原值已为 `false`，再次提交也能正确收回。
  - legacy 模板更新保留未变化的节点与组件状态，避免父级数据更新在原生事件传播途中拆除后续监听，并保留原生组件自行维护的 DOM 和样式。
  - 开发服务区分未知标签和未适配官方组件，诊断定位到 WXML、layout、include/import 及内联/外部 SFC 原始模板，并按入口注册作用域检查依赖；复用告警级别与去重配置，生产构建保持静默，并修复 polling 模式的真实保存热更新。
  - 同步 simulator 的受控属性提交、原生刷新状态与测试桥接，保留编译器原始标签来源，并更新随包配置说明及脚手架版本联动。
  - 联动发布 constants 的全部公开直接依赖，确保新的共享运行时标记随依赖版本范围一起更新。

- Updated dependencies:
  - @weapp-core/constants@0.5.1
  - @weapp-core/shared@3.4.1
  - @weapp-vite/ast@7.8.0
  - rolldown-require@2.1.1

## 7.7.0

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
  - @weapp-vite/ast@7.7.0
  - rolldown-require@2.1.0

## 7.6.0

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@vitejs/devtools, @vitejs/devtools-kit, eslint, happy-dom, sass, sass-embedded。命名 catalog 变更键：无。

- fix(hmr): 统一 classic 首构的输入观察和侧车文件交付，避免已消费的启动通知、页面通知和样式删除重复触发完整发布。配置保存直接切换到新的构建代次，持续观察加载期间的再次保存，避免先按旧配置发布后再重载。状态保持热更新回退时先释放旧监听，再建立 classic 的输入观察；关闭和重启失败时完整释放本会话资源并保留原始错误，继续支持后续页面、源码和外部依赖更新。

  SFC 外部模板、脚本及原生样式读取复用统一输入版本及会话归属校验，拒绝迟到的旧内容覆盖较新的监听输入，同时保留快照、原始读取异常和真实输入漂移的完整重同步行为。编译器原样传出自定义 SFC 读取器的异常，保留重试及重新同步所需的错误身份；默认文件读取失败继续提供中文文件上下文，并保留原始原因。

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

- fix(weapp-vite): 明确状态保持 HMR 的支持边界，将不支持的配置、入口及运行时变更交回 classic 更新，并通过原始 Wevu 注册契约区分框架包装器与不可替换的用户闭包；由编译器提供冻结输入对应的模板注册签名，模板及外部模板的注册变化转交 classic，保留纯脚本与样式更新；新增独立 HMR 构建、headless 和真实微信 IDE 验收入口，并按同一提交核对完整场景与资源收尾。

  修复 classic 外部模板修改和恢复时脚本依赖未同步失效的问题，避免新模板调用旧事件处理器；转换后的首次 classic 发布失败时停止开发会话并保留错误。

  修复原生开发命令回退 classic 后的配置重载，保留对外事件通道并分别释放每代构建资源，让后续保存、恢复与关闭继续生效。

  修复 Vite+ 在原生 TypeScript 转换前执行异步依赖分析时的解析错误，按宿主模块语言保留异步加载及分包路径改写。

- fix: 修复 JSX/TSX 模板热更新绕过注册能力检查、导致页面数据与实际渲染不一致的问题。共享模板、内联事件、计算绑定和动态岛注册语义变化时切换为完整重载，纯方法脚本更新继续保留状态；跨文件静态展开同时沿用当前构建的冻结源码，避免读取后续保存的内容。模拟器增加显式编译模板注册与提交能力，避免仅修改磁盘文件就被误判为宿主模板已更新。

  修复 Wevu、Tailwind CSS 与 TDesign 模板的 npm 文件筛选，保留组件入口实际引用的 `type.js`、配置状态管理和语言包等完整传递依赖，避免 classic 完整发布存在悬空模块依赖；零售模板与示例使用显式媒体组件入口，并检查产物路径完整；脚手架同步提供修正后的模板。

  React 静态模板和 dynamic 模板更新目前均缺少经真实微信宿主验证的状态保留能力，统一按编译结果明确切换为 classic；解析错误与编译错误继续报告。请求的 HMR 模式配置保持原值，后续修改沿用本次开发会话的 classic 决策。

  React 自动渲染选择仅对编译器明确声明不支持的合法结构退回 dynamic；语法、内部编译和原生 bridge 错误保持失败并保留上一份完整模板，不再被包装成成功回退。

  原生 Vue 的 Patch 与 Noop 交付统一根据冻结源码判断模板和样式变化，避免 Tailwind 内容通知覆盖样式分类后继续发布旧 CSS；纯脚本修改仍保留无需视觉快照编译的路径。

  classic 开发发布以完整产物内容更新 App 入口，让微信开发者工具自动完整重载，避免后续 TSX 混合模板和脚本保存出现新事件逻辑配旧模板；保持用户原有热重载开关，stateful 支持的更新继续保留状态。

- perf(compiler): 普通 JS、TS 和 Vue SFC 编译按需加载 Vue JSX 转换器，减少无 JSX 构建的提前初始化开销，并保留 JSX、TSX 转换结果、错误传播和 sourcemap 行为。

- fix(wevu): 将原生插槽上下文协议改为默认关闭的显式选项

  新增 `weapp.vue.template.nativeSlotContext`，默认 `false`，与保留原生插槽的 `scopedSlotsRequireProps` 独立。未开启时不再生成原生上下文标记、声明属性及插槽事件，也不向普通组件注册对应方法、observer 或清理回调，避免未使用该能力的组件承担协议开销。

  需要继续使用 7.5.0 引入的微信原生插槽最近 Provider 上下文能力时，同时设置 `nativeSlotContext: true` 和 `scopedSlotsRequireProps: true`。开启后仅为可能参与上下文传递的组件保留协议，纯展示、仅使用 `ref` 的组件及其纯容器不再注入；保留 Provider、Consumer、组合函数、插槽转发及必要的中间组件链，并在相关源码变化后重新计算。普通 `provide/inject`、增强插槽及其他平台行为保持不变。

  完善开启后的静态分析：保留可能通过 getter、属性解构或不透明调用读取上下文的组件；正确识别 Options API、双脚本作用域、普通响应式辅助函数和 HTML 标签映射中的纯用法。符号链接目标删除、重建以及 barrel 重导出改指后，重新计算引用方，编译冻结快照与实时解析不会混用。

  对跨模块及普通脚本中跨实例共享的可变值保持保守，避免通过其他模块或公开组件实例安装 getter 后丢失最近 Provider。循环解构按完整默认值和计算键分析，异步函数和生成器不再被误当作普通同步返回值。每实例新建的纯值继续裁剪；复用同轮已完成的数据证明，避免共享数据图导致重复展开。

  组件注册原子选择最终路径、类型和静态元数据，明确 `<script setup>` 优先于 Options API、显式注册优先于自动导入，不再因异步解析完成顺序改变原生/Wevu 身份。

  组件的协议参与状态在开发期间变化时，stateful HMR 会请求完整重建，避免新 `setup` 沿用缺少协议方法和属性的旧原生实例。

  修复 Options API `provide()` 和 watch 过早读取未安装的 setup 状态、方法或 inject 绑定，以及 setup 返回值重复安装导致 computed 对象和方法身份分离的问题。现在只安装一次绑定，再执行 `provide()` 和注册 watch；字符串 watch handler 可引用 setup 方法，首次回调读取完整状态。setup 与 Options API 提供同名 key 时以后者为准。该修复同时覆盖开关关闭、显式开启和增强插槽路径。

- fix(weapp-vite): 补齐构建插件所属包的 Babel core 与 MCP server 宿主依赖，修复关闭自动 peer 安装和依赖提升时的严格消费者安装失败，并以真实发布包验证 TypeScript/CommonJS、Vue JSX 转换及 MCP Node adapter 加载。

- Updated dependencies:
  - @weapp-core/constants@0.4.0
  - @weapp-core/shared@3.3.0
  - @weapp-vite/ast@7.6.0
  - rolldown-require@2.0.36

## 7.5.0

### Minor Changes

- feat(engines)!: 将框架及编译依赖链的 Node.js 支持范围对齐为 `^22.18.0 || ^24.11.0 || >=26.0.0`，不再承诺 Node 20、23、25 或低于最低补丁版本的环境。CLI 在加载构建依赖前读取发布包声明并明确拒绝不支持的运行时；发布消费检查覆盖三系统最低版本和当前支持的 LTS 补丁版本。已有项目请先升级 Node.js；脚手架自身仍要求 Node 22.22.2、24.15.0 或 26 及以上版本，不降低其依赖所需版本。

- feat(compiler): 为 JSON 自定义合并回调提供静态路由声明与完整页面元信息。

  - JSON 自定义合并回调可读取静态路由声明及完整页面元信息，覆盖编译、产物合并和 JSON-only HMR。

- feat(wevu): 完善 Wevu 首次绑定、原生插槽上下文和热更新响应式契约，并补充可选 setData 阶段观察能力。

  - 微信目标在 `scopedSlotsRequireProps: true` 且 attached setup 时，普通原生插槽可同步注入最近 Wevu 承载者上下文，保留对象、响应式状态、方法身份与多实例隔离；不增加包装节点或改变原生 export。
  - 原生声明关系独立于插槽是否可见，支持初始关闭、具名/转发/嵌套插槽及有效唯一原生 key 的循环重排、隐藏创建和卸载重建；最近内部父链不受 export/expose 过滤影响，Options API 别名仍保留组件身份。
  - 默认增强模式下，普通节点包裹的 Wevu 子组件在嵌套插槽中同样保留最近普通模板父组件，避免错误继承外层 Provider；此项父链修复不局限于上述原生插槽增强选项。
  - 保留模板表达式、循环和解构别名的声明作用域及无法投影 key 的降级诊断。created setup、其他宿主和未参与编译组件保持明确支持边界；非微信产物裁剪未启用的原生声明协议，Web 沿用既有插槽语义。

### Patch Changes

- fix(hmr): 完善微信 stateful HMR 的批次发布、会话交接和关闭边界，避免连续更新丢失确认、误删产物或意外重置页面状态。

  - 开发构建启动前设置正确 ESM 图格式；完整构建回调仅含变化文件时仍保留全部输出归属。独立分包样式由所属子构建发布，避免同名资产冲突。
  - CSS Modules 的类名脚本与样式同批交付，维持稳定样式 factory 身份，保证后续脚本更新、完整构建或编译错误恢复后的补丁可用。
  - 原生脚本恢复到已完整发布基线后，纯样式编辑继续增量更新；基线仅在原生产物成功写出后推进，未知输入、写出失败与并发修改仍触发完整发布保护。
  - 页面、组件及 worker 拓扑变化重建正确入口，清理失效产物；删除页面后不再让旧引擎读取已删除侧车。完整快照只向替换会话交接一次，并核对源码与声明依赖版本，覆盖不足或输入变化时重新构建。
  - 宿主重启按独立上下文串行交接，兼容配置重载与强制重启；快照失败后新增文件可唤醒修复，初始化失败或关闭可取消等待并回收自有引擎。
  - 保留提前到达的客户端执行确认及客户端会话切换后的交付；接受批次时立即释放旧看门狗，同时保留未交付批次、重注册和更新失败的恢复机制。
  - 交付队列提供可等待稳定边界，覆盖快照重建与产物发布；失败明确拒绝等待，修复后可等待后续成功交付，不以页面已更新替代后台发布完成。
  - 恢复静态资源监听规则，使图片更新不触发 IDE 页面重建；会话关闭、启动失败和服务器退出恢复临时项目配置，保留借用宿主的所有权。
  - Node IPC 父进程断开时执行正常清理。退出先停止交付并取消未确认传输，再等待启动、重启、watcher、provider、Dashboard/MCP 和日志桥结束，保留清理失败且不将正常退出误报为构建失败。

- fix(wevu): 修复首次绑定、同名 prop 与 setup 状态、HMR 响应式重绑定及外部脚本依赖。

  - setup 局部状态与 prop 同名时使用独立模板计算字段，父级属性与局部状态分别更新；覆盖导入/展开 props、循环和插槽作用域。
  - 补齐首次样式、类名占位值，保留显式 data 与 setData 过滤。React 原生桥等待首次绑定快照再挂载，使动态属性与 setup 读取正确初值，后续更新保留实例和本地状态。
  - classic/stateful 刷新后重新绑定 CSS 变量等 setup 响应式依赖；生产构建裁剪 HMR 实例刷新和初始调试快照代码，开发及未定义构建环境的消费者保持原行为。
  - 外部 script setup 仅有导入或尾部空白时生成有效脚本，页面和组件共享源码位置及 sourcemap；显式追踪外部脚本/模板依赖并保留样式局部刷新，签名缓存随 Vue 解析结果释放。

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
  - @weapp-core/shared@3.2.8
  - @weapp-vite/ast@7.5.0
  - rolldown-require@2.0.35

## 7.4.0

### Minor Changes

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

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 升级 Vite、Rolldown、Tailwind 构建链及 Dashboard、MCP、自动化工具的相关依赖，保持共享依赖版本一致，并同步脚手架模板使用的依赖 catalog。迁移 uview-plus 3.8.125 兼容补丁，仅保留条码实例 $nextTick 等待。保留 TypeScript 6 与现有环境变量展开语义。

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

- 为 `wevu/router` 增加显式启用的会话内滚动恢复：支持 WebView 页面、WebView/Skyline `scroll-view` 和自定义快照，默认按包含 query 的 `fullPath` 与容器 `id` 隔离位置。自动模式只在新建页面的路由、就绪与宿主提交完成后恢复，不覆盖原生返回页或保留 tab 的位置；异步业务内容可手动恢复，并通过活动性检查与清理 API 避免迟到写入。

  编译器识别页面滚动适配器并启用所需页面事件；Web 与 headless 宿主补充带路由事件标识的阶段通知及共享能力契约，协调已有页面滚动恢复的执行权。重复切换当前唯一 tab 保持无操作，不新增历史项、制造路由事件或覆盖滚动快照。页面滚动观察器保留原有业务 hook 的优先级；宿主已发送实际滚动事件时，不再额外合成 API 通知或误通知导航后的页面。模拟器等待实际 renderer 提交，在支持的显式尺寸范围内裁剪滚动位置，并统一预览与测试节点的原生点击传播；途中销毁或重建组件不改变本次交互的原始归属。工作台替换项目时关闭旧会话，阻止旧提交确认新预览；初始化或导入失败时保留当前可用预览。

  修正 `Component` 页面滚动方法的原生注册，确保真实页面滚动进入观察器；对原生同路径 `reLaunch` 的空完成 ID，按已确认新页面的宿主身份严格关联，不接受迟到的旧页面通知。

  同步滚动恢复的接入示例、公开类型、SDK/渲染器边界和会话清理说明，并联动更新脚手架。快照只保留在当前运行会话的内存中，不跨冷启动持久化。

- Updated dependencies:
  - @weapp-core/constants@0.3.0
  - @weapp-core/shared@3.2.7
  - @weapp-vite/ast@7.4.0
  - rolldown-require@2.0.34

## 7.3.0

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- 修复非法 v-for 被静默降级，并保留 SFC 解析错误的结构化元数据、原始原因及改写前位置。

- 复用单次模板组件标签分析，减少重复解析并保持标签识别与错误警告行为不变。

  将 classic HMR 的强制共享 chunk 刷新状态隔离到当前构建上下文，并完善模块图的构建作用域释放、监听会话清理及入口依赖所有权管理，避免并发构建和会话重启之间相互污染。

  开发模式保留请求运行时支持块的模块边界，避免首轮内联删除依赖后，局部 HMR 重新发射的运行时引用缺失模块；生产构建继续保留内联优化。

  状态保持 HMR 的 prelude 随原生可执行图发布，避免普通构建快照覆盖后，初始化代码与实际安装器导出不匹配；完整构建、增量输出与资产刷新统一遵守该所有权边界。

- 根据六类小程序与 Web 构建目标自动裁剪 Wevu 宿主适配，移除未使用的首航路由与 JSX island 实现，并避免 SFC 子组件注册重新引入完整兼容工厂。保留动态公开 API 和跨平台 adapter 行为，补充七端体积门禁与真实消费回归，同步脚手架随包指引。

- Updated dependencies:
  - @weapp-core/constants@0.2.7
  - @weapp-core/shared@3.2.6
  - @weapp-vite/ast@7.3.0
  - rolldown-require@2.0.33

## 7.2.1

### Patch Changes

- 修复 Wevu 项目开发模式与 CSS 变量编译意外依赖项目直接安装 Vue 的问题，统一从 Wevu 运行时解析 CSS 变量辅助函数，使 pnpm 严格依赖隔离下的新建项目可正常启动，并保持增删 CSS 变量时的热更新稳定。

- Updated dependencies:
  - @weapp-vite/ast@7.2.1

## 7.2.0

### Minor Changes

- 新增职责独立的 `definePage({ name, meta })` 路由编译宏及 `wevu/router/auto-routes` 纯数据入口。路由声明要求应用内唯一的非空静态 `name`，可选 `meta` 必须是有限静态 JSON 对象；未声明该宏的页面保持未命名。该能力复用现有页面发现、分包、scope、缓存和更新链路生成稳定名称、最终路径及元信息，不恢复已移除的同名页面注册能力，也不解析 `PageMeta.route`；旧名 `definePageRoute` 不提供兼容别名。旧协议的持久化命名记录会随缓存 schema 自动失效并重新扫描，无需手动清理。

  生成声明按路由名称关联并结构化拓宽 `meta`，贯穿导航、守卫、当前路由和动态记录类型，同时保留未命名页面及无生成映射项目的兼容行为。支持小程序和现有 Web 构建目标；路由 `meta.title` 与 `meta.layout` 只是业务数据，不会改变宿主标题或页面 layout。页面元信息与布局继续由 `definePageMeta` 负责，宿主 JSON 由 `definePageJson` 负责，组件选项由 `defineOptions` 负责。

  支持全局无导入 `definePage`，以及从 `wevu/router` 导入（含别名）的宏调用，并正确处理绑定、遮蔽和支持路径中的源位置映射。宏在编译期移除，不提供运行时注册或兜底函数。自动导入声明为 Volar 和 vue-tsc 提供参数补全与类型诊断；公共路由声明类型独立于编译器 AST 依赖。外部 SFC 脚本、alias 和包导出继续保留相对模块引用。既有 `definePageMeta` 的 `layout`（包括 Vue SFC 的动态 `layout.props` 值）和其他字段保持原语义，不会进入路由 `meta`；模板表达式仍交给平台编译链路处理。仅修改路由元信息时同步更新原生增量产物与生成类型，并保留 JSON 元信息的自有键。

  自动路由关闭时清理过期声明与缓存，并串行发布并发刷新结果，避免旧产物覆盖新版本。Web 开发模式在路由元信息或页面拓扑变化时重新加载应用入口，确保活动 Router 使用新快照；Web 扫描完成后原子发布状态，刷新期间和失败后保留完整的上一份虚拟模块。页面新增和删除在 Vite 结构性 HMR 前完成扫描，并在快照发布时同步失效 Web 入口、路由模块及扫描拥有的脚本、模板和 SFC 合成样式，避免入口引用已删除页面、模板保留已删除布局、脚本遗漏新增模板和样式或 SFC 样式缓存滞留。修复 Web 页面未保留原生 `options` 查询参数导致重定向后活动页面状态丢失的问题。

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

- Updated dependencies:
  - @weapp-core/constants@0.2.6
  - @weapp-core/shared@3.2.5
  - @weapp-vite/ast@7.2.0
  - rolldown-require@2.0.32

## 7.1.4

### Patch Changes

- 升级 weapp-tailwindcss 至 5.5.6，同步工作区默认依赖、固定版本回归环境及脚手架模板映射，使新建项目与仓库验证使用一致的 Tailwind 集成版本。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, eslint, lru-cache。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - weapp-vite：dependencies.@babel/preset-env
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 修复连续 HMR 中 App 入口被普通编译脚本覆盖、外部 CSS 变量删除后恢复时模块图漂移，以及开发期复用失效解析上下文的问题，避免注册初始化丢失、页面白屏或后续重建中断。

- Updated dependencies:
  - @weapp-core/constants@0.2.5
  - @weapp-core/shared@3.2.4
  - @weapp-vite/ast@7.1.4
  - rolldown-require@2.0.31

## 7.1.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- 修复动态 `v-bind` 与 `v-on` 参数被误编译为字面属性名和事件名的问题，无法支持的动态名称现在会保留准确源码位置并输出明确诊断。

- 修复 Vue SFC 外部样式中 CSS `v-bind()` 的变量注册、模板注入与外部文件热更新，使其与内联样式保持一致；切换 `style src` 后重新建立依赖基线，避免新样式文件的变量变化复用旧脚本。

- 修复模板内联事件中同名参数或局部变量的写入被错误改写为修改组件 ref 的问题。

- 修复内联事件生成参数被用户回调参数或组件同名绑定捕获的问题，确保循环作用域恢复与事件表达式保持原有语义。解构赋值、模板 this 与循环解析器共享防捕获的生成参数，避免组合使用这些能力时发生错误写回或未定义变量异常。

- 修复 Vue SFC 模板内联事件中对象与数组解构赋值未写回组件状态的问题，支持别名、默认值、剩余元素、局部遮蔽和顶层 ref 目标，并保留 setup let 访问器的闭包写入语义。合并 setup 返回值时保持自有数据属性语义，避免原型同名键改变结果对象的原型或丢失绑定。

- 修复 `v-for` 解构默认值与对象剩余属性的降级语义，并让模拟器事件与 selector dataset 保留整段绑定表达式的值类型，确保模板插值、事件参数和真实运行时一致，同时对无法等价转换的模式输出源码定位诊断。数字循环在应用默认值前保留原有数值项，避免将正常循环项错误替换为默认值。

- 修复 Vue 模板内联表达式跨过普通函数、对象方法和类边界改写动态 `this` 的问题，保留 `map` 的 `thisArg` 以及 `call`、`apply`、`bind` 的原生语义。

- 为不支持的对象形式 `v-bind` 和 `v-on` 输出带源码位置的编译诊断，避免属性与事件被静默丢弃。

- 修复换行符、`defineOptions` 与 JSON 宏预处理后的脚本源码映射，使后续声明准确指向原始 Vue SFC 并保留原始内容。

- 保留仅在增强插槽模板中使用的父组件数据依赖，避免自动 setData 裁剪导致插槽内组件首次挂载收到空值；动态依赖无法完整分析时保留完整快照。

- Updated dependencies:
  - @weapp-core/constants@0.2.4
  - @weapp-core/shared@3.2.3
  - @weapp-vite/ast@7.1.3
  - rolldown-require@2.0.30

## 7.1.2

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@7.1.2

## 7.1.1

### Patch Changes

- 修复 wevu 把 `(a ?? []).length` 这类表达式编成非法 WXML `(expr).length` 的问题。Vue 模板和 JSX 现在都会把括号后的成员访问回退到 JS runtime binding。

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- Updated dependencies:
  - @weapp-core/constants@0.2.3
  - @weapp-core/shared@3.2.2
  - @weapp-vite/ast@7.1.1
  - rolldown-require@2.0.29

## 7.1.0

### Minor Changes

- 让 `@wevu/compiler` 在同一次模板编译中生成并消费版本化 Binding Manifest，移除 `weapp-vite` 对生成模板和脚本的 binding 二次解析；完整编译 IR 现在包含逐 dependency 更新策略和显式作用域关系，覆盖 CSS 变量样式状态、自定义指令、组件 `v-model` 修饰符及内建 template 属性等编译器生成的 mustache，且不完整清单不会启用自动 `setData.pick`。组件脚本仅注入运行时所需的精简 manifest，开发态再附加源码位置；跨文件 JSX binding 也会保留各自的源码归属和正确重映射位置。同时让 Wevu 的 `setData` 诊断按 binding id、输出路径和源码位置归因，并继续保留现有 snapshot/diff 正确性 fallback。`ScopedSlotComponentAsset` 现在直接提供必需的 `script` 与 `bindingManifest`，并移除旧的 `classStyleBindings`、`inlineExpressions`、`templateRefs` 侧通道；编译器消费者应直接 emit 新的完整资源。

  开发态 binding 源码位置保留原文件的 CRLF 源码偏移，不再使用编译中间态规范化后的换行重新计算所属源文件位置。

### Patch Changes

- 新增适用于静态 WXML 数据绑定的 `useAsyncDerivation()`，统一首次加载、保留旧值刷新、错误、竞态取消与作用域销毁状态，并让根入口导入稳定路由到独立响应式产物。

  终态观察者抛错时仍然结算所有 refresh 等待者，并把 Promise 的 then 访问与接管隔离在响应式依赖收集之外；带有自定义 then 访问器的原生 Promise 同样遵循异步错误契约。

  异步派生状态按每个 `status` 字面量独立建模，使条件分支和 `Extract` 等类型工具都能准确收窄状态对应的值。

- 修复条件分支内的运行时模板表达式提前求值问题，避免未显示的节点和插槽访问空值或触发函数调用。普通节点和具名插槽模板统一保持 v-if、v-else-if、v-else 的短路顺序，并正确处理循环键投影与作用域插槽的实例边界。

- 修复 Vue SFC 中显式 `defineOptions` 被全局组件默认值覆盖的问题，保留组件样式隔离与全局类选项的覆盖顺序，并输出可静态确认的组件样式选项供构建流程判断页面样式依赖。

- 修复多层 `v-for` 中复杂 key 投影与普通循环交错时的数据源访问错误。购物车等嵌套列表现在能正确读取原始业务数据，支持数组、对象及解构别名，并在列表填充、替换和清空后正确更新。

- 修复 Vue SFC 的 `defineOptions` 静态求值将 `i18n.behavior` 或命名空间成员错误序列化为构建占位对象的问题，保留真实运行时行为引用，避免微信开发者工具拒绝组件注册。

- 修复 JSX/TSX setup render 闭包中的 ref 在小程序数据解包后仍按 `value` 字段读取，导致计数、属性和循环内容为空的问题。模板与绑定清单统一使用解包后的路径，同时保留普通对象字段、循环局部变量及 JavaScript 事件闭包语义。

- 重构 Wevu 可选运行时能力的安装边界：编译产物会按模板元数据和应用选项显式安装所需能力，未使用 patch、模板 ref、内联事件、高频告警、作用域插槽或 layout 的小程序不再携带对应实现；公开 `wevu` 入口继续保留原有动态配置行为。

  能力分析沿用配置初始化表达式所属的词法作用域，不再被调用位置的同名局部变量误导；提取后的作用域插槽组件也会依据自身 layout host 元数据安装 layout 能力。

  按需 patch 与 diff 共用宿主提交跟踪，保证 setData 派发期间新增的 computed 变更不会丢失；清空模板 ref 绑定时会使旧异步查询失效，避免实例 `$nextTick` 读到已移除的引用。

- 保留微信样式中的嵌套 CSS 变量回退与动态覆盖，修复 Tailwind 行高、渐变及 Wot 主题变量被错误替换为默认值的问题。

- 修复编译器并发读取文件时旧请求可能覆盖最新缓存内容的问题。文件签名与读取内容配对保存，缓存失效后尚未完成的旧读取不再重新填充缓存，避免快速编辑和恢复时复用过期源码。Vue SFC 描述符按实际解析源码与选项复用，修复同时间戳等长替换、显式源码和并发读取时新源码与旧描述符不一致的问题。

- 将 Wevu 的 JSX 原生元素类型改由微信、支付宝、抖音及三端公共子路径分别持有。中性入口不再默认暴露微信原生标签，旧的根入口平台类型、HTML 别名、原始宿主事件名和宽泛属性签名已移除；项目配置会按目标平台选择对应的类型入口，运行时渲染结果不变。

  自动导入的普通与泛型 Vue SFC 保留源文件必填属性、事件参数和 JSX 宿主属性，便携类型提取正确识别泛型、mapped 与 infer 的局部作用域；同时补齐 picker 数组类型、抖音 picker 的模式与日期时间属性，并同步 HTML 提示元数据及 TSX 类型回归覆盖。

  完整执行发布入口的 TypeScript 与 TSX 类型回归，补齐只读返回值、空 setup 组件实例、宿主查询类型导出及 Store action 订阅上下文的类型契约；自动导入声明通过真实 SFC/TSX 消费者验证，不再依赖生成器内部 helper 文本。

- 修复 TypeScript SFC 中显式 this 参数在类型擦除后残留为非法 JavaScript 的问题。生命周期回调、普通函数和对象或类方法现在会正确移除仅用于类型检查的 this 参数，保留函数体中的实际 this 访问。

- Updated dependencies:
  - @weapp-core/constants@0.2.2
  - @weapp-vite/ast@7.1.0

## 7.0.4

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, happy-dom, pkg-types, postcss, postcss-selector-parser, sass, sass-embedded, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- Updated dependencies:
  - @weapp-vite/ast@7.0.4

## 7.0.3

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.1
  - @weapp-vite/ast@7.0.3

## 7.0.2

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@7.0.2
  - rolldown-require@2.0.28

## 7.0.1

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.2.1
  - @weapp-vite/ast@7.0.1

## 7.0.0

### Major Changes

- 将模板与 JSX 的 `warnings` 升级为带 code、severity 和 loc 的结构化 `diagnostics`，并支持完整 SFC 源码定位。同步补充 Vue 语义对齐与 fuzz 回归，移除无稳定收益的 native SFC 接入，优化诊断热路径和编译器分发体积。

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@7.0.0

## 6.25.1

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@6.25.1

## 6.25.0

### Minor Changes

- 将 SFC HMR 语义下沉到 `@wevu/compiler`，新增 script、template、style、config block 级签名与变更分类，并扩展可选 native 载荷保持同构回退。`weapp-vite` 仅保存编译器快照并继续通过 `ModuleGraphService` 传播失效；脚本文本候选分析统一由 `@weapp-vite/ast` 提供。

### Patch Changes

- 修复 Wevu 组件 camelCase props 和事件未统一映射到小程序 kebab-case 宿主名称的问题，确保 `quantityChange` 能匹配 `@quantity-change`，同时保留 `update:modelValue` 等带冒号事件的既有命名语义。

- Updated dependencies:
  - @weapp-vite/ast@6.25.0

## 6.24.0

### Patch Changes

- 将包主页、随包文档、脚手架默认链接与小程序 JSON Schema 地址统一迁移到 `vite.weapp.dev`，确保新生成项目和公开元数据使用新的文档主域名。

- Updated dependencies:
  - @weapp-vite/ast@6.24.0
  - rolldown-require@2.0.27

## 6.23.0

### Patch Changes

- 修复 Wevu 模板中 `v-for` 使用嵌套或复杂 `:key` 表达式时被截断的问题。编译器现在会自动生成带内部基础类型 key 的列表投影，覆盖父子多层、兄弟、对象映射、解构循环和基础类型列表，并在用户数据占用 `__wv_key_*` / `__wv_value_*` 保留字段时输出明确诊断。mpcore 同步按循环作用域解析自定义组件事件的动态 dataset，保持 headless 与真实宿主语义一致。

- 完善 glass-easel 全链路兼容：补齐宿主 JSON schema 与显式启用配置，统一 WXML 序列化和旧指令归一化，新增 `wv analyze --glass-easel-check` 稳定诊断，并扩展组件泛型、插件产物与 DevTools/headless 插件运行时回归。WebView glass-easel 保持为基础库 `3.8.12` 以上由用户主动开启的兼容方案，脚手架不默认启用。

- Updated dependencies:
  - @weapp-core/shared@3.2.0
  - @weapp-vite/ast@6.23.0

## 6.22.0

### Minor Changes

- 新增可脱离 Vite 使用的 `@weapp-vite/i18n` 运行时、编译器、原生 catalog 命令和微信构建 npm 入口。运行时统一采用 `createI18n()` 工厂实例和 `i18n.global`，通过 `i18n.behavior` 接入组件、通过 `i18n.page()` 适配传统 Page，并移除未发布的旧 singleton 入口；weapp-vite 同时提供 locale JSON 扫描校验、简单占位符预编译、WXS 模板改写、HMR，以及主包、普通分包和独立分包的资产与实例边界。

- 新增 Wevu 兼容性清单与静态 API 防护，补齐 SFC scoped、CSS Modules 和 CSS `v-bind()` 的编译及运行时桥接，并同步模板、网站和迁移文档。

### Patch Changes

- 修复 Vue 与 JSX 模板中的 JavaScript 数字字面量被原样输出到 WXML 的问题。编译时会将二进制、八进制、十六进制和带分隔符的 Number 转为十进制，并按小程序数据边界安全转换 BigInt，避免模板编译错误和精度丢失。

- Updated dependencies:
  - @weapp-core/constants@0.2.0
  - @weapp-vite/ast@6.22.0

## 6.21.0

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@6.21.0

## 6.20.5

### Patch Changes

- 升级工作区非 TypeScript 依赖并同步公共包的发布意图，覆盖 SWC、Vue tooling、Tailwind CSS、dayjs 等版本；同时兼容 SWC 1.16 函数体 AST 结构和 weapp-tailwindcss 5.3 的 Skyline 样式入口。

- 将 uview-plus 兼容基线升级至 3.8.108，补充小说阅读器与增强 Tabs 的自动导入和全运行时测试矩阵，同步新版小程序兼容补丁，并确保 Options API 局部 SFC 组件入口在并发构建中稳定注册和解析。

- 升级除 TypeScript 外的工作区依赖，同步 Oxc、Rolldown、SWC、Sass、weapp-tailwindcss 与脚手架模板依赖基线，并保持构建产物使用一致版本。

- Updated dependencies:
  - @weapp-vite/ast@6.20.5
  - rolldown-require@2.0.26

## 6.20.4

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@6.20.4

## 6.20.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.20.3`

## 6.20.2

### Patch Changes

- 🐛 **统一 Rolldown 依赖的 workspace catalog 引用，避免 pnpm 更新后将 catalog 协议写回为固定版本；同时同步 magic-string、sass-embedded 及相关构建依赖版本，并更新脚手架模板 catalog。** [`b8e2739`](https://github.com/weapp-vite/weapp-vite/commit/b8e2739f3d72bcc939146d1e744ef2a341f25423) by @sonofmagic

- 🐛 **修复 Vue 模板中 optional chaining 嵌套在空值合并表达式时未被降级的问题，确保生成的 WXML 不再包含小程序不支持的 `?.`。** [#808](https://github.com/weapp-vite/weapp-vite/pull/808) by @sonofmagic

- 🐛 **默认将 Vue 模板中的 PascalCase 组件标签及其自动生成的 `usingComponents` 配置转换为 kebab-case，避免微信开发者工具因 WXML 标签含大写字母而无法识别。** [#809](https://github.com/weapp-vite/weapp-vite/pull/809) by @sonofmagic
- 📦 **Dependencies** [`b8e2739`](https://github.com/weapp-vite/weapp-vite/commit/b8e2739f3d72bcc939146d1e744ef2a341f25423)
  → `rolldown-require@2.0.25`, `@weapp-core/shared@3.1.1`, `@weapp-vite/ast@6.20.2`

## 6.20.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.20.1`

## 6.20.0

### Patch Changes

- 🐛 **支持从相邻 JSX/TSX 模块导入并复用静态 JSX 片段、JSX 工厂函数以及经过 barrel 文件 re-export 的 JSX 片段。编译器升级到 `@vue/babel-plugin-jsx 3.0.0`，在生成 WXML 前完成静态分析，并将无法静态映射的闭包、model、slot、spread 和动态组件交给结构化 Wevu island runtime；Vue SFC 的 `<script setup lang="js|ts|jsx|tsx">` 与普通 JSX/TSX script 也进入同一编译流程。** [#791](https://github.com/weapp-vite/weapp-vite/pull/791) by @sonofmagic

- 🐛 **修复 JSX/TSX 动态属性表达式中的字符串引号导致生成的 WXML 无法编译、dynamic island 模板自递归被微信运行时截断、模拟器未展开 WXML template 调用，以及 `weapp-ide-cli --help` 被错误透传到微信 CLI 的问题。** [`952d280`](https://github.com/weapp-vite/weapp-vite/commit/952d2801c97c962448348acd92b8a57ecd151662) by @sonofmagic

- 🐛 **补充 wevu JSX/TSX 编译、运行时和 HMR 回归测试覆盖。** [`187e12c`](https://github.com/weapp-vite/weapp-vite/commit/187e12c85876163b7283eb26f53e4ebe948c467f) by @sonofmagic
- 📦 **Dependencies** [`e5a8f23`](https://github.com/weapp-vite/weapp-vite/commit/e5a8f23e9bdceadaaebc0c9d747303ba221b42b8)
  → `@weapp-core/constants@0.1.17`, `@weapp-vite/ast@6.20.0`

## 6.19.4

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.19.4`

## 6.19.3

### Patch Changes

- 🐛 **自动补充依赖升级发布记录。** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de) by @sonofmagic
  涉及包：
  - @weapp-vite/web：dependencies.postcss-selector-parser、dependencies.rolldown
  - @wevu/compiler：dependencies.postcss-selector-parser
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - rolldown-require：peerDependencies.rolldown
  - weapp-vite：dependencies.rolldown
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板
- 📦 **Dependencies** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de)
  → `rolldown-require@2.0.24`, `@weapp-vite/ast@6.19.3`

## 6.19.2

### Patch Changes

- 📦 **Dependencies** [`b055929`](https://github.com/weapp-vite/weapp-vite/commit/b055929f8c18a2a9be800eff88f8f7806a9a4f46)
  → `@weapp-core/constants@0.1.16`, `@weapp-vite/ast@6.19.2`

## 6.19.1

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [#772](https://github.com/weapp-vite/weapp-vite/pull/772) by @sonofmagic
  - 默认 catalog 变更键：@types/semver, @vue/language-core, @wot-ui/ui, oxc-parser, oxc-walker, postcss, rolldown, tailwind-variants, tsx, vite, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
- 📦 **Dependencies** [`c7d8514`](https://github.com/weapp-vite/weapp-vite/commit/c7d85143aeb5edaaf5d1902a8bd3d5fe09ef570e)
  → `@weapp-vite/ast@6.19.1`, `rolldown-require@2.0.23`

## 6.19.0

### Minor Changes

- ✨ **新增实验性的 uni-app Vue SFC 组件库兼容层与 `WotUiResolver()`，支持显式白名单依赖的条件编译、外部组件图、样式资源和双端注册，并补齐 Wot UI 2.2.0 全部 99 个公开组件在微信小程序、Web 与 headless 运行时所需的编译和运行时语义。外部组件产物使用微信允许的稳定目录名，避免组件文件因命中双下划线保留目录规则而被开发者工具忽略。** [#757](https://github.com/weapp-vite/weapp-vite/pull/757) by @sonofmagic

### Patch Changes

- 🐛 **新增 uview-plus 3.8.86 全组件解析器与三端兼容示例，并完善 uni-app SFC 的条件编译、sidecar、Web 子组件解析、样式预处理和 headless 宿主 API 兼容。** [#758](https://github.com/weapp-vite/weapp-vite/pull/758) by @sonofmagic

- 🐛 **修复真实微信开发者工具自动化中的会话复用、页面重启、日志收集与截图清理稳定性问题，避免 `forwardConsole` 重复连接现有会话，并降低完整 IDE E2E 在组件库和 GitHub issue 回归场景中的重复启动成本。** [#770](https://github.com/weapp-vite/weapp-vite/pull/770) by @sonofmagic

- 🐛 **扩展 Web runtime 对原生小程序与 wevu Vue SFC 项目的自动扫描、编译和宿主初始化能力，为全部内置模板提供统一的 Web 开发与构建命令，并通过工作区生产构建及 Playwright 矩阵持续验证浏览器运行链路。** [#756](https://github.com/weapp-vite/weapp-vite/pull/756) by @sonofmagic
- 📦 **Dependencies** [`878073f`](https://github.com/weapp-vite/weapp-vite/commit/878073f8819a21f7e6baa96d13cf3f7e552d2158)
  → `@weapp-core/constants@0.1.15`, `@weapp-vite/ast@6.19.0`, `@weapp-core/shared@3.1.0`

## 6.18.7

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.18.7`

## 6.18.6

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.18.6`

## 6.18.5

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b) by @sonofmagic
  - 默认 catalog 变更键：@vue/language-core, oxc-parser, postcss, rolldown, sass, stylelint, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
  - 同时适配 Monaco Editor 0.56 的 worker 公开入口，恢复 Dashboard 构建。

- 🐛 **引入声明式 runtime provider 契约，让原生小程序、wevu Vue SFC 与 Web 构建通过稳定虚拟入口选择各自运行时，并在入口缺失或契约版本不匹配时给出明确诊断。** [#736](https://github.com/weapp-vite/weapp-vite/pull/736) by @sonofmagic
- 📦 Updated 4 dependencies [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.18.5`, `rolldown-require@2.0.22`, `@weapp-core/constants@0.1.14`, `@weapp-core/shared@3.0.6`

  </details>

## 6.18.4

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2) by @sonofmagic
  - 默认 catalog 变更键：@vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, autoprefixer, oxc-parser, rolldown, vite, vue, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
- 📦 **Dependencies** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2)
  → `@weapp-vite/ast@6.18.4`, `rolldown-require@2.0.21`

## 6.18.3

### Patch Changes

- 🐛 **优化 Vue SFC 页面配置热更新：仅修改 JSON 宏或 `<json>` 时复用已编译的脚本、模板与样式结果，避免重复执行完整 Vue 编译，并在混合变更或缓存不可用时自动回退。** [#719](https://github.com/weapp-vite/weapp-vite/pull/719) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.18.3`

## 6.18.2

### Patch Changes

- 📦 **Dependencies** [`511dd9f`](https://github.com/weapp-vite/weapp-vite/commit/511dd9f9eae061d68342c21175d792b9cc44c0b5)
  → `@weapp-core/constants@0.1.13`, `@weapp-vite/ast@6.18.2`

## 6.18.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.18.1`

## 6.18.0

### Minor Changes

- ✨ **升级 Vue SFC 与 Wevu 编译热路径：共享 SFC parse、组件元信息、模板标签和 props 分析结果，为静态 JSON 宏与 defineOptions 提供直接快路径，并在默认关闭 sourcemap 时跳过无用映射生成。连续 HMR、自动导入和多组件页面会减少重复 Vue/Babel 解析；同时修复普通 TypeScript 泛型箭头函数被误判为 JSX，以及路由成功导航后 currentRoute 与 from 状态未及时同步的问题。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

### Patch Changes

- 🐛 **修复微信开发者工具真实运行时中的插件页面识别、插件路由跳转、选择器查询、WXML 读取与页面栈切换稳定性，并确保 Wevu 组件注册在默认导出前完成。IDE 自动化现在会对受限协议提供明确的降级证据，同时保留真实路由、DOM 状态和构建产物验收。** [`99a816a`](https://github.com/weapp-vite/weapp-vite/commit/99a816ab79b0d93aed711a5b54f4ae4b0a4a86e3) by @sonofmagic
- 📦 **Dependencies** [`da04b13`](https://github.com/weapp-vite/weapp-vite/commit/da04b1334bd47f5b7182f61b17e66908aad9ca3f)
  → `rolldown-require@2.0.20`, `@weapp-vite/ast@6.18.0`

## 6.17.8

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.8`

## 6.17.7

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.7`

## 6.17.6

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.6`

## 6.17.5

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.5`

## 6.17.4

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.4`

## 6.17.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.3`

## 6.17.2

### Patch Changes

- 📦 **Dependencies** [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  → `@weapp-core/shared@3.0.5`, `@weapp-vite/ast@6.17.2`

## 6.17.1

### Patch Changes

- 📦 **Dependencies** [`ba39ecc`](https://github.com/weapp-vite/weapp-vite/commit/ba39ecc7ca44117428bf8fba9a19c4684d0623dc)
  → `@weapp-vite/ast@6.17.1`

## 6.17.0

### Minor Changes

- ✨ **升级 Babel 相关依赖到 8.x，并同步适配 Babel 8 的 AST 与 ESM 导出变化。WXS 转换继续保持 CommonJS/ES5 输出，Vue SFC 编译和 VS Code 扩展中的动态 import、泛型剥离、可选链调用识别、组件宏元数据提取和脚手架依赖目录也同步兼容新的 Babel 行为。** [#690](https://github.com/weapp-vite/weapp-vite/pull/690) by @sonofmagic

### Patch Changes

- 📦 **Dependencies** [`1913990`](https://github.com/weapp-vite/weapp-vite/commit/1913990553bbe8da9bb2ba577db8a35d337a77c3)
  → `@weapp-vite/ast@6.17.0`

## 6.16.47

### Patch Changes

- 🐛 **优化 wevu 页面特性收集的 AST 热路径：无关源码先通过统一文本预检早退，OXC 模式下复用一次 module analysis 同时覆盖 `wevu` 与 `wevu/internal-runtime`，避免内部运行时导入触发重复解析。** [`14fef78`](https://github.com/weapp-vite/weapp-vite/commit/14fef78fae60b55f7b2d2b4272deeb8974526677) by @sonofmagic

- 🐛 **优化 OXC AST 引擎下的 wevu 页面特性预检：命中组件工厂调用时直接复用 OXC AST 抽取 options 对象，避免再次进入 Babel 解析链路，降低 HMR 分析阶段的重复解析成本。** [`22a7e72`](https://github.com/weapp-vite/weapp-vite/commit/22a7e7241851ab9b775d9cb868034b3f568132bb) by @sonofmagic
- 📦 **Dependencies** [`dda8c7a`](https://github.com/weapp-vite/weapp-vite/commit/dda8c7a917017407e314839a9799b0faf13f5a8a)
  → `@weapp-vite/ast@6.16.47`

## 6.16.46

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.46`

## 6.16.45

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.45`

## 6.16.44

### Patch Changes

- 🐛 **升级 workspace catalog 中的 rolldown、Vue、esbuild、sass 与 weapp-tailwindcss 版本，并同步 create-weapp-vite 模板 catalog。安装阶段现在会禁用 pnpm 11 的 optimistic repeat install 早退，确保重新执行 `pnpm i` 时仍会刷新受管 catalog 与 package.json 引用。** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d) by @sonofmagic

- 🐛 **移除仅用于模板自动注册的小程序组件脚本占位标识，减少 `<script setup>` 组件导入生成的运行时代码体积；当脚本中真实引用该组件变量时仍会保留原始导入。** [`6fee6d8`](https://github.com/weapp-vite/weapp-vite/commit/6fee6d89cba631b7071031a6cdecad53625a2b84) by @sonofmagic

- 🐛 **修复 wevu 页面布局、作用域插槽和无脚本组件在真实小程序运行时中的输出稳定性，并增强 DevTools 自动化连接、截图和 HMR fixture 的清理与恢复，避免 IDE 全量回归受残留会话或脏 fixture 状态影响。** [#679](https://github.com/weapp-vite/weapp-vite/pull/679) by @sonofmagic

- 🐛 **修复仅使用 `<script setup>` 的 wevu 组件在构建时缺少默认导出的问题，避免页面通过默认导入引用组件时触发 bundler 的 missing export 错误。** [#678](https://github.com/weapp-vite/weapp-vite/pull/678) by @sonofmagic
- 📦 **Dependencies** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d)
  → `rolldown-require@2.0.19`, `@weapp-vite/ast@6.16.44`

## 6.16.43

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.43`

## 6.16.42

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.42`

## 6.16.41

### Patch Changes

- 🐛 **修复 wevu 在 performance 模式下 scoped slot 与默认 slot 首屏同步失败的问题，确保插槽 owner 与静态 slot 元数据在真实小程序运行时稳定传递，并避免 prop-backed 插槽组件触发运行时循环更新；同时增强微信开发者工具 IDE e2e 的模拟器启动失败恢复能力，在 DevTools 内部缓存状态损坏时自动清理并重试。Vue SFC 模板编译现在会将静态对象字面量 prop 直接输出为小程序 WXML 对象表达式，并且仅在全部 slot 元数据无条件、slot 名可作为普通标识符输出时静态内联 `vueSlots`，其他动态、条件、循环或非标识符 slot 名继续使用运行时绑定，避免微信 IDE 无法解析 computed object key。** [#669](https://github.com/weapp-vite/weapp-vite/pull/669) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.41`

## 6.16.40

### Patch Changes

- 🐛 **修复 `<json lang="ts">`、JSON 宏和 `defineOptions` 在执行临时 TypeScript 配置模块时，Vite 8/OXC 可能因为临时文件不属于任何 tsconfig 而构建失败的问题。** [`33a2602`](https://github.com/weapp-vite/weapp-vite/commit/33a2602eec27d1950d72ad5a05fb8dd0e9c1eb12) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.40`

## 6.16.39

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.39`

## 6.16.38

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.38`

## 6.16.37

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.37`

## 6.16.36

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.36`

## 6.16.35

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.35`

## 6.16.34

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.34`

## 6.16.33

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.33`

## 6.16.32

### Patch Changes

- 🐛 **修复嵌套 scoped slot 中纯原生默认内容被额外编译为 generic slot 组件后在微信开发者工具中可能卡死的问题，并避免 scoped slot 桥接字段继续发布为嵌套 owner snapshot。同步发布 create-weapp-vite，保持脚手架模板依赖版本与本次修复一致。** [`41d4cc2`](https://github.com/weapp-vite/weapp-vite/commit/41d4cc2eeeb9c3f077d1584acb08c83c5a2868a9) by @sonofmagic

- 🐛 **增强 `<script setup>` 中 `defineProps` 声明 `id/class/slot` 时的编译期提示，warning 现在会带上 SFC 文件路径与行列号，方便从终端或 IDE 日志一键定位到需要修改的位置。** [#646](https://github.com/weapp-vite/weapp-vite/pull/646) by @sonofmagic

- 🐛 **优化 wevu 编译产物的内部运行时导入，将响应式 API 与模板 helper 分流到更小的内部入口，避免从 `wevu` 导入 `ref`、`nextTick`、`normalizeClass` 等轻量能力时固定拉入完整组件运行时 vendor。同步发布 create-weapp-vite，保持脚手架模板依赖版本与本次修复一致。** [#641](https://github.com/weapp-vite/weapp-vite/pull/641) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.32`

## 6.16.31

### Patch Changes

- 🐛 **修复开发态新增自动导入 Vue SFC 组件时，组件入口可能已被标记为 loaded 导致模板产物没有重新生成的问题。** [#638](https://github.com/weapp-vite/weapp-vite/pull/638) by @sonofmagic
  - 修复开发态 HMR 新 bundle 复用旧 SFC asset 缓存时，slot fallback wrapper / shared template 等运行时资产可能没有重新 emit，导致微信 DevTools 偶发找不到产物文件的问题。
  - 修复 wevu 运行时 setData 调度与 diff 处理中对象判定缓存不稳定的问题，降低运行时更新开销。
  - 修复模板运行时表达式中成员链 ref 没有在使用前解引用的问题，避免 `JSON.stringify(query.data)` 这类表达式在小程序运行时误序列化 ref 对象。
  - 修复 wevu 模板运行时绑定在 setup 执行前参与原生初始 computed 预计算时提前求值的问题，并补充 vue-query IDE 运行时错误回归用例。
  - 同步发布 create-weapp-vite，保持脚手架模板依赖的 weapp-vite 版本与本次修复一致。
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.31`

## 6.16.30

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.30`

## 6.16.29

### Patch Changes

- 🐛 **优化 Vue SFC 具名插槽 fallback wrapper 的产物稳定性：微信平台内部 `virtualHost` wrapper 改为固定输出到根级内部组件路径，并优先通过 `app.json` 全局注册，减少页面和组件 JSON 的重复变更；同时允许显式配置 `slot-wrapper="block"`，默认策略仍保持更稳妥的内部 wrapper。** [#636](https://github.com/weapp-vite/weapp-vite/pull/636) by @sonofmagic
- 📦 **Dependencies** [`6e5604f`](https://github.com/weapp-vite/weapp-vite/commit/6e5604fd86e11a6921b5eca4722d145dab1c8a1d)
  → `@weapp-core/constants@0.1.12`, `@weapp-vite/ast@6.16.29`

## 6.16.28

### Patch Changes

- 🐛 **微信平台普通具名插槽转发 `<slot />` 时，默认改用内部 `virtualHost` 组件作为 fallback wrapper，减少旧版 `view` wrapper 对布局的影响；同时新增 `weapp.vue.template.slotFallbackWrapperStrategy: 'view'` 作为回退选项，显式 `slotFallbackWrapper` 配置仍保持原有行为。** [#631](https://github.com/weapp-vite/weapp-vite/pull/631) by @sonofmagic

- 🐛 **在 `<script setup>` 的 `defineProps` 中声明 `id`、`class` 或 `slot` 时发出编译期提示，提醒迁移用户避开小程序 properties 中可能无法正确取值的保留属性名；`style`、`hidden`、`data-*`、`mark:*` 经真实 IDE e2e 验证可作为 prop 传入，不纳入提示范围。** [#629](https://github.com/weapp-vite/weapp-vite/pull/629) by @sonofmagic
- 📦 **Dependencies** [`578fed1`](https://github.com/weapp-vite/weapp-vite/commit/578fed1b2a1f140eaf6bda433405a97cce49c20d)
  → `@weapp-core/constants@0.1.11`, `@weapp-vite/ast@6.16.28`

## 6.16.27

### Patch Changes

- 🐛 **修复带作用域参数的 `<slot name="...">` 输出只保留泛型作用域插槽、丢失原生命名 slot 投影兜底的问题，确保微信开发者工具中没有作用域 owner 时仍能显示默认 fallback 内容。** [`ad06bcd`](https://github.com/weapp-vite/weapp-vite/commit/ad06bcd846fe3f5b38152622f73cd190409b74a3) by @sonofmagic

- 🐛 **修复 `toRefs(props)` 解构出的 props 绑定未被识别为 props 派生字段的问题，避免组件把大 props 误当成本地 setup 状态回写；同时将 TDesign retail 模板默认切回 WebView 渲染，提升微信开发者工具预览和 IDE e2e 的稳定性。** [`8bd76d0`](https://github.com/weapp-vite/weapp-vite/commit/8bd76d03b575e01f6ae7f7322c3782a0b8df98b2) by @sonofmagic
- 📦 **Dependencies** [`3a15fb1`](https://github.com/weapp-vite/weapp-vite/commit/3a15fb1fc0263577e01594f4886ca943c77428b0)
  → `rolldown-require@2.0.18`, `@weapp-vite/ast@6.16.27`

## 6.16.26

### Patch Changes

- 🐛 **修复 Vue SFC 内联事件表达式中函数调用目标被误补 `.value` 的问题，保留 `handle(count)` 这类调用里的函数目标，同时继续对 ref 参数读取和赋值目标写回 `.value`。** [`163b3ef`](https://github.com/weapp-vite/weapp-vite/commit/163b3ef6a7e423f1c04a5ac4274d0a075e890778) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.26`

## 6.16.25

### Patch Changes

- 🐛 **修复 Vue SFC 内联事件表达式中 `<script setup>` 顶层 ref 赋值没有写回 `.value` 的问题，覆盖自增、自减、复合赋值、普通赋值、三元表达式、逗号表达式、函数参数和对象简写等 Vue 3 常见写法，避免小程序运行时点击事件无法正确更新响应式状态。** [#622](https://github.com/weapp-vite/weapp-vite/pull/622) by @sonofmagic

- 🐛 **修复增强作用域插槽中 `v-for` 读取父级数据时的初始化报错，避免 `__wvOwner` 尚未绑定时输出模板数据源执行失败。同时延后 `setup` 方法注入前的首次模板快照，减少 IDE 真实运行时中的模板表达式和插槽投影告警。** [#617](https://github.com/weapp-vite/weapp-vite/pull/617) by @sonofmagic

- 🐛 **调整 `useTemplateRef()` 的模板 ref 元数据，仅保留基于 class 的 `selector` 作为节点定位入口，不再为普通模板 ref 自动生成或暴露额外 `id`，并同步收敛共享常量导出。** [#620](https://github.com/weapp-vite/weapp-vite/pull/620) by @sonofmagic

- 🐛 **修复命名插槽中透传默认 `<slot />` 时生成无效 `<slot slot="...">` 的问题，改为保留可被微信小程序识别的容器投影结构，并支持通过全局配置或组件内静态属性为不同组件、不同具名插槽自定义 fallback wrapper。全局规则里的 `component` 匹配模板标签名，`componentName` 可匹配子组件静态 `defineOptions({ name })`，单个 slot 也可以把 `slot-wrapper` 写在 `<template #xxx>` 上就近覆盖。** [#618](https://github.com/weapp-vite/weapp-vite/pull/618) by @sonofmagic
- 📦 **Dependencies** [`492e5ee`](https://github.com/weapp-vite/weapp-vite/commit/492e5ee9465456992d6ff248077436f8a4dba710)
  → `@weapp-core/constants@0.1.10`, `@weapp-vite/ast@6.16.25`

## 6.16.24

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.24`

## 6.16.23

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.23`

## 6.16.22

### Patch Changes

- 🐛 **修复增强作用域插槽在属性 observer 早于 attached 触发时，运行时计算绑定无法读取 `__wvSlotPropsData` / `__wvOwner` 的问题，避免首页 `KpiBoard` 这类 `#items` + `v-for` 场景初次渲染时出现 `Cannot read property 'items' of undefined`。同时作用域插槽 props 尚未同步时，编译器生成的 scoped slot `v-for` 数据源保护会先按空列表处理，不再把初始化时序记录为模板运行时错误。** [`434c3c8`](https://github.com/weapp-vite/weapp-vite/commit/434c3c86984651daf49dbf9344456790882e2c22) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.22`

## 6.16.21

### Patch Changes

- 🐛 **修复 `<script setup>` 中 props 解构别名与同名 setup 绑定混用时的运行时和编译期分层问题，保证 props 别名、setup 本地状态与原始 props 可以分别更新，并让 issue #600 的页面在 IDE 与生成产物中保持一致。同时让 class/style/v-show 运行时 fallback 在首帧对象尚未就绪时静默回退，避免 issue #322 场景在 IDE 控制台输出模板表达式异常。** [#606](https://github.com/weapp-vite/weapp-vite/pull/606) by @sonofmagic

- 🐛 **增强原生小程序渐进迁移到 weapp-vite 的项目 skill，补充工具链优先接入、原生页面与 Vue SFC 共存、分波次迁移、回滚边界和验证矩阵说明，方便既有小程序在不一次性重写的前提下逐步采用现代化工程链路。** [`f3868b2`](https://github.com/weapp-vite/weapp-vite/commit/f3868b23d1483ab7d9af14f78d11ac914a368f78) by @sonofmagic
- 📦 **Dependencies** [`52fc0f7`](https://github.com/weapp-vite/weapp-vite/commit/52fc0f7ea021ac89ea43e58f939d99e9683e39e3)
  → `@weapp-core/constants@0.1.9`, `@weapp-vite/ast@6.16.21`

## 6.16.20

### Patch Changes

- 🐛 **修复模板中名为 `data` 的 props 在自动 class/style 或复杂绑定 computed 中被误解析为运行时 state 别名的问题，确保 `data.xxx` 会优先读取同名 props。** [#604](https://github.com/weapp-vite/weapp-vite/pull/604) by @sonofmagic

- 🐛 **修复 `defineProps` 解构重命名后模板直出表达式仍访问本地别名的问题，确保模板插值、普通属性绑定与自动 computed 均能读取原始 prop。** [`c90a70d`](https://github.com/weapp-vite/weapp-vite/commit/c90a70d63a31814216d711229ad122f07f294114) by @sonofmagic

- 🐛 **修复 `<script setup>` 中 `defineProps` 解构重命名后，模板运行时绑定和自动生成的 class/style computed 无法读取原始 prop 值的问题。** [#602](https://github.com/weapp-vite/weapp-vite/pull/602) by @sonofmagic

- 🐛 **修复同名 `slot` 在 `v-if` / `v-else` 条件分支中的输出错误，确保具名插槽的两个分支都会按条件保留，不再把 `v-else` 分支拍平成普通节点。** [#601](https://github.com/weapp-vite/weapp-vite/pull/601) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.20`

## 6.16.19

### Patch Changes

- 🐛 **修复 WXML 格式化时属性值内的 `>` 被误判为标签结束的问题，避免 `->` 等内容导致生成的组件属性被拆行并触发小程序编译错误。** [`2a803b0`](https://github.com/weapp-vite/weapp-vite/commit/2a803b0ca8ed137fba09595b20e81013db304b9a) by @sonofmagic
- 📦 **Dependencies** [`7ad96ca`](https://github.com/weapp-vite/weapp-vite/commit/7ad96ca963731768a386571865053649c67faf69)
  → `rolldown-require@2.0.17`, `@weapp-vite/ast@6.16.19`

## 6.16.18

### Patch Changes

- 🐛 **为模板运行时 computed 绑定补充错误日志，当调用表达式、class/style 或 v-for 数据源在小程序运行时求值失败时，通过 `console.error` 输出绑定名、原始表达式和异常对象，避免关闭作用域插槽后迁移遗漏的 computed 被静默吞掉。** [#589](https://github.com/weapp-vite/weapp-vite/pull/589) by @sonofmagic

- 🐛 **移除组件函数 prop 的名称猜测规则，普通成员绑定如 `:selected="data.userId"` 会继续直接输出为 `selected="{{data.userId}}"`。需要透传动态函数 prop 时，可通过 `vue.template.functionPropNames` 显式声明字符串或正则形式的 prop 名称。** [`bb03dc6`](https://github.com/weapp-vite/weapp-vite/commit/bb03dc60c8afbca14dde7586b369108f84aa51b2) by @sonofmagic

- 🐛 **收窄组件成员路径 prop 绑定的运行时 computed 回退规则，避免普通静态成员与动态索引数据绑定被不必要地生成 `__wv_bind_*`，同时保留函数 prop 的路径元数据以支持透传。** [`fc42f44`](https://github.com/weapp-vite/weapp-vite/commit/fc42f446046ce4133fdfd581283a53ea207ebbb1) by @sonofmagic

- 🐛 **统一公开包的 workspace 内部依赖发布策略，改为发布时写入精确版本，并补充仓库守卫防止内部依赖再次回退到宽松 range。** [`56da329`](https://github.com/weapp-vite/weapp-vite/commit/56da329a2d6eb582323b7146b480f153f2183d2e) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.18`

## 6.16.17

### Patch Changes

- 🐛 **补发共享常量包，并同步提升所有公开依赖包版本，确保新增的 wevu 函数 props 运行时常量会随用户更新一起解析到 npm 最新产物。** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2) by @sonofmagic
- 📦 **Dependencies** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2)
  → `@weapp-core/constants@0.1.8`, `@weapp-vite/ast@6.16.17`

## 6.16.16

### Patch Changes

- 🐛 **Wevu 组件现在默认支持 SFC 编译器可静态识别的函数 prop 绑定路径，可在迁移 Vue/原生小程序组件时直接使用 `:callback="fn"`；成员路径函数 prop 会被提升为稳定的运行时绑定后再传入小程序组件，避免 `:handler="handlers.save"` 在 DevTools 中退化为普通对象。动态绑定或手写组件仍可通过 `allowFunctionProps: true` 全量放行，`allowFunctionProps: false` 可显式关闭。** [`590ef4d`](https://github.com/weapp-vite/weapp-vite/commit/590ef4df528eff51726b0ad9292d5de6a7498d59) by @sonofmagic

- 🐛 **新增 `weapp.vue.template.formatWxml` 配置项，支持在开发态默认格式化 Vue SFC / JSX 生成的 WXML，并在生产构建默认保持紧凑输出。该能力只做标签层级缩进，不重排文本内容，便于开发者在开发者工具中阅读和调试产物。** [`614b1f2`](https://github.com/weapp-vite/weapp-vite/commit/614b1f270d14d614afb19dccd818c84d078a217a) by @sonofmagic
- 📦 **Dependencies** [`3515293`](https://github.com/weapp-vite/weapp-vite/commit/3515293ede9d200c85ece4c1e6a874dcf7c1eabf)
  → `@weapp-vite/ast@6.16.16`

## 6.16.15

### Patch Changes

- 📦 **Dependencies** [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f)
  → `rolldown-require@2.0.16`, `@weapp-vite/ast@6.16.15`

## 6.16.14

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.14`

## 6.16.13

### Patch Changes

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 下默认插槽中的运行时绑定表达式无法调用宿主 `setup` 方法的问题。增强 scoped slot 生成的 `__wv_bind_*` 现在会从宿主 proxy 读取函数和值，WXML 仍保留序列化快照用于模板渲染。** [#573](https://github.com/weapp-vite/weapp-vite/pull/573) by @sonofmagic
  - 同时修复带有 scoped slot 内部 `properties` 的 Vue 组件会丢失业务 `props` 的问题，避免 `KpiBoard` 这类组件在微信开发者工具中拿不到 `items` 后渲染为空。

- 🐛 **修复组件同时包含隐式默认子节点和 `<template #name>` 具名插槽时，生成的小程序模板会把默认子节点移动到具名插槽之后的问题。现在 plain template slot 会按源码中的子节点顺序输出，同时保留原有的 `vue-slots` 元数据和作用域插槽生成逻辑。** [#576](https://github.com/weapp-vite/weapp-vite/pull/576) by @sonofmagic
- 📦 **Dependencies** [`36e8f68`](https://github.com/weapp-vite/weapp-vite/commit/36e8f687807f04e5a0fb64650477f1b5c72c6db2)
  → `@weapp-vite/ast@6.16.13`, `@weapp-core/constants@0.1.7`

## 6.16.12

### Patch Changes

- 🐛 **修复关闭 `scopedSlotsCompiler` 时，非作用域 `<slot>` 兜底内容重新退回原生 fallback 输出的问题。现在该场景也会继续基于 `vue-slots` 元信息生成显式条件分支，避免不同 compiler 配置下的普通 slot fallback 行为不一致。** [`3eb4156`](https://github.com/weapp-vite/weapp-vite/commit/3eb4156d61c4ef3b8ad8d1fbb9a596e00c39c33d) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.12`

## 6.16.11

### Patch Changes

- 🐛 **修复原生小程序组件作用域插槽产物、GitHub issue 运行时用例启动恢复、以及 IDE HMR 场景中的 DevTools 缓存恢复稳定性，确保 `pnpm e2e:ide:full` 全量验证可以稳定通过。** [`388359e`](https://github.com/weapp-vite/weapp-vite/commit/388359e1a21ae24dc1da2331750d8e49a0b571bb) by @sonofmagic

- 🐛 **修复组件 `v-model:xxx` 在小程序模板与运行时中的事件名归一化和 setup ref 写入行为，确保带参数的双向绑定能按 Vue 语义更新对应父级状态。** [`f6ad6c4`](https://github.com/weapp-vite/weapp-vite/commit/f6ad6c468298c4531c7b30c4eaf6b2225753978e) by @sonofmagic

- 🐛 **修复 auto 模式下第三方小程序原生组件默认插槽被误判为增强作用域插槽的问题，避免 TDesign/Vant 等 kebab-case 原生组件在普通插槽内容中生成 `generic:scoped-slots-*`。** [`3d4f20d`](https://github.com/weapp-vite/weapp-vite/commit/3d4f20d220d8b065179828d9a1333d83d0adf099) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.11`

## 6.16.10

### Patch Changes

- 🐛 **修复增强 scoped slot 递归编译时，原生小程序组件的普通默认插槽被继续拆成嵌套 scoped slot 组件的问题，避免生成多余的 `index.__scoped-slot-default-*` 产物。** [`e3e6862`](https://github.com/weapp-vite/weapp-vite/commit/e3e68623f990c18bd9f0f98dc53b7742f38b19b4) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.10`

## 6.16.9

### Patch Changes

- 🐛 **修复 `src/app.vue` 应用外壳模板中的普通默认 `<slot />` 被编译为增强 scoped slot generic 的问题，避免微信开发者工具真实运行时加载模板外壳时出现 `WAServiceMainContext.js` timeout。** [`d4d0332`](https://github.com/weapp-vite/weapp-vite/commit/d4d0332866bd281ee3b491fd5843de07f26e1bd5) by @sonofmagic

- 🐛 **修复组件模板中 `v-model:xxx` 会被错误转换为默认 `modelValue` 绑定的问题，现在会按 Vue 语义生成对应的 prop 与 `update:xxx` 事件绑定。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

- 🐛 **修复组件节点直接使用 `v-for` 时，隐式默认插槽的 `vue-slots` 元数据没有注入的问题。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

- 🐛 **修复 `slotSingleRootNoWrapper` 遇到带 `v-if` 的单根具名插槽内容时，会把 `slot` 属性错误下推到生成的 `<block>` 上的问题。现在结构指令保留在外层 `<block>`，具名 `slot` 会继续下推到实际的单根元素，避免小程序运行时丢失投影内容。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

- 🐛 **将当前发布分支的运行时代码回滚到 6.16.7 稳定基线，仅保留 issue #553、#554、#555 与 #563 的修复，避免 6.16.8 中 scoped slot 运行时同步改动继续影响页面运行。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic
- 📦 **Dependencies** [`9819abe`](https://github.com/weapp-vite/weapp-vite/commit/9819abe0df6e7871f868345192e76b770c0dd394)
  → `@weapp-core/constants@0.1.6`, `@weapp-vite/ast@6.16.9`

## 6.16.8

### Patch Changes

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 下插槽内容中的 `__wv_bind_*` 计算属性无法调用宿主 `setup` 方法的问题。增强 scoped slot 运行时现在会保留宿主 proxy 引用，编译出的 JS 计算表达式优先读取该 proxy，从而让 `func(text)` 这类插槽表达式可以正常得到 `987654321`，同时仍保留序列化快照用于 WXML 数据渲染。** [#560](https://github.com/weapp-vite/weapp-vite/pull/560) by @sonofmagic

- 🐛 **修复增强 scoped slot 在微信开发者工具真实运行时下的属性同步问题，避免生成非法 WXML 表达式、非法 data path descriptor、属性覆盖以及向顶层 data 写入 undefined 的 warning。scoped slot 运行时现在会从宿主组件同步安全的小写 slot owner / props 数据，并保留 IDE e2e 覆盖。** [#562](https://github.com/weapp-vite/weapp-vite/pull/562) by @sonofmagic

- 🐛 **修复普通具名插槽在增强 scoped slot 父级传入时，宿主组件未声明对应 generic 导致微信开发者工具提示 `generic "wx-scoped-slots-*" is not defined` 的问题。编译器现在会为可增强的具名 slot outlet 同步声明受 owner id 保护的 generic fallback，同时保留原生 slot 投影兼容性。** [#562](https://github.com/weapp-vite/weapp-vite/pull/562) by @sonofmagic

- 🐛 **修复组件模板中 `v-model:xxx` 会被错误转换为默认 `modelValue` 绑定的问题，现在会按 Vue 语义生成对应的 prop 与 `update:xxx` 事件绑定。** [#557](https://github.com/weapp-vite/weapp-vite/pull/557) by @sonofmagic

- 🐛 **修复组件节点直接使用 `v-for` 时，隐式默认插槽的 `vue-slots` 元数据没有注入的问题。** [#556](https://github.com/weapp-vite/weapp-vite/pull/556) by @sonofmagic

- 🐛 **修复 `slotSingleRootNoWrapper` 遇到带 `v-if` 的单根具名插槽内容时，会把 `slot` 属性错误下推到生成的 `<block>` 上的问题。现在结构指令保留在外层 `<block>`，具名 `slot` 会继续下推到实际的单根元素，避免小程序运行时丢失投影内容。** [#559](https://github.com/weapp-vite/weapp-vite/pull/559) by @sonofmagic
- 📦 **Dependencies** [`a24f77a`](https://github.com/weapp-vite/weapp-vite/commit/a24f77a442675d757358443eeadb1af7e06a810d)
  → `@weapp-core/constants@0.1.5`, `@weapp-vite/ast@6.16.8`

## 6.16.7

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.7`

## 6.16.6

### Patch Changes

- 🐛 **移除会进入小程序运行时、编译输出和模板示例链路的 `Array.prototype.at()` 依赖，改用更基础的索引访问方式，避免低版本或受限小程序宿主缺少 `.at()` 时出现兼容性问题。** [`6703f0b`](https://github.com/weapp-vite/weapp-vite/commit/6703f0b283cf956b6f61d6eed8e3530f5c5de5eb) by @sonofmagic

- 🐛 **修复 augmented 作用域插槽在多层默认插槽组件嵌套时只生成第一层 scoped slot 资源的问题，并补齐嵌套 scoped slot 组件 JSON 的泛型与依赖声明，避免内层插槽内容在小程序运行时丢失。** [#549](https://github.com/weapp-vite/weapp-vite/pull/549) by @sonofmagic

- 🐛 **将会进入小程序运行时、编译链路和回归示例的 `Object.hasOwn()` 调用改为兼容的 `Object.prototype.hasOwnProperty.call(...)` 封装，并补充 ESLint 限制，避免 Rolldown 无法降级的运行时内建 API 进入小程序产物。** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b) by @sonofmagic
- 📦 **Dependencies** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b)
  → `@weapp-vite/ast@6.16.6`

## 6.16.5

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.5`

## 6.16.4

### Patch Changes

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 对普通默认插槽包裹内容不生效的问题。显式 augmented 模式现在会把普通默认插槽内容恢复为增强 scoped slot 输出，使插槽投影中的深层组件可以挂到 slot 宿主父链下并读取 `provide()` 上下文；默认 auto 模式仍保留较保守的隐式直连组件增强策略。** [#542](https://github.com/weapp-vite/weapp-vite/pull/542) by @sonofmagic

- 🐛 **修复作用域插槽出口带默认兜底内容时会被编译器忽略的问题；现在 `<slot :foo="bar">fallback</slot>` 会根据父级插槽存在元数据正确切换作用域插槽投影与 fallback 渲染。** [#541](https://github.com/weapp-vite/weapp-vite/pull/541) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.4`

## 6.16.3

### Patch Changes

- 🐛 **修复 Vue SFC 中组件节点 `@click` 被错误编译成原生 `tap` 的问题，保留组件自定义 `click` 事件，恢复零售模板中 TDesign 与业务组件的点击交互链路。** [`be38f06`](https://github.com/weapp-vite/weapp-vite/commit/be38f06e2e7d0997c25299ef96f6d52432a99ee8) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.3`

## 6.16.2

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.2`

## 6.16.1

### Patch Changes

- 🐛 **修复 Vue SFC 组件 `<slot>` 兜底内容生成过长 `vueSlots` 数组扫描表达式的问题。编译器现在会将插槽元信息转换为对象绑定，并用 `vueSlots.<name>` 生成短条件分支，避免默认内容降级产物异常。** [#531](https://github.com/weapp-vite/weapp-vite/pull/531) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.1`

## 6.16.0

### Patch Changes

- 🐛 **修复 `autoImportComponents.resolvers` 命中 wevu/Vue SFC 组件时插槽元信息识别不完整的问题，确保通过 resolver 自动导入的组件在传入子组件插槽时也会生成 `vue-slots` 属性。** [#523](https://github.com/weapp-vite/weapp-vite/pull/523) by @sonofmagic

- 🐛 **修复 Vue SFC 组件 `<slot>` 兜底内容在小程序端无法按父组件是否传入插槽正确显示的问题。编译器现在会基于合法的 `vue-slots` 数组元信息生成显式条件分支，避免宿主 `<slot>` 原生 fallback 行为不一致。** [#529](https://github.com/weapp-vite/weapp-vite/pull/529) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.0`

## 6.15.18

### Patch Changes

- 🐛 **移除 Vue SFC `<script setup>` 编译产物中运行时未使用的 `__isScriptSetup` 标识，减少每个 SFC 额外生成的无效代码体积。** [#516](https://github.com/weapp-vite/weapp-vite/pull/516) by @sonofmagic

- 🐛 **补充 `useSlots()` 的小程序端最小可用语义：编译器会基于组件来源为 wevu/Vue SFC 组件调用注入内部 `vue-slots` 元数据，支持 `<my-card>` 这类 kebab-case 写法，运行时据此恢复可枚举的 slots 对象，让 `Object.keys(useSlots())`、`useSlots().header` 与模板中的 `$slots.header` 可以判断普通插槽是否存在。没有编译期 slot 元数据时仍返回冻结的空 slots 对象；`<template #slot v-if="expr">` 会同步把条件映射到 slot 元数据和原生 fallback 内容上；TDesign 等原生小程序组件仍避免注入该内部属性。** [`1b4b28c`](https://github.com/weapp-vite/weapp-vite/commit/1b4b28c38de0f118f6f2423fdffa77cce053f981) by @sonofmagic

- 🐛 **修复隐式默认插槽直接投影 Vue 组件时的 `provide()` / `inject()` 作用域兼容问题。该场景会生成增强 scoped slot 组件，让 slot 内容实例挂载到 slot 宿主组件的运行时父链下；具名插槽、显式默认插槽、原生元素包裹的默认内容，以及 TDesign 这类 kebab-case 小程序组件的默认插槽仍保持原生 slot 输出。微信产物会为内部 scoped slot generic 补默认空组件，避免真实 IDE 报出 `wx-scoped-slots-*` 未实例化 warning。** [#513](https://github.com/weapp-vite/weapp-vite/pull/513) by @sonofmagic
- 📦 **Dependencies** [`1b4b28c`](https://github.com/weapp-vite/weapp-vite/commit/1b4b28c38de0f118f6f2423fdffa77cce053f981)
  → `@weapp-core/constants@0.1.4`, `@weapp-vite/ast@6.15.18`

## 6.15.17

### Patch Changes

- 📦 **Dependencies** [`4884ea5`](https://github.com/weapp-vite/weapp-vite/commit/4884ea5c2cb13e267ed245f8b42ed74b8ea09fa4)
  → `@weapp-core/constants@0.1.3`, `@weapp-vite/ast@6.15.17`

## 6.15.16

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.16`

## 6.15.15

### Patch Changes

- 🐛 **修复 Vue SFC 模板中 `<slot />` 携带 `v-if` / `v-else-if` / `v-else` 时条件指令丢失的问题，确保编译到小程序模板后保留对应平台条件分支。** [#503](https://github.com/weapp-vite/weapp-vite/pull/503) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.15`

## 6.15.14

### Patch Changes

- 🐛 **为普通 `template v-slot` 新增 `weapp.vue.template.slotSingleRootNoWrapper` 配置开关，默认值为 `false`，保持原先的包裹行为不变；当显式开启后，只有“单个可投影根节点”会把 `slot` 直接下推到该子节点，避免额外生成包裹用的 `<view>`。多子节点场景仍会保留真实 `<view slot="...">...</view>` 容器，以避免 `<block slot="...">` 在小程序运行时里出现整组内容丢失的问题。这让 `<template #icon><img /></template>` 这类迁移自 Web Vue 的写法既可以按需保留 `img -> image` 的标签映射，又能在开启新行为时减少单节点场景的布局错乱。** [#497](https://github.com/weapp-vite/weapp-vite/pull/497) by @sonofmagic
- 📦 **Dependencies** [`2a9ea57`](https://github.com/weapp-vite/weapp-vite/commit/2a9ea57748425265c35533646bdc0c3fa70c440f)
  → `rolldown-require@2.0.15`, `@weapp-core/constants@0.1.2`, `@weapp-vite/ast@6.15.14`

## 6.15.13

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.13`

## 6.15.12

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.12`

## 6.15.11

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.11`

## 6.15.10

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.10`

## 6.15.9

### Patch Changes

- 🐛 **修复 `weapp-vite` / `@wevu/compiler` 在 `.vue` 文件源码调试链路中丢失脚本 sourcemap 的问题。现在 Vue SFC 的 `compileScript`、wevu 脚本重写、页面特性注入、`setData.pick` 注入以及最终入口代码拼装会连续传递并组合 sourcemap，避免 `app.vue`、页面与组件在开发者工具里出现不同程度的断点行号偏移。** [#476](https://github.com/weapp-vite/weapp-vite/pull/476) by @sonofmagic
- 📦 **Dependencies** [`624f9ee`](https://github.com/weapp-vite/weapp-vite/commit/624f9ee0bf09d9cf5a5d0815cbff1aa094cdd702)
  → `rolldown-require@2.0.14`, `@weapp-vite/ast@6.15.9`

## 6.15.8

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.8`

## 6.15.7

### Patch Changes

- 🐛 **继续收敛多平台接入链路：统一默认平台与微信兼容别名导出，补充宿主 source registry/contract 类型入口，并让抖音 typings 元数据、tsconfig 生成与脚手架模板依赖池保持一致。** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3) by @sonofmagic

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。

- 🐛 **为 `@wevu/compiler` 增加中性的默认模板平台导出 `defaultMiniProgramTemplatePlatform`，方便外部工具和多平台接入代码复用默认模板适配器时，不再继续依赖 `wechatPlatform` 这类偏微信语义的命名。** [`d591325`](https://github.com/weapp-vite/weapp-vite/commit/d591325ed930419851dd0e5343e64b583284539c) by @sonofmagic

- 🐛 **增强多平台模板兼容处理。`weapp-vite` 现在会按已支持的小程序平台指令前缀集合统一重写模板指令，支付宝 npm 模板转换也能识别并转换来自微信、百度、抖音等平台的条件与循环指令，`injectWeapi.replaceWx` 也会同步挂载所有已支持宿主全局；`@wevu/compiler` 同步放宽模板表达式里的宿主全局白名单，避免 `my`、`tt`、`swan`、`xhs` 等平台全局被误当成本地变量改写，降低支付宝和抖音小程序接入成本。** [`8d69179`](https://github.com/weapp-vite/weapp-vite/commit/8d691793607fe7806095b0db6d3b7514388bc408) by @sonofmagic
- 📦 **Dependencies** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  → `@weapp-core/shared@3.0.4`, `@weapp-vite/ast@6.15.7`

## 6.15.6

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.6`

## 6.15.5

### Patch Changes

- 🐛 **为 Vue 模板的 `htmlTagToWxml` 转换补充默认标签语义 class 注入能力：当 `.vue` 中的 HTML 标签被转换为小程序内置标签时，会默认追加原标签名 class（如 `h3 -> <view class="h3">`、`br -> <view class="br" />`），便于用户自行用 CSS 低成本恢复默认外观；同时新增 `vue.template.htmlTagToWxmlTagClass` 开关，支持按需关闭该行为。** [`5f21605`](https://github.com/weapp-vite/weapp-vite/commit/5f21605625cc29e206650890438e8be53d3311de) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.5`

## 6.15.4

### Patch Changes

- 🐛 **修复 `weapp-vite` 等公开包对 `@weapp-core/constants` 发布依赖被锁定为精确版本的问题，并补充 constants 包变更必须带 changeset 的发布校验，避免共享常量新增导出后用户安装到旧版 constants 产物时出现运行时报错。** [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446) by @sonofmagic
- 📦 **Dependencies** [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446)
  → `@weapp-core/constants@0.1.1`, `@weapp-vite/ast@6.15.4`

## 6.15.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.3`

## 6.15.2

### Patch Changes

- 🐛 **修复 Vue 3.4 `v-bind` shorthand 在小程序模板编译中的兼容性问题。现在除了普通属性绑定外，`:foo-bar`、`:class`、`:style`、`:ref`、`<slot :name />` 与 `<component :is />` 等场景都会按 Vue 3.4 语义回退到同名表达式，并正确处理 kebab-case 到 camelCase 的变量映射，避免编译后丢失绑定或把动态组件错误降级为普通标签。** [#449](https://github.com/weapp-vite/weapp-vite/pull/449) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.2`

## 6.15.1

### Patch Changes

- 📦 **Dependencies** [`db65791`](https://github.com/weapp-vite/weapp-vite/commit/db65791b4d042b3090d3f4eecae30d2cc6ca7da5)
  → `@weapp-core/constants@0.1.0`, `@weapp-vite/ast@6.15.1`

## 6.15.0

### Patch Changes

- 🐛 **为 Vue 模板编译新增 HTML 标签到 WXML 内置标签的映射能力：`.vue` 模板中的常见 HTML 标签现在会默认转换为对应的小程序标签，并支持通过 `vue.template.htmlTagToWxml` 自定义或关闭映射表。与此同时，`wevu` 的内置标签类型也补齐了这些 HTML 风格别名，避免在编辑器中为 `div`、`span`、`img`、`a` 等标签报出 `IntrinsicElements` 缺失错误，减少从 Web/Vue 项目迁移到 weapp-vite / wevu 时的模板改造成本。** [`87fcdd7`](https://github.com/weapp-vite/weapp-vite/commit/87fcdd78615b1d9b1ecdecda4946af4b75193bdd) by @sonofmagic

- 🐛 **压缩内联事件编译产物中的 dataset 属性名与 inline id：将 `data-wv-inline-id-*` / `data-wv-handler-*` / `data-wv-event-detail-*` 分别缩短为 `data-wi-*` / `data-wh-*` / `data-wd-*`，并把 `__wv_inline_*` 形式的内联表达式 id 缩短为更短的稳定 id。运行时同步支持新旧 dataset key 的兼容读取，以减少大型小程序项目的 WXML 包体积，同时避免历史产物在升级后直接失效。** [#442](https://github.com/weapp-vite/weapp-vite/pull/442) by @sonofmagic

- 🐛 **修复内联事件编译产物与运行时 dataset 读取约定不一致的问题：Vue 模板与 JSX 事件现在都会按事件名输出 `data-wv-inline-id-*`，避免 `@click` / `bindtap` 等内联处理函数在运行时无法命中，并补齐对应的编译与运行时回归测试。** [#439](https://github.com/weapp-vite/weapp-vite/pull/439) by @sonofmagic
- 📦 **Dependencies** [`0cc4a6e`](https://github.com/weapp-vite/weapp-vite/commit/0cc4a6e8a604f160a14ce1a7868b079cad166522)
  → `rolldown-require@2.0.13`, `@weapp-vite/ast@6.15.0`

## 6.14.3

### Patch Changes

- 🐛 **修复多个发布包在严格 TypeScript 校验下的类型问题，补齐 `tsd` 类型回归测试，并同步收敛 `wevu`、`@weapp-vite/mcp`、`@wevu/web-apis` 与 `create-weapp-vite` 的类型契约，减少后续重构时的类型回退风险。** [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75) by @sonofmagic

- 🐛 **修复 Vue SFC 模板中 `import.meta.env` 无法通过模板解析的问题。现在 `<template>` 里的 `import.meta.env` 表达式会保留到后续 WXML 产物阶段继续做静态替换，不再在 `compileVueFile` 阶段提前报错，并能与 WXML 侧的引号修正策略协同生效。** [`1a15998`](https://github.com/weapp-vite/weapp-vite/commit/1a159986e5df4fcdf3b9ff86ab5e1f7af5475b42) by @sonofmagic

- 🐛 **修复 JSON 宏临时文件默认落到系统临时目录时对项目内包名导入的解析问题。现在在常规项目目录下会默认使用项目内的 `.weapp-vite/wevu-config` 作为缓存根目录，避免 `defineAppJson()` 等宏在求值 `weapp-vite/auto-routes` 这类包名导入时出现未解析警告。** [`f2fba2c`](https://github.com/weapp-vite/weapp-vite/commit/f2fba2cb594ebde2109053bab2bec5010b00ba8b) by @sonofmagic
- 📦 **Dependencies** [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75)
  → `@weapp-vite/ast@6.14.3`

## 6.14.2

### Patch Changes

- 🐛 **默认将 wevu 配置缓存写入项目内的 `.weapp-vite/wevu-config`，并同步忽略该内部目录，避免临时文件再次参与监听、路由扫描与源码排除逻辑。** [#430](https://github.com/weapp-vite/weapp-vite/pull/430) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.14.2`

## 6.14.1

### Patch Changes

- 📦 **Dependencies** [`8bb15f2`](https://github.com/weapp-vite/weapp-vite/commit/8bb15f2f5db775bb2cec4b1d90e6c6ac746e50aa)
  → `@weapp-vite/ast@6.14.1`

## 6.14.0

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.14.0`

## 6.13.4

### Patch Changes

- 📦 **Dependencies** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97)
  → `@weapp-core/shared@3.0.3`, `@weapp-vite/ast@6.13.4`

## 6.13.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.13.3`

## 6.13.2

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.13.2`

## 6.13.1

### Patch Changes

- 🐛 **同步升级 workspace catalog 与 `create-weapp-vite` 模板 catalog 中的 Vue 相关依赖版本，统一到 `3.5.32`，并刷新 `@types/node`、`@tanstack/vue-query` 及锁文件，确保工作区内发布包、示例应用与脚手架生成结果使用一致的依赖基线。** [`d2ea11e`](https://github.com/weapp-vite/weapp-vite/commit/d2ea11efc6b2248a9a5ee6e5e692646c0562a211) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.13.1`

## 6.13.0

### Patch Changes

- 🐛 **修复 `app.vue` 中 `defineAppSetup()` 需要手动从 `wevu` 导入的问题。现在 `defineAppSetup` 会像其他 SFC 宏一样自动注入运行时导入，并同步补齐全局类型声明与编译测试，允许在 `<script setup lang="ts">` 中直接编写 `defineAppSetup((app) => app.use(...))`。** [`0bfdded`](https://github.com/weapp-vite/weapp-vite/commit/0bfdded627071e594f6b37d84d2e2f84103c5642) by @sonofmagic

- 🐛 **为 Vue SFC 的双脚本场景补充 `lang` 一致性校验：当同一个文件同时声明 `<script>` 与 `<script setup>` 时，`@wevu/compiler` 现在要求两者的 `lang` 完全一致，否则会在解析阶段直接抛出明确错误，避免后续编译链路在混合脚本语言下出现不一致行为。** [`91fb364`](https://github.com/weapp-vite/weapp-vite/commit/91fb36463eaf924ec556b77c86046c4baa4de979) by @sonofmagic

- 🐛 **修复 `app.vue` 中 `defineAppJson()` 在双 `<script>` 场景下对普通 `<script>` 绑定的读取缺陷。现在当普通 `<script>` 与 `<script setup>` 同时存在时，JSON 宏求值与 `auto-routes` 内联会一并覆盖普通 `<script>` 的顶层导入/声明，允许把 `import routes from 'weapp-vite/auto-routes'`、`import { pages, subPackages } from 'weapp-vite/auto-routes'` 这类写法放在普通 `<script lang="ts">` 中，再由 `<script setup lang="ts">` 里的 `defineAppJson()` 直接使用。** [`a9896b4`](https://github.com/weapp-vite/weapp-vite/commit/a9896b47e365ea94e9379936c50111d8b962ab78) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.13.0`

## 6.12.4

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.12.4`

## 6.12.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.12.3`

## 6.12.2

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.12.2`

## 6.12.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.12.1`

## 6.12.0

### Patch Changes

- 📦 **Dependencies** [`c46de52`](https://github.com/weapp-vite/weapp-vite/commit/c46de52e65ed10146784ab583580600daa4320bf)
  → `@weapp-vite/ast@6.12.0`, `rolldown-require@2.0.12`

## 6.11.9

### Patch Changes

- 📦 **Dependencies** [`0066308`](https://github.com/weapp-vite/weapp-vite/commit/0066308e1af282e9bc204143e685c54edd490f41)
  → `rolldown-require@2.0.11`, `@weapp-vite/ast@6.11.9`

## 6.11.8

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.8`

## 6.11.7

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.7`

## 6.11.6

### Patch Changes

- 📦 **Dependencies** [`3094be8`](https://github.com/weapp-vite/weapp-vite/commit/3094be81a5c569237425602388b7a7a579cdbce0)
  → `rolldown-require@2.0.10`, `@weapp-vite/ast@6.11.6`

## 6.11.5

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.5`

## 6.11.4

### Patch Changes

- 🐛 **为 `layout-host` 增加通用的编译期声明与运行时实例解析机制：layout 内组件可直接用 `layout-host="..."` 暴露宿主，`wevu` 会优先从运行时已解析的宿主实例读取能力，减少页面/组件侧对 `selector`、`id`、`useTemplateRef()` 和手动注册 bridge 的依赖。同步修复 `weapp-vite` 在 layout 构建时错误输出 scriptless stub 的问题，并更新 TDesign wevu 模板与 DevTools e2e，用例覆盖首页 toast、layout-feedback 页面 alert/confirm 以及无 `未找到组件` 警告的场景。** [`e52f7b1`](https://github.com/weapp-vite/weapp-vite/commit/e52f7b1f00b9007bd4a25b2414bc52f5a30890aa) by @sonofmagic
- 📦 **Dependencies** [`aae675c`](https://github.com/weapp-vite/weapp-vite/commit/aae675c4084864f16d74cce1d0f19592d6abf0c6)
  → `rolldown-require@2.0.9`, `@weapp-vite/ast@6.11.4`

## 6.11.3

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.3`

## 6.11.2

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.2`

## 6.11.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.1`

## 6.11.0

### Minor Changes

- ✨ **为 `weapp-vite` 新增了接近 Nuxt `app/layouts` 的页面布局能力：支持在 `src/layouts` 目录中约定 `default` 或命名布局，并通过 `definePageMeta({ layout })` 为页面声明使用的布局，同时支持 `layout: false` 显式关闭默认布局。布局组件既可以使用 Vue SFC，也可以使用原生小程序组件；编译阶段会自动包裹页面模板、注入布局组件的 `usingComponents` 配置，并让页面内容通过布局内的 `<slot></slot>` 渲染，同时提供对应的宏类型声明。** [`35a6ee0`](https://github.com/weapp-vite/weapp-vite/commit/35a6ee06d7b8fa56435684011cc706ea5bf9f432) by @sonofmagic
  - 此外，`definePageMeta` 现已支持对象写法的布局配置，例如 `layout: { name: 'panel', props: { sidebar: true, title: 'Dashboard' } }`。当前会将静态字面量 `props` 编译为布局标签属性，并同时覆盖 Vue 布局与原生小程序布局场景。
  - 同时，`weapp-vite` 现在会将默认生成的 `components.d.ts`、`typed-components.d.ts`、`typed-router.d.ts`、`auto-import-components.json` 等支持文件统一输出到项目根目录下的 `.weapp-vite/` 中，并建议通过 `.gitignore` 忽略该目录，减少源码目录中的生成噪音。CLI 新增了 `weapp-vite prepare` 命令，可在开发、构建或类型检查前预先生成这批文件；相关模板与示例项目的 `tsconfig` 和脚本也已同步调整到新的输出目录。仓库模板与 `apps/*` 现在默认在 `postinstall` 阶段执行 `weapp-vite prepare`，Tailwind 场景会在 `weapp-tw patch` 之后继续生成 `.weapp-vite` 支持文件，行为上更接近 Nuxt 的 `nuxt prepare`；`e2e-apps/*` 仍保持轻量，不默认加入这一步以避免放大测试夹具安装成本。

### Patch Changes

- 🐛 **修复 `<script setup>` 类型声明 props 在小程序运行时的结构化类型告警回归。`@wevu/compiler` 现在会对类型声明生成的 `Array/Object` 类 props 放宽小程序属性校验，避免作用域插槽等场景下出现误报；`weapp-vite-wevu-tailwindcss-tdesign-template` 中的 `KpiBoard` 也因此可以恢复原本的 `defineProps<...>` 与 `#items` 写法，并在 DevTools e2e 中保持 `warn=0`。** [`b387a51`](https://github.com/weapp-vite/weapp-vite/commit/b387a519b85851fe71657a29bd59848dd16ae836) by @sonofmagic

- 🐛 **修复了一组由类型产物路径迁移与 `defineOptions` 临时求值模块带来的回归问题。`auto-routes` 与模板相关 e2e 现已统一校准到 `.weapp-vite` 下的 `typed-router.d.ts`、`components.d.ts`、`typed-components.d.ts` 等托管产物路径，子包构建断言也改为基于稳定语义而不是压缩后的局部变量名，避免因为产物重命名导致误报。** [`36de3a6`](https://github.com/weapp-vite/weapp-vite/commit/36de3a69c5eab302bac1ea31b5cf974c4f14fa98) by @sonofmagic
  - 同时，`@wevu/compiler` 生成的 `defineOptions` 临时模块不再混用 default export 与 named export，消除了构建阶段的 `MIXED_EXPORTS` 警告；仓库根 `tsconfig.json` 里的 Volar 插件声明也改为使用 `weapp-vite/volar` 包名，避免子项目继承根配置后执行 `vue-tsc` 时出现插件相对路径错位告警。这些修复会同步改善 `weapp-vite` 模板与脚手架生成项目的类型检查体验，因此一并补充 `create-weapp-vite` 的版本变更。

- 🐛 **增强 `defineOptions` 的序列化与内联能力，支持在宏配置中安全引用顶层局部常量；同时将 retail 模板中的遗留 CJS 与 `wxs` 辅助逻辑迁移为 ESM/TypeScript 实现，避免模板脚手架继续产出 CommonJS 风格代码。** [`8e91f3d`](https://github.com/weapp-vite/weapp-vite/commit/8e91f3dd3f89a94f4a3bb55a1aaf35bb2618096d) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.0`

## 6.10.2

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.10.2`

## 6.10.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.10.1`

## 6.10.0

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.10.0`

## 6.9.1

### Patch Changes

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.9.1`

## 6.9.0

### Minor Changes

- ✨ **为 `weapp-vite` 与 `@wevu/compiler` 新增统一的 AST 抽象层，默认继续使用 Babel，并允许在多条纯分析链路中通过配置切换到 Oxc。此次调整同时把组件 props 提取、`usingComponents` 推导、JSX 自动组件分析、`setData.pick` 模板 key 收集、re-export 解析、页面特性分析与部分 emit 阶段快判等能力逐步下沉到可复用的 `ast/operations`，并补充高层配置透传测试，确保 `weapp.ast.engine = 'oxc'` 能从真实插件入口传到对应分析逻辑。** [`3836235`](https://github.com/weapp-vite/weapp-vite/commit/3836235d8784ce0e5e1bd4c920f33a82d4c28844) by @sonofmagic

### Patch Changes

- 🐛 **新增 `@weapp-vite/ast` 共享 AST 分析包，统一封装 Babel/Oxc 解析能力以及平台 API、require、`<script setup>` 导入分析等通用操作，并让 `weapp-vite` 与 `@wevu/compiler` 复用这套内核，降低后续编译分析工具的维护分叉成本。** [`7bc7ecc`](https://github.com/weapp-vite/weapp-vite/commit/7bc7ecca2aef913b0751d18f9c0f586bd582dc01) by @sonofmagic
- 📦 **Dependencies** [`3021847`](https://github.com/weapp-vite/weapp-vite/commit/302184760fc7680d7f57ec3ecd50664311652808)
  → `@weapp-vite/ast@6.9.0`, `@weapp-core/shared@3.0.2`, `rolldown-require@2.0.8`

## 6.8.0

## 6.7.7

### Patch Changes

- 📦 **Dependencies** [`88b2d31`](https://github.com/weapp-vite/weapp-vite/commit/88b2d316fe1238ea928abf7d63d0cb63ae29e1e8)
  → `rolldown-require@2.0.7`

## 6.7.6

## 6.7.5

### Patch Changes

- 🐛 **修复 issue #328 中 `<script setup>` 首帧数据与子组件 prop 同步过晚的问题：编译产物现在会为可静态推导的 setup 初始值注入首帧 `data`，运行时注册阶段也会把这些初始数据同步保留到原生组件/页面定义中，避免父级 `ref('111')` 在首屏绑定到子组件 `String` prop 时先落成 `null` 并触发小程序类型 warning。同时补充 `github-issues` 的 issue-328 构建与 IDE 端到端回归用例，以及相关运行时/编译单测。** [`62619d9`](https://github.com/weapp-vite/weapp-vite/commit/62619d9b6b3e71afb99dc44bde51d6b0cfa1e322) by @sonofmagic

- 🐛 **优化 JSX 编译流程：合并重复的 Babel AST 遍历，将 compileJsxFile 中对同一源文件的多次 babelParse 和 traverse 合并为单次解析和单次遍历，减少编译开销。** [`588be88`](https://github.com/weapp-vite/weapp-vite/commit/588be88139b35dee86c99982d2266c4dfc1c75e8) by @sonofmagic

## 6.7.4

### Patch Changes

- 🐛 **整合 wevu compiler 相关 changeset。** [`3449921`](https://github.com/weapp-vite/weapp-vite/commit/3449921ee8d3ff327ccbbad114ad1984a858781e) by @sonofmagic

  ## 变更摘要
  1. **cool-rings-double.md**：修复 `<script setup>` 中 `defineOptions({ behaviors: [...] })` 的编译兼容性：当 `behaviors` 依赖原生 `Behavior()` 返回值且构建环境不存在全局 `Behavior` 时，不再在 `defineOptions` 内联阶段抛错，而是回退为保留原始 `defineOptions` 表达式继续编译。补充了内联单测与 `compileVueFile` 端到端测试，覆盖内建行为字符串与原生 `Behavior` 导入两类场景。

- 🐛 **修复模板中 `:class` 与 `v-show` 绑定表达式在首帧访问未就绪对象（如 `errors.email`）时的闪烁问题。现在 class/style 运行时绑定在表达式抛错时会使用更安全的回退值：`class` 保留静态类名，`v-show` 默认回退到 `display: none`，避免先显示后隐藏和样式短暂丢失。同时补充 template 解析阶段的 HTML void 标签处理：当 `input` 等标签未显式书写 `/>` 时，编译器会按自闭合标签解析并输出，避免后续兄弟节点被错误嵌套进 `input`。** [`f2da08b`](https://github.com/weapp-vite/weapp-vite/commit/f2da08b48b7d44fe60ac27dc91a742afda1055b5) by @sonofmagic

- 🐛 **汇总 `c8f491b328e2151eb8b8d284a1fac0974de09476` 与 `4ba41941f18028bedbb4b8d75426780b442d95c6` 两个重构提交。** [`590893f`](https://github.com/weapp-vite/weapp-vite/commit/590893f02d3bac84a4b3566326cbe5498880edf9) by @sonofmagic
  ## 变更摘要
  1. `c8f491b328e2151eb8b8d284a1fac0974de09476`：重构 `@wevu/compiler`，将过长源码拆分为职责更聚焦的模块（覆盖 JSX 编译流程、`vueSfc` block src 解析、template 元素辅助逻辑、class/style computed 构建、`defineOptions` 序列化等），降低单文件复杂度并提升维护性。该提交以代码组织优化为主，不改变既有编译语义。
  2. `4ba41941f18028bedbb4b8d75426780b442d95c6`：重构 `@weapp-vite/web` 运行时，拆分 `element`、`mediaApi`、`network`、`selectorQuery` 等超长模块为独立子模块（如 `mediaApi/*`、`network/*`），并抽离配套类型定义，增强边界清晰度与后续可扩展性。该提交同样以结构重排为主，不引入对外行为变更。

## 6.7.3

## 6.7.2

### Patch Changes

- 🐛 **修复小程序模板编译时 kebab-case 自定义事件的绑定属性生成规则：`@overlay-click` 现在会输出 `bind:overlay-click`（以及 `catch:overlay-click`），不再错误输出 `bindoverlay-click`。同时补充 issue #316 的单元与 e2e 回归覆盖，确保构建产物和 DevTools 运行时都能正确触发事件。** [`41b049f`](https://github.com/weapp-vite/weapp-vite/commit/41b049f6bca3cd870343dd5b515597075e0c1686) by @sonofmagic

## 6.7.1

### Patch Changes

- 🐛 **修复 `@wevu/compiler` 在 `defineOptions` 与组件事件内联表达式组合场景下的注入缺陷：当组件选项通过 spread 合并且 `methods` 来自 spread 对象时，内联事件映射会新增同名 `methods` 键导致原方法被覆盖，进而在模板中触发 `@change="onChange"` 时出现 `onChange is not a function`。本次调整为按 spread 来源合并 `methods` 后再注入 `__weapp_vite_inline_map`，并恢复零售模板 tabbar 使用标准 Vue 事件写法，避免运行时方法丢失。** [`662630e`](https://github.com/weapp-vite/weapp-vite/commit/662630e7c12e49bf783d7e728618fbbad863ff3b) by @sonofmagic

- 🐛 **修复 `defineOptions` 参数内联模块的 TypeScript 类型定义：序列化内置构造器映射时，原类型仅允许“可调用函数”，会导致 `WeakMap` / `WeakSet` 等仅可构造对象出现类型不兼容。现已调整为同时支持“可调用或可构造”类型，消除该文件的类型报错且不改变运行时行为。** [`bc7a59a`](https://github.com/weapp-vite/weapp-vite/commit/bc7a59a3181cb71e0593ed6b628e2124cb1b021b) by @sonofmagic

- 🐛 **修复了 `defineOptions` 静态内联在模板项目中的编译问题：当配置对象中包含对象方法写法（如 `data() {}`）或内置构造器类型（如 `String`/`Number`）时，之前可能被错误序列化为不可解析代码或被误判为不支持的原生函数。此次同时收敛了 defineOptions 依赖提取范围，避免仅在方法体中使用的模块被提前求值导致构建失败。并同步保留零售模板的 TypeScript 路径映射配置，确保模板工程一致性。** [`8184b9f`](https://github.com/weapp-vite/weapp-vite/commit/8184b9f12b9aafb18292516cb03102db074c9c43) by @sonofmagic

## 6.7.0

## 6.6.16

### Patch Changes

- 🐛 **修复 `app.vue` 中 `<script setup>` 的 `defineOptions` 不能引用局部变量或导入变量的问题，并统一增强宏配置提取体验：** [`a1ae4a6`](https://github.com/weapp-vite/weapp-vite/commit/a1ae4a6abe0374644a32d0078085bd662faae641) by @sonofmagic
  - 新增 `defineOptions` 参数静态内联能力，支持引用本地声明与跨文件导入（包含 `weapp-vite/auto-routes` 顶部静态引入场景）。
  - `auto-routes-define-app-json` 示例改为单 `script setup`，同一份 `routes` 同时用于 `defineAppJson` 与运行时 `globalData`。
  - 补充单元测试与 e2e 测试，覆盖 JSON 宏和 `defineOptions` 对局部/导入变量的兼容性与热更新回归。

## 6.6.15

## 6.6.14

### Patch Changes

- 🐛 **修复 issue #309 的页面生命周期边界场景：页面未声明 `onPullDownRefresh` 或使用 `setupLifecycle: 'created'` 时，`onLoad` 仍会稳定触发，同时避免编译阶段重复注入 `__wevu_isPage`。补充对应单元测试与 e2e 用例，防止后续回归。** [`39227de`](https://github.com/weapp-vite/weapp-vite/commit/39227de97e3d6e4e1f82b14a6ce5e8bce918b0d9) by @sonofmagic

## 6.6.13

### Patch Changes

- 🐛 **在编译器文件读取与 SFC 解析链路中统一将 `CRLF/CR` 归一化为 `LF`，从框架层消除 Windows、Linux、macOS 的行尾差异；同时补充底层缓存读取与 `compileVueFile` 的跨行尾一致性测试，避免用户项目未配置 `.gitattributes` 时出现解析/匹配不一致问题。** [`ebdd313`](https://github.com/weapp-vite/weapp-vite/commit/ebdd313e94ebcbc0570b9bf1b44c2e403423d45a) by @sonofmagic

## 6.6.12

## 6.6.11

### Patch Changes

- 🐛 **修复同一节点绑定多个事件时的 inline 事件冲突：编译器为不同事件生成按事件名分片的 dataset 键（如 `data-wv-inline-id-tap`），运行时按 `event.type` 读取对应键并保持兼容回退。补充组件 `emit` 与 `$event` 的单元测试和 e2e 覆盖，并在 `wevu-vue-demo` 的 `vue-compat/template` 页面新增单节点多事件（参数 + `$event`）示例。** [`75121bd`](https://github.com/weapp-vite/weapp-vite/commit/75121bd3642c5b916d7f7e45094f365c7a834509) by @sonofmagic

- 🐛 **修复组件自定义事件在模板监听中的 `$event` 语义：编译期为组件事件注入 `data-wv-event-detail` 并将简单处理器按 inline 路径编译，运行时据此将 `$event` 解析为 `event.detail`，避免出现 `emit: undefined @ undefined`。同时补充 `wevu-vue-demo` 的 `$event` 上抛示例，并新增编译器、运行时与 e2e 集成测试覆盖。** [`e2aa20e`](https://github.com/weapp-vite/weapp-vite/commit/e2aa20e1cf79b4c5c3c36735b967c6fd5583486f) by @sonofmagic

## 6.6.10

## 6.6.9

### Patch Changes

- 🐛 **修复模板表达式在 `v-for` 场景下错误优先读取 `__wevuProps` 导致 `:class` 不响应更新的问题；新增 issue #302 的编译与运行时 e2e 用例，覆盖点击切换后 class 与状态同步更新的行为。** [`b6f2e49`](https://github.com/weapp-vite/weapp-vite/commit/b6f2e49c5a4642037b23feb2d1764e5915005869) by @sonofmagic

## 6.6.8

### Patch Changes

- 🐛 **修复 `defineProps` 布尔类型在模板调用表达式（如 `String(bool)`）中的运行时绑定结果为 `undefined` 的问题（#300）。编译器现在会对模板运行时绑定标识符增加 `__wevuProps` 回退读取逻辑；运行时则预置并复用响应式 `__wevuProps` 容器，确保计算属性首次求值即可建立正确依赖并在 props 变更时稳定更新。** [`94a3deb`](https://github.com/weapp-vite/weapp-vite/commit/94a3deb91ab05006a54d7562b6262f0e4f7f67de) by @sonofmagic
  - 同时补充对应的编译回归测试与运行时同步测试，覆盖 `script setup` 的 props 解构场景。

- 🐛 **修复 issue #300 场景下 `String(props.bool)` 在组件交互后不响应变更的问题，避免生成 `__wevuProps.props` 访问路径，并完善 props 同步与同名 setup 绑定的运行时处理及 e2e 回归测试。** [`9b2c623`](https://github.com/weapp-vite/weapp-vite/commit/9b2c623d7a6ca0b254ad55cc9a392ea8058e1141) by @sonofmagic

- 🐛 **修复 issue #300 场景下 `<script setup>` 中仅使用 `defineProps` 类型声明且未声明 `props` 变量时，模板调用表达式（如 `String(bool)`）在小程序运行时出现初始值错误或 props 变更后不响应的问题，并补充对应的构建与 IDE 端到端回归测试。** [`253fc99`](https://github.com/weapp-vite/weapp-vite/commit/253fc99ee8179e43c0ea96dded4773eed52c7663) by @sonofmagic

- 🐛 **修复 `wevu` 模板编译在小程序端对可选链表达式（`?.`）的兼容性问题：在模板编译阶段将 `?.` 安全降级为条件表达式，避免产物 WXML 在微信开发者工具中出现语法报错，并补充对应编译测试与集成测试覆盖。** [`3f1253e`](https://github.com/weapp-vite/weapp-vite/commit/3f1253e5bd1dbb320566e869d172048c63265a56) by @sonofmagic
  - 同时对 `weapp-vite-wevu-tailwindcss-tdesign-retail-template` 进行路由与页面结构对齐：同步主包与分包路由配置至 `tdesign-miniprogram-starter-retail`，补齐自定义 `tabBar` 形态，并将页面壳改为按路由渲染对应版式（如首页、分类、购物车、商品详情、订单列表与表单页等），确保新建项目默认页面可访问且排版语义更接近原零售模板。

## 6.6.7

## 6.6.6

### Patch Changes

- 🐛 **修复 wevu 与 weapp-vite 在 `v-for` 场景下内联事件对象参数的响应式丢失问题：`@tap="updateQuantity(item, -1)"` 传入的 `item` 会恢复为源列表引用，方法内直接修改对象字段可正确触发视图更新。同时补齐 patch 模式下对 ref/reactive 子根变更的调度与回退映射，避免事件逻辑执行但 UI 不刷新的情况。** [`cfcb6b9`](https://github.com/weapp-vite/weapp-vite/commit/cfcb6b9e6a869f038033a2240e2d9a073fc0a903) by @sonofmagic

## 6.6.5

### Patch Changes

- 🐛 **修复 issue #297：模板插值与部分指令中的函数调用表达式不再直接下放到 WXML，而是自动回退为 JS 运行时绑定计算，避免 `{{ sayHello() }}` 在小程序中渲染为空。** [`6f72327`](https://github.com/weapp-vite/weapp-vite/commit/6f72327548f3defdaee6ff6fd395a793ccb16a2d) by @sonofmagic
  - 同时补充单元、集成与 e2e 测试，覆盖插值、`v-text`、`v-bind`、`v-if`、`v-for` 等调用表达式场景，确保回归稳定。

## 6.6.4

### Patch Changes

- 🐛 **chore(依赖)：升级 rolldown 到 1.0.0-rc.4，升级 vite 到 8.0.0-beta.14。** [`5aae454`](https://github.com/weapp-vite/weapp-vite/commit/5aae454c219bbbb5f0ef206f63c9a7d6d42c8248) by @sonofmagic

## 6.6.3

### Patch Changes

- 🐛 **修复 issue #294：当页面默认导出为 `Object.assign(...)` 形态时，`onShareAppMessage` / `onShareTimeline` 在编译阶段未正确注入页面 `features` 的问题。** [`d84b693`](https://github.com/weapp-vite/weapp-vite/commit/d84b6937e2fd8189070348733f198bf3cc20017a) by @sonofmagic
  本次修复统一了 Vue 脚本重写与页面特性扫描对 `Object.assign` 选项对象的识别逻辑，确保 share hooks 能稳定注入：
  - `enableOnShareAppMessage`
  - `enableOnShareTimeline`

  同时新增对应单元测试，并在 `e2e-apps/github-issues` 中增加 `issue-294` 页面与 e2e 断言，覆盖真实构建产物验证。

- 🐛 **新增 `vue.template.mustacheInterpolation` 配置项，用于统一控制模板 Mustache 输出风格：** [`12e45d5`](https://github.com/weapp-vite/weapp-vite/commit/12e45d5ed487fce4f28d727ed1618250129de5ab) by @sonofmagic
  - `compact`（默认）：输出 `{{expr}}`
  - `spaced`：输出 `{{ expr }}`

  该选项会作用于 Vue 模板编译与 JSX/TSX 模板编译中的主要 Mustache 产物位置（如插值文本、动态属性、`v-if`/`v-else-if`、`v-for`、slot 相关元属性等）。默认行为保持不变。

  同时保留并兼容 `vue.template.objectLiteralBindMode`：
  - `runtime`（默认）：对象字面量 `v-bind` 走运行时中间变量
  - `inline`：对象字面量直接内联输出

  在 `compact + inline` 下，对象字面量会输出为 `{{ { ... } }}`，用于规避 `{{{` 连续花括号在部分小程序编译链路下的兼容性问题。

- 🐛 **新增 `vue.template.objectLiteralBindMode` 配置项，用于控制对象字面量 `v-bind` 的产物模式：** [`dac5c9f`](https://github.com/weapp-vite/weapp-vite/commit/dac5c9fbd8dbc96e40619aab5f3c38287bf57699) by @sonofmagic
  - `runtime`（默认）：保持现有行为，使用运行时中间变量（如 `__wv_bind_0`）
  - `inline`：直接内联对象字面量，并输出为 `{{ { ... } }}`（插值两侧补空格，避免出现 `{{{`）

  这可以兼容旧项目在小程序端对连续三个花括号的编译限制，同时默认行为保持不变。

## 0.1.2

### Patch Changes

- 🐛 **fix object-literal component prop binding in template compilation** [`4ea5edc`](https://github.com/weapp-vite/weapp-vite/commit/4ea5edc17db281bf3167620906d1a27f91be3a1a) by @sonofmagic
  - 修复组件属性 `:prop="{ ... }"` 在小程序模板中生成非法属性表达式的问题
  - 将顶层对象字面量绑定下沉到运行时 `__wv_bind_*` 计算属性
  - 新增 `e2e-apps/object-literal-bind-prop` 与对应 e2e 回归测试

## 0.1.1

### Patch Changes

- 🐛 **fix class/style runtime stability for dynamic class expressions and scoped-slot v-for cases** [`2be2749`](https://github.com/weapp-vite/weapp-vite/commit/2be27498a498fb1e85c5533cc521eb42bdad2ba8) by @sonofmagic
  - 为 class/style 的 JS 运行时计算增加表达式异常保护，避免在 `v-if` 守卫与列表项暂不可用时中断渲染
  - 修复 scoped slot 虚拟模块在 class 计算代码中缺失 `unref` 导入的问题
  - 补充相关单元测试与 e2e 回归用例，覆盖 `v-for` 动态 class 与 `root.a` 这类场景

## 0.1.0

### Minor Changes

- ✨ **将 Vue 模板 `:class` / `:style` 的默认运行时从 `auto` 调整为 `js`，减少“WXS 模式下表达式级回退到 JS”带来的行为分岔，提升不同表达式形态下的一致性与可预期性。** [`65f9f13`](https://github.com/weapp-vite/weapp-vite/commit/65f9f131549181dcb23ac3f2767970663bd6c3c7) by @sonofmagic
  同时保留 `auto` / `wxs` 可选策略：
  - `auto` 仍会在平台支持 WXS 时优先使用 WXS，否则回退 JS。
  - `wxs` 在平台不支持时仍会回退 JS 并输出告警。

  更新了对应的配置类型注释与文档示例，明确默认值为 `js`。

## 0.0.7

### Patch Changes

- 🐛 **fix: 支持小程序事件修饰符 `.stop` 并完善修饰符校验与测试矩阵。** [`eef1eec`](https://github.com/weapp-vite/weapp-vite/commit/eef1eec1a5d73feaa8e82a74ebf4b5d7270159aa) by @sonofmagic
  - 模板编译器将 `@tap.stop` 视为阻止冒泡语义，输出 `catchtap`（含捕获组合输出 `capture-catch:tap`）。
  - WXML 扫描链路同步支持 `.stop`，与 `.catch/.capture/.mut` 前缀决策保持一致。
  - ESLint `vue/valid-v-on` 放行 weapp 场景常用修饰符，避免 `@tap.catch/@tap.mut/@tap.capture` 误报。
  - 补充编译与扫描单元测试矩阵，覆盖 `stop/catch/capture/mut` 及与 Vue 常见修饰符组合场景。

- 🐛 **fix: 修复模板事件修饰符在小程序平台的事件前缀映射。** [`f4acdd8`](https://github.com/weapp-vite/weapp-vite/commit/f4acdd873496eb94b67bc1531434f6064e5f71a1) by @sonofmagic
  - Vue 模板编译新增 `@tap.catch`、`@tap.capture`、`@tap.capture.catch`、`@tap.mut` 的事件前缀识别与转换。
  - 微信/抖音/百度平台按修饰符输出 `catchtap`、`capture-bind:tap`、`capture-catch:tap`、`mut-bind:tap`。
  - 支付宝平台保持对应语义输出 `catchTap`、`captureTap`、`captureCatchTap`，并补充多平台矩阵测试覆盖。

## 0.0.6

### Patch Changes

- 🐛 **fix: 修复 class/style helper 在微信与支付宝脚本模块语法差异下的兼容回归。** [`6e7c559`](https://github.com/weapp-vite/weapp-vite/commit/6e7c55998303f0c50857f439becae8e30e3615d6) by @sonofmagic
  - `@wevu/compiler` 的 class/style helper 改为按脚本扩展名分支生成：
    - `.wxs` 保持 `module.exports`、`Array.isArray` 与 `String.fromCharCode` 路径，恢复微信端行为。
    - `.sjs` 继续使用 `export default`，并避免 `Array` / `String.fromCharCode` 等在支付宝 SJS 下受限的标识符。
  - `weapp-vite` 补充对应单测断言，分别覆盖 `wxs` 与 `sjs` helper 输出约束。
  - 在 `e2e-apps/wevu-runtime-e2e` 新增 `pages/class-style/index.vue`，补充 class/style 多形态绑定示例，并同步 `weapp/alipay/tt` e2e 快照，防止后续回归。

- 🐛 **fix: 修复支付宝 SJS 运行时对 `Array` 标识符的兼容问题。** [`b854454`](https://github.com/weapp-vite/weapp-vite/commit/b8544544227c1212ced1756d17115a1cd76a5578) by @sonofmagic
  - `class/style` 运行时辅助脚本不再使用 `Array.isArray`，改为通过 `Object.prototype.toString` 判断数组。
  - `hyphenate` 不再依赖 `String.fromCharCode`，改为 `charAt(i).toLowerCase()`，降低 SJS 语法限制下的风险。
  - 增加对应测试断言，确保后续不会再次生成含 `Array` 标识符的 SJS 辅助代码。

- 🐛 **fix(alipay): 按脚本扩展名生成 class/style helper 导出语法。** [`ba941e7`](https://github.com/weapp-vite/weapp-vite/commit/ba941e77e8dceaba9ba8acc9ecec0acc348604b1) by @sonofmagic
  - 当 helper 输出为 `.sjs` 时，使用 `export default` 导出，避免支付宝 SJS 对 `module` 标识符限制导致的编译错误。
  - 当 helper 输出为 `.wxs` 时，继续使用 `module.exports`，保持微信等平台兼容行为不变。
  - weapp-vite 在发出 class/style helper 时，改为显式传入当前脚本扩展名，确保不同平台走对应导出策略。
- 📦 **Dependencies** [`7f1a2b5`](https://github.com/weapp-vite/weapp-vite/commit/7f1a2b5de1f22d5340affc57444f7f01289fa7b4)
  → `rolldown-require@2.0.6`

## 0.0.5

### Patch Changes

- 📦 **Dependencies** [`b15f16f`](https://github.com/weapp-vite/weapp-vite/commit/b15f16f9cc1c3f68b8ec85f54dcd00ccfe389603)
  → `rolldown-require@2.0.5`

## 0.0.4

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic
- 📦 **Dependencies** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f)
  → `@weapp-core/shared@3.0.1`, `rolldown-require@2.0.4`

## 0.0.3

### Patch Changes

- 🐛 **升级多处依赖版本（Babel 7.29、oxc-parser 0.112、@vitejs/plugin-vue 6.0.4 等）。** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628) by @sonofmagic
  - 同步模板与示例的 tdesign-miniprogram、weapp-tailwindcss、autoprefixer 等版本，确保脚手架默认依赖一致。
- 📦 **Dependencies** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628)
  → `rolldown-require@2.0.3`

## 0.0.2

### Patch Changes

- 📦 **Dependencies** [`0f4dcbf`](https://github.com/weapp-vite/weapp-vite/commit/0f4dcbf91630b3c0222ac5602b148ee5d500dd17)
  → `rolldown-require@2.0.2`

## 0.0.1

### Patch Changes

- 🐛 **将 Vue SFC 与 wevu 编译逻辑迁移到 `@wevu/compiler`，由 `wevu/compiler` 统一导出，`weapp-vite` 改为使用新编译器入口并清理重复实现。** [`5b1b6c3`](https://github.com/weapp-vite/weapp-vite/commit/5b1b6c33746417911cc4490ce47967fb510171ce) by @sonofmagic
