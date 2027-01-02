# @weapp-vite/web

## 2.4.3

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
  - rolldown-require@2.1.14
  - wevu@7.17.0

## 2.4.2

### Patch Changes

- Updated dependencies:
  - rolldown-require@2.1.13
  - wevu@7.16.2

## 2.4.1

### Patch Changes

- fix(runtime): 修复 Web 组件实例的 `$el` DOM 访问。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- fix(web): 修复 Web 原生节点模板引用缺少 `$el` 的问题，使 Wot UI 密码输入框可以在真实输入节点上监听和清理粘贴事件。

- Updated dependencies:
  - @weapp-core/constants@0.6.8
  - @weapp-core/shared@3.6.4
  - @weapp-vite/wxml@0.0.10
  - rolldown-require@2.1.12
  - wevu@7.16.1

## 2.4.0

### Minor Changes

- feat(web): 支持 Web 运行时自定义短路由（`customRoutes`）与旧路径重定向（`redirects`）

  - 在 `runtime.routing` 新增 `customRoutes`（支持 `string | string[]` 多别名与构建期函数 `(pages) => Record<string, string | string[]>`）及 `redirects` 配置，自动归一化前导与末尾 `/`，业务层 `page.route`、`getCurrentPages()` 与导航 API 保持原始 `pageId` 无感兼容。
  - 支持旧路径/多跳链式重定向、query 透传合并（入参优先）、防循环与最大跳数保护，以及通过 `replaceState` 将入站别名和重定向地址栏规范化为主路径。
  - 对多页路径冲突、指向未注册页面、与未自定义页面默认路径碰撞、循环重定向和超跳数场景接入 `runtime.warnings` 告警。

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
  - rolldown-require@2.1.11
  - wevu@7.16.0

## 2.3.2

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, @vitejs/devtools, @vitejs/devtools-kit, @vue/language-core, ai, lru-cache, miniprogram-api-typings, postcss, rolldown, sass, sass-embedded, tdesign-miniprogram, tsdown, vite, vite-plus, vue-router, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)；tdesign-miniprogram-fixed(tdesign-miniprogram)。

- fix(weapp-vite): 保留用户声明的小程序构建 external 配置，并合并框架自动识别的 npm external。

  修复 Web 页面从包根入口具名导入 Wevu 组件时只显示空标签的问题，支持将组件重命名后用于模板。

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

- fix(hmr): 将 Vite 宿主和新建项目的 Vite 版本固定到 8.4.4，配套 Rolldown 1.5 拉取式协议，避免新安装的项目无法启动有状态热更新。

  已自行指定 Vite 版本的项目请将宿主依赖同步到 8.4.4，确保编译器与插件使用同一份 Vite。启动前检查受支持的 HMR 协议，缺少能力时保留结构化错误和关闭清理。

- fix(web): 保持新版 Canvas 的显示尺寸与组件布局一致

  Web 端 `type="2d"` 和 `type="webgl"` 画布的位图随 DPR 扩大时，不再放大或裁切实际显示。旧版 Canvas 的行为不变。

- fix(web): 让页面和组件收到窗口尺寸变化

  Web 预览窗口尺寸变化时，当前页面的 `onResize` 和组件的 `pageLifetimes.resize` 能收到新的逻辑宽高。使用 `useGraphicsPage()` 的 2D 和 WebGL 画布随布局重绘，不需要另绑窗口监听。

- fix(web): 修复多列 picker 在联动更新 range 或回写同一 value 后，将待确认的选中项重置为外部值的问题。

- fix(web): 恢复 WebGL Canvas 触摸事件的捕获和冒泡

  Web 端 `type="webgl"` 的触摸事件与 `type="2d"` 一致，父容器也能监听，事件保留标准坐标和画布内相对坐标。不影响旧版 Canvas。

- Updated dependencies:
  - @weapp-core/constants@0.6.6
  - @weapp-core/shared@3.6.2
  - @weapp-vite/wxml@0.0.8
  - rolldown-require@2.1.10
  - wevu@7.15.0

## 2.3.1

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

- fix(react): 修复嵌套节点的一次点击重复触发祖先处理函数的问题。子节点调用 `stopPropagation()` 后，即使随即移除自身，也不会再触发 React 祖先的点击处理函数。

  静态原生组件同时声明 `onTap` 和 `onTapCapture` 时仍保留两个原生绑定，以接收只捕获或只冒泡的自定义 `tap`；同时经过两个阶段的点击在该组件上仍可能重复触发。

- fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。

  无 `<script>` 的 Vue 页面和组件也会注册拦截所需的方法，不再生成指向缺失方法的事件绑定。

  修复继承配置中的 TypeScript 通配路径在消费者构建中无法解析的问题。

- Updated dependencies:
  - @weapp-core/constants@0.6.5
  - @weapp-core/shared@3.6.1
  - @weapp-vite/wxml@0.0.7
  - rolldown-require@2.1.9
  - wevu@7.14.0

## 2.3.0

### Minor Changes

- feat(web): 新增 `@weapp-vite/web/elements` 入口，可在纯 Web 项目按需注册视觉元素且不引入模板编译与小程序全局对象。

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
  - rolldown-require@2.1.8
  - wevu@7.13.0

## 2.2.8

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
  - rolldown-require@2.1.7
  - wevu@7.12.2

## 2.2.7

### Patch Changes

- Updated dependencies:
  - wevu@7.12.1

## 2.2.6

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
  - rolldown-require@2.1.6
  - wevu@7.12.0

## 2.2.5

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

- Updated dependencies:
  - @weapp-core/constants@0.6.1
  - @weapp-core/shared@3.5.1
  - @weapp-vite/wxml@0.0.3
  - rolldown-require@2.1.5
  - wevu@7.11.1

## 2.2.4

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- fix: 修复嵌套文本格式化引入可见空白、setup 初值到达前创建子组件产生属性类型警告，以及外部 script setup 导入组件时路径解析错误的问题。覆盖普通 setup 和纯数据规则下的首帧交付，同步 headless 的宿主属性语义，并补充作者复现与审查边界的真实 DevTools、headless 回归验证。

- feat(react): 增加抖音 Render Mode V2 原生 DOM renderer 配置与后端，保留 legacy 默认行为。

  同步发布共享 constants 的公开直接依赖包，确保依赖范围随新增 renderer 常量一起更新。

- fix: 同步发布 Teleport 配置支持及依赖 `@weapp-core/constants` 的公开包，确保发布后的依赖版本范围保持一致。

- feat(wevu): 为 SFC 增加可选的抖音 Render Mode V2 原生 DOM 编译与渲染，默认保持 legacy。

  通过 `weapp.wevu.renderer` 选择 `legacy`、`auto` 或 `native-dom`。TT 的 auto 在首次 setup 前检测文档能力，缺失时使用原模板；原生路径使用 Wevu 响应式与调度器驱动节点更新，不调用 setData。React 与 Wevu 共享平台能力探针和原生组件创建契约。

  首版支持同步 setup 的 SFC、条件、列表、插槽、组件 props/emit/model、style 清理、事件与卸载；未适配的组合明确报错。真实 TT runtime 验收待补。

- Updated dependencies:
  - @weapp-core/constants@0.6.0
  - @weapp-core/shared@3.5.0
  - @weapp-vite/wxml@0.0.2
  - rolldown-require@2.1.4
  - wevu@7.11.0

## 2.2.3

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
  - rolldown-require@2.1.3
  - wevu@7.10.0

## 2.2.2

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.5.3
  - wevu@7.9.0

## 2.2.1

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

- feat(wxml): 新增可在 Node 和浏览器运行的多平台模板解析与序列化包

  支持保留原文的受控编辑、完整源码范围、裸属性和脚本边界。统一构建、语言工具、Web 和 simulator 的模板解析基础，并提供与 htmlparser2、dom-serializer 对照的可复现性能基准。

- feat(wxml): 新增平台无关模板核心与声明式方言预设，保留编辑上下文并统一模板消费配置；提供冻结主线性能对照，去重相同测量任务并增加快速诊断与组合验收入口。

- fix(web): 修复 Web 覆盖率在 Vitest 5 中漏采集源码的问题，补齐 Web 运行时、Web API 和命令入口的边界回归，并合并由内部输入约束保证的重复兜底。

  修复现代 Sass 编译接口未按缩进语法处理 `lang="sass"` 的问题，保留 SCSS、预处理配置及模板构建行为。

- Updated dependencies:
  - @weapp-core/constants@0.5.2
  - @weapp-core/shared@3.4.2
  - rolldown-require@2.1.2
  - wevu@7.8.1

## 2.2.0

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

- Updated dependencies:
  - @weapp-core/constants@0.5.1
  - @weapp-core/shared@3.4.1
  - rolldown-require@2.1.1
  - wevu@7.8.0

## 2.1.0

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

- fix(web): 补齐常用 wx 兼容接口，并提示未知模板标签。

  增加 `hideToast`、`hideShareMenu`、`hideHomeButton`、`reportEvent`，以及 `onError` / `offError`、`onUnhandledRejection` / `offUnhandledRejection`、`onThemeChange` / `offThemeChange` 兼容入口。公开导出与各平台全局别名保持一致；分享菜单、返回首页按钮和埋点接口仅兼容调用，不提供微信平台能力。

  `onError` 接收包含可用堆栈的错误字符串，未处理拒绝事件保留原始 `promise` 和 `reason`；最后一个订阅移除后释放浏览器监听器。

  `hideToast` 取消当前关闭定时器，避免旧回调隐藏后来展示的 toast。

  编译期提示可能拼写错误或未注册的 WXML 标签，覆盖 `include` / `import` 模板；合法 HTML、SVG、MathML、官方原生组件和编译器导航栏不产生此告警，渲染行为不变。

- fix(web): 修复滚动分页，并完善 scroll-view 定位和边界事件。

  页面滚动进入距底部 50px 的区间时，在 `onPageScroll` 后调用一次 `onReachBottom`。内容不足一屏、页面切换时恢复滚动位置，以及滚动回调内发生导航时不会误触发；`page.json.onReachBottomDistance` 自定义距离尚未支持。

  `scroll-view` 支持 `scrolltolower` / `scrolltoupper`，`detail.direction` 对应 `bottom` / `right` / `top` / `left`。`lower-threshold` / `upper-threshold` 默认 50px，支持 px / rpx；内容不可滚动时不派发。

  边界事件仅在进入阈值区间时派发，离开后可再次触发；追加内容或尺寸变化后也能继续分页，横纵轴分别判断。

  支持 `scroll-into-view` 目标定位、`scroll-into-view-alignment` 对齐（默认 `start`，另支持 `center` / `end` / `nearest`）和 `scroll-into-view-offset` 偏移（默认 0）；修复动态目标、`enable-flex` 子项布局及默认滚动条行为。

  `scrollstart` / `scrollend` 使用浏览器滚动事件与 150ms 静默窗口模拟；`refresher` 下拉刷新仍未实现。

- fix(web): 统一 WXSS 与内联样式的设备视口和 rpx 换算。

  运行时变量模式下，`vw` / `vh` / `vmin` / `vmax` 按设备视口换算，修复宽屏下默认 375px 设备视口中的弹层、遮罩和固定栏溢出。使用 `--weapp-viewport-width` / `--weapp-viewport-height`，后者默认值为 `100dvh`；`pxPerRpx` 静态换算模式保持原有行为。

  编译模板与旧字符串模板的动态内联样式共用 WXSS 单位配置，正确处理数组声明、自定义 rpx 变量和静态比例，并保留空值与属性移除行为。

  单位转换正确处理嵌套表达式与重复转换；字符串、资源 URL、变量名，以及安全区的显式 fallback 和注释不会被误改。

  手动初始化兼容既有 rpx 设计宽度与变量名，显式 `styleUnits` 优先；省略配置时同步重置内联样式转换与根 CSS 变量，空路由也会完成初始化。

- fix(web): 保留 data-* 完整表达式的原始值类型。

  编译模板与旧字符串模板的事件、组件事件、选择器和交叉观察器保留数字、布尔值、对象及数组，修复这些值被字符串化的问题；DOM 属性仍可按字符串查询，更新、移除和重新连接时读取保持正确。

  HTML 属性名按 DOM 的 ASCII 大小写规则归一，避免 `data-itemName` 与 `data-item-name` 串值；SVG/XML 保留大小写敏感语义。

  模拟器的交叉观察器回调同样保留 dataset 原始值类型，与事件和选择器读取保持一致。

- Updated dependencies:
  - @weapp-core/constants@0.5.0
  - @weapp-core/shared@3.4.0
  - rolldown-require@2.1.0
  - wevu@7.7.0

## 2.0.1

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

- fix(web): 修复 Web 开发模式增删或恢复页面时入口缓存与路由扫描不同步的问题，确保浏览器重载后使用完整的新页面表，避免命名路由已更新却仍提示页面不存在。结构事件共用串行扫描与完整来源记录，避免重命名期间发布中间拓扑或遗漏同批小程序页面变更。原生 HMR 与路由 watcher 依据路由签名及源码指纹共享发布回执，避免同一次页面恢复重复重载，同时保留源码变化、发送失败及宿主替换后的正常通知。

- fix: 修复 JSX/TSX 模板热更新绕过注册能力检查、导致页面数据与实际渲染不一致的问题。共享模板、内联事件、计算绑定和动态岛注册语义变化时切换为完整重载，纯方法脚本更新继续保留状态；跨文件静态展开同时沿用当前构建的冻结源码，避免读取后续保存的内容。模拟器增加显式编译模板注册与提交能力，避免仅修改磁盘文件就被误判为宿主模板已更新。

  修复 Wevu、Tailwind CSS 与 TDesign 模板的 npm 文件筛选，保留组件入口实际引用的 `type.js`、配置状态管理和语言包等完整传递依赖，避免 classic 完整发布存在悬空模块依赖；零售模板与示例使用显式媒体组件入口，并检查产物路径完整；脚手架同步提供修正后的模板。

  React 静态模板和 dynamic 模板更新目前均缺少经真实微信宿主验证的状态保留能力，统一按编译结果明确切换为 classic；解析错误与编译错误继续报告。请求的 HMR 模式配置保持原值，后续修改沿用本次开发会话的 classic 决策。

  React 自动渲染选择仅对编译器明确声明不支持的合法结构退回 dynamic；语法、内部编译和原生 bridge 错误保持失败并保留上一份完整模板，不再被包装成成功回退。

  原生 Vue 的 Patch 与 Noop 交付统一根据冻结源码判断模板和样式变化，避免 Tailwind 内容通知覆盖样式分类后继续发布旧 CSS；纯脚本修改仍保留无需视觉快照编译的路径。

  classic 开发发布以完整产物内容更新 App 入口，让微信开发者工具自动完整重载，避免后续 TSX 混合模板和脚本保存出现新事件逻辑配旧模板；保持用户原有热重载开关，stateful 支持的更新继续保留状态。

- fix(simulator): 修复 headless 原生控件的渲染与默认提交能力

  - Node/browser 共用原生 form submit 默认动作，保留按钮禁用、catch 路径、组件/插槽归属、折叠宿主事件与异步结果边界；具名原生字段从当前渲染绑定收集，picker 数组不再依赖字符串反推。
  - 后续原生监听器同步失败时仍收尾已启动的异步处理；多个失败通过带原始 cause 的 AggregateError 保留，不遗留未处理的 Promise 拒绝。
  - WXML 保留 XML 节点结构，避免 HTML 解析规则丢弃嵌套表单。
  - rich-text 的结构化节点和 HTML 字符串生成可观察的惰性渲染内容，支持替换与清空，不执行 WXML、事件或伪造的模拟器元数据。
  - 浏览器预览阻止富文本链接和 HTML 表单的额外默认导航，保留模拟器自己的 tap/submit 分发；冷启动浏览器验证提前发现依赖，避免测试中途重新优化和重载。
  - 新增独立的 `@weapp-core/shared/rich-text` 安全树子入口，迁移 Web 现有规则供模拟器共同使用，根入口不加载 HTML 解析器。

  此变更不补齐未绑定输入状态、自定义 form-field 值导出、reset 或真实 formId 上报；headless 与浏览器验证不替代微信 IDE、真机验收。

- perf(web): Web WXML 递归依赖扫描复用模板分析阶段，避免为不会输出的依赖重复生成渲染代码，同时保持依赖顺序、特殊节点处理和诊断语义。

- fix(web): 修复 Web 开发模式删除并恢复 Vue 页面时，已脱离注册模块的旧模板和样式节点导致重复整页刷新的问题，保留仍然有效的共享外部块热更新。

- fix(web): 修复 Web 开发模式恢复 Vue 页面时，应用与页面通知交错导致旧扫描快照保留失效模板节点并重复整页刷新的问题；热更新统一使用实际提交扫描的前后快照，保留删除组件、外部块和样式语言变化的传播。

- Updated dependencies:
  - @weapp-core/constants@0.4.0
  - @weapp-core/shared@3.3.0
  - rolldown-require@2.0.36
  - wevu@7.6.0

## 2.0.0

### Major Changes

- feat(engines)!: 将框架及编译依赖链的 Node.js 支持范围对齐为 `^22.18.0 || ^24.11.0 || >=26.0.0`，不再承诺 Node 20、23、25 或低于最低补丁版本的环境。CLI 在加载构建依赖前读取发布包声明并明确拒绝不支持的运行时；发布消费检查覆盖三系统最低版本和当前支持的 LTS 补丁版本。已有项目请先升级 Node.js；脚手架自身仍要求 Node 22.22.2、24.15.0 或 26 及以上版本，不降低其依赖所需版本。

### Patch Changes

- fix(hmr): 修复 classic 与原生 watch 连续编辑中的依赖遗漏、产物误删和重复重建，所有最终输出仍由 bundler 原生 emit/write 持久化。

  - App 启动脚本及依赖始终由 bundler 构建，样式与配置更新不再用中间脚本覆盖入口。JS、WXML、WXSS、JSON 同批或拆批编辑保留完整输出归属、未变产物和用户文件。
  - public 资源纳入发布与删除账本；开发重建失败保留上次成功产物，写出成功后再清理已删除页面与旧 chunk。入口拓扑与上次完整扫描比较，串行处理初次构建和启动期间的事件。
  - 自动路由结构变化直接交给当前构建控制器；源码 JSON、Vue 宏和 SFC 快照按当前批次失效，组件删除、声明关闭与恢复同步更新绑定，保留显式源码配置和原子替换。
  - Web Vue SFC 的模板、样式和脚本共用已完成快照，统一 Windows 路径身份，重扫未完成或失败时不读取尚未发布的源码。
  - 保留物理组件 shared chunk、公开 Wevu runtime 导出及传递依赖；`hmr.sharedChunks: 'off'` 仅发布变化入口及其必要依赖，完成平台 API 重写且不扩散其他入口重建。
  - SFC 分类、编译与外部样式使用同一输入快照；CSS 变量恢复同步交付脚本。统一原生与模块图样式真实身份，去重合并 sidecar 回退，避免重复或覆盖；原生样式删除事件的登记生命周期保持原边界。
  - WXML/JSON 转换依赖和第三方 provider 输入接入宿主模块图与账本；根目录外的已登记 WXML 依赖删除后仍能观察重新创建，移除最后引用时正确退役依赖边。
  - 提前登记 npm、worker 和库声明依赖，防止首轮写出、语法恢复后或 macOS 连续保存遗漏事件；保留 worker 失败后的监听、配置恢复与旧产物清理。
  - 快照配置容器逐轮隔离并保留用户插件身份；解析器、provider 与配置监听遵循各自会话生命周期，修复外部脚本连续保存使用已释放解析器及重复配置重启。
  - 同步独立分包输出归属、诊断资产过滤和 Wot UI `wd-qr-code` 自动导入。

- fix(web): 修复 Web 原生/Wevu 应用的样式、事件与宿主实例桥接，并保持对应 simulator 事件语义一致。

  - Vue 与原生 App 入口共享应用样式状态，按页面/组件隔离选项处理主题继承和局部覆盖；支持外部与内联样式热更新、移除及重新添加而不重置页面状态。避免选择器权重漂移和样式拼接破坏合法 `@import`。
  - 分离组件自定义事件与同名原生事件，避免一次点击重复回调；保留名称、载荷、冒泡、捕获和手势别名，legacy 模板保留节点时正确复用或替换监听器。
  - 分离 props 输入和 setup 方法，保留同名 Boolean 属性；完整方法快照支持替换与移除，调用时读取最新 runtime 和原生 receiver，setup 方法优先于静态方法，普通实例显式赋值、访问器和不可配置属性保持原边界。
  - 修复嵌套对象、数组和同引用整值提交后的深层输入投影；simulator Node/browser 共用声明树事件路径，保持普通祖先、组件边界、catch、源宿主目标及重渲染监听实例归属。
  - canvas 仅在对应尺寸属性真正变化时调整位图，普通属性同步、重复尺寸或重新挂载不再清空绘图，保留绘图 API 直接设置的尺寸。

- fix(web): 修复 Web 插件的 PostCSS 配置与 Vite 模块图类型，使其可直接作为 Vite Plugin 使用，并补充类型回归覆盖。

- feat(wevu): 完善 Wevu 首次绑定、原生插槽上下文和热更新响应式契约，并补充可选 setData 阶段观察能力。

  - 微信目标在 `scopedSlotsRequireProps: true` 且 attached setup 时，普通原生插槽可同步注入最近 Wevu 承载者上下文，保留对象、响应式状态、方法身份与多实例隔离；不增加包装节点或改变原生 export。
  - 原生声明关系独立于插槽是否可见，支持初始关闭、具名/转发/嵌套插槽及有效唯一原生 key 的循环重排、隐藏创建和卸载重建；最近内部父链不受 export/expose 过滤影响，Options API 别名仍保留组件身份。
  - 默认增强模式下，普通节点包裹的 Wevu 子组件在嵌套插槽中同样保留最近普通模板父组件，避免错误继承外层 Provider；此项父链修复不局限于上述原生插槽增强选项。
  - 保留模板表达式、循环和解构别名的声明作用域及无法投影 key 的降级诊断。created setup、其他宿主和未参与编译组件保持明确支持边界；非微信产物裁剪未启用的原生声明协议，Web 沿用既有插槽语义。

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
  - rolldown-require@2.0.35
  - wevu@7.5.0

## 1.6.0

### Minor Changes

- 为 `wevu/router` 增加显式启用的会话内滚动恢复：支持 WebView 页面、WebView/Skyline `scroll-view` 和自定义快照，默认按包含 query 的 `fullPath` 与容器 `id` 隔离位置。自动模式只在新建页面的路由、就绪与宿主提交完成后恢复，不覆盖原生返回页或保留 tab 的位置；异步业务内容可手动恢复，并通过活动性检查与清理 API 避免迟到写入。

  编译器识别页面滚动适配器并启用所需页面事件；Web 与 headless 宿主补充带路由事件标识的阶段通知及共享能力契约，协调已有页面滚动恢复的执行权。重复切换当前唯一 tab 保持无操作，不新增历史项、制造路由事件或覆盖滚动快照。页面滚动观察器保留原有业务 hook 的优先级；宿主已发送实际滚动事件时，不再额外合成 API 通知或误通知导航后的页面。模拟器等待实际 renderer 提交，在支持的显式尺寸范围内裁剪滚动位置，并统一预览与测试节点的原生点击传播；途中销毁或重建组件不改变本次交互的原始归属。工作台替换项目时关闭旧会话，阻止旧提交确认新预览；初始化或导入失败时保留当前可用预览。

  修正 `Component` 页面滚动方法的原生注册，确保真实页面滚动进入观察器；对原生同路径 `reLaunch` 的空完成 ID，按已确认新页面的宿主身份严格关联，不接受迟到的旧页面通知。

  同步滚动恢复的接入示例、公开类型、SDK/渲染器边界和会话清理说明，并联动更新脚手架。快照只保留在当前运行会话的内存中，不跨冷启动持久化。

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

- Updated dependencies:
  - @weapp-core/constants@0.3.0
  - @weapp-core/shared@3.2.7
  - rolldown-require@2.0.34
  - wevu@7.4.0

## 1.5.6

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- 根据六类小程序与 Web 构建目标自动裁剪 Wevu 宿主适配，移除未使用的首航路由与 JSX island 实现，并避免 SFC 子组件注册重新引入完整兼容工厂。保留动态公开 API 和跨平台 adapter 行为，补充七端体积门禁与真实消费回归，同步脚手架随包指引。

- Updated dependencies:
  - @weapp-core/constants@0.2.7
  - @weapp-core/shared@3.2.6
  - rolldown-require@2.0.33
  - wevu@7.3.0

## 1.5.5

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
  - @weapp-core/shared@3.2.5
  - rolldown-require@2.0.32
  - wevu@7.2.0

## 1.5.4

### Patch Changes

- 升级 weapp-tailwindcss 至 5.5.6，同步工作区默认依赖、固定版本回归环境及脚手架模板映射，使新建项目与仓库验证使用一致的 Tailwind 集成版本。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, eslint, lru-cache。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - weapp-vite：dependencies.@babel/preset-env
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 由 Web 运行时公开入口显式安装小程序全局 API，避免拆分发布模块经过生产摇树优化后丢失 `wx`、`getApp` 和 `getCurrentPages`，恢复原生与 Wevu 路由导航。

- Updated dependencies:
  - @weapp-core/constants@0.2.5
  - @weapp-core/shared@3.2.4
  - rolldown-require@2.0.31
  - wevu@7.1.4

## 1.5.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- Updated dependencies:
  - @weapp-core/constants@0.2.4
  - @weapp-core/shared@3.2.3
  - rolldown-require@2.0.30
  - wevu@7.1.3

## 1.5.2

### Patch Changes

- 修复 Web 生产构建错误移除运行时 polyfill 全局安装副作用的问题，确保 `wx`、`getApp` 和 `getCurrentPages` 在生产包中可用。

- Updated dependencies:
  - wevu@7.1.2

## 1.5.1

### Patch Changes

- 修复 Web 运行时在生产构建 tree-shaking 后丢失 `wx`、`getApp` 和 `getCurrentPages` 全局安装的问题。

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- Updated dependencies:
  - @weapp-core/constants@0.2.3
  - @weapp-core/shared@3.2.2
  - rolldown-require@2.0.29
  - wevu@7.1.1

## 1.5.0

### Minor Changes

- 新增独立的 `@wevu/query` 服务端状态管理包，提供类型关联查询键、共享请求与缓存、失效刷新、作用域隔离、mutation、分页查询，以及 Wevu 响应式和页面生命周期接入。应用前后台与网络状态通过显式微信宿主适配器驱动，不内置持久化或自动重试策略。

  为 simulator 增加应用显示/隐藏监听和显式测试控制，并支持在执行小程序入口前等待 `configureSession` 配置完成。查询回归通过仅限指定回环源与查询路径的测试传输访问真实 HTTP 服务，默认 request mock 和 strict mock 策略保持不变。

  应用事件分发对齐真实微信开发者工具：保留同一监听器的重复注册，按事件快照处理派发期间的增删，取消监听时移除全部同引用注册；冷启动保持 App 显示钩子先执行，后续恢复与隐藏则先执行 wx 监听器。

  自定义 `HeadlessWxDriver` 实现需要补齐 `onAppShow`、`offAppShow`、`onAppHide`、`offAppHide` 四个方法；内置 Node 与 browser driver 已同步迁移。

  Web runtime 同步支持 `wx.onAppShow`、`wx.offAppShow`、`wx.onAppHide`、`wx.offAppHide`，保持相同的监听快照、重复注册与回调顺序。浏览器隐藏事件向 wx 监听器与 App 钩子传递同一份 `{ reason: 3 }`，表示无法区分微信退出来源的“其他”原因；同时修正公开类型入口，使其指向实际生成的 `.d.mts` 声明文件。

### Patch Changes

- 修复 Web scroll-view 更新无关属性或重新连接时重放旧滚动位置的问题，保持横纵轴的独立输入同步。

- 同步更新对 `@weapp-core/constants` 的依赖版本，使国际化、React、Web 运行时与测试工具使用本轮修复所需的公共运行时常量。

- 修复 Vue 类型优先的可选、可空和联合类型 props 在微信原生属性层提前被转换的问题。启用空值传输兼容时使用无主类型约束的原生描述符，保留默认值和显式原生属性覆盖，并正确尊重 `allowNullPropInput: false`。

  Web 注册入口不再应用小程序宿主的空值传输降级，保留 DOM 布尔、数字、对象和数组属性的解码类型，避免组件交互和视觉表现回归。

- 修复响应式 `setData` 在宿主提交失败或乱序完成后仍沿用未提交快照的问题，确保 Web 适配器可重试同值渲染；导出的 `nextTick` 继续只等待 JavaScript 与响应式调度队列，Web Options API `$nextTick` 会额外等待当前 Lit 提交。

  原生实例 `$nextTick` 现在等待宿主提交与模板 ref 完成，ref 或原始回调失败会拒绝本轮等待但不阻止后续恢复；隐藏缓冲保留最早失败，过期 selector 回调不能覆盖新 ref。Web 实例在属性更新或 HMR 恢复后改为等待当前渲染，不再复用已经失败的旧提交。

- 修复 Web 嵌套 scroll-view 内层滚动重复触发外层监听的问题，滚动事件仅由实际滚动的视口派发。

- 重构 Wevu 可选运行时能力的安装边界：编译产物会按模板元数据和应用选项显式安装所需能力，未使用 patch、模板 ref、内联事件、高频告警、作用域插槽或 layout 的小程序不再携带对应实现；公开 `wevu` 入口继续保留原有动态配置行为。

  能力分析沿用配置初始化表达式所属的词法作用域，不再被调用位置的同名局部变量误导；提取后的作用域插槽组件也会依据自身 layout host 元数据安装 layout 能力。

  按需 patch 与 diff 共用宿主提交跟踪，保证 setData 派发期间新增的 computed 变更不会丢失；清空模板 ref 绑定时会使旧异步查询失效，避免实例 `$nextTick` 读到已移除的引用。

- 修复 Web 原生 input 未应用 bindinput 处理函数同步字符串返回值的问题，支持空字符串且不改写其他控件、自定义事件或异步返回值。

- 修复 Web 原生组件自定义事件大小写在编译和监听桥中丢失的问题，支持同一节点上的大小写不同事件并保留原生事件别名。编译模板的运行时依赖由插件自身解析，无需应用直接安装 Web 运行时。

- Updated dependencies:
  - @weapp-core/constants@0.2.2
  - wevu@7.1.0

## 1.4.21

### Patch Changes

- Updated dependencies:
  - wevu@7.0.4

## 1.4.20

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.1
  - wevu@7.0.3

## 1.4.19

### Patch Changes

- 将 Web 运行时依赖解析延迟到 Vite 插件配置阶段，避免 Node.js 专用模块泄漏到浏览器运行时产物；同时支持按小程序包的 `miniprogram` 字段解析组件，并让 Sass 查找 pnpm 提升后的工作区依赖。

- Updated dependencies:
  - rolldown-require@2.0.28
  - wevu@7.0.2

## 1.4.18

### Patch Changes

- Updated dependencies:
  - @weapp-core/constants@0.2.1
  - wevu@7.0.1

## 1.4.17

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：happy-dom, tsx, uview-plus, weapp-tailwindcss, zod。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- Updated dependencies:
  - wevu@7.0.0

## 1.4.16

### Patch Changes

- Updated dependencies:
  - wevu@6.25.1

## 1.4.15

### Patch Changes

- Updated dependencies:
  - wevu@6.25.0

## 1.4.14

### Patch Changes

- 将多个工作区共享依赖集中到 pnpm catalog，并同步脚手架模板的依赖映射，后续升级无需重复修改大量 package.json。

- Updated dependencies:
  - rolldown-require@2.0.27
  - wevu@6.24.0

## 1.4.13

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.0
  - wevu@6.23.0

## 1.4.12

### Patch Changes

- 同步共享常量依赖版本，确保相关公开包可以与 Wevu 样式运行时能力一起发布。

- 新增可脱离 Vite 使用的 `@weapp-vite/i18n` 运行时、编译器、原生 catalog 命令和微信构建 npm 入口。运行时统一采用 `createI18n()` 工厂实例和 `i18n.global`，通过 `i18n.behavior` 接入组件、通过 `i18n.page()` 适配传统 Page，并移除未发布的旧 singleton 入口；weapp-vite 同时提供 locale JSON 扫描校验、简单占位符预编译、WXS 模板改写、HMR，以及主包、普通分包和独立分包的资产与实例边界。

- 为 Web 自定义组件实例补齐带组件作用域的 `createIntersectionObserver`，修复依赖实例观察器的组件库在 Web 端启动失败。

- Updated dependencies:
  - @weapp-core/constants@0.2.0
  - wevu@6.22.0

## 1.4.11

### Patch Changes

- Updated dependencies:
  - wevu@6.21.0

## 1.4.10

### Patch Changes

- 升级工作区非 TypeScript 依赖并同步公共包的发布意图，覆盖 SWC、Vue tooling、Tailwind CSS、dayjs 等版本；同时兼容 SWC 1.16 函数体 AST 结构和 weapp-tailwindcss 5.3 的 Skyline 样式入口。

- 将 uview-plus 兼容基线升级至 3.8.108，补充小说阅读器与增强 Tabs 的自动导入和全运行时测试矩阵，同步新版小程序兼容补丁，并确保 Options API 局部 SFC 组件入口在并发构建中稳定注册和解析。

- 升级除 TypeScript 外的工作区依赖，同步 Oxc、Rolldown、SWC、Sass、weapp-tailwindcss 与脚手架模板依赖基线，并保持构建产物使用一致版本。

- Updated dependencies:
  - rolldown-require@2.0.26
  - wevu@6.20.5

## 1.4.9

### Patch Changes

- Updated dependencies:
  - wevu@6.20.4

## 1.4.8

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.20.3`

## 1.4.7

### Patch Changes

- 🐛 **补齐抖音平台描述符在 `@weapp-core/shared` 中的发布记录，并同步脚手架模板 catalog 与运行时依赖版本：模板依赖更新到 `magic-string@^1.1.1`、`rolldown@1.2.4`，`weapp-vite` 同步 `@vercel/detect-agent@^1.2.5`，Web runtime 统一使用 workspace catalog 中的 Rolldown 版本。** [`5fab295`](https://github.com/weapp-vite/weapp-vite/commit/5fab295bf59c714e39ebae7c617040c93692650b) by @sonofmagic
- 📦 **Dependencies** [`6fcfa80`](https://github.com/weapp-vite/weapp-vite/commit/6fcfa804012cf20ea694f244cf7f51c50fdc6b5d)
  → `wevu@6.20.2`, `rolldown-require@2.0.25`, `@weapp-core/shared@3.1.1`

## 1.4.6

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.20.1`

## 1.4.5

### Patch Changes

- 📦 **Dependencies** [`e5a8f23`](https://github.com/weapp-vite/weapp-vite/commit/e5a8f23e9bdceadaaebc0c9d747303ba221b42b8)
  → `@weapp-core/constants@0.1.17`, `wevu@6.20.0`

## 1.4.4

### Patch Changes

- 📦 **Dependencies** [`e9856a1`](https://github.com/weapp-vite/weapp-vite/commit/e9856a11c2d687a8cb3244f6672dbfe1bd67194e)
  → `wevu@6.19.4`

## 1.4.3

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
  → `rolldown-require@2.0.24`, `wevu@6.19.3`

## 1.4.2

### Patch Changes

- 📦 **Dependencies** [`b055929`](https://github.com/weapp-vite/weapp-vite/commit/b055929f8c18a2a9be800eff88f8f7806a9a4f46)
  → `@weapp-core/constants@0.1.16`, `wevu@6.19.2`

## 1.4.1

### Patch Changes

- 🐛 **升级除 TypeScript 外的依赖与 pnpm，并适配 Vite 8 的 OXC JSX 转换：已有 `esbuild.jsx: 'preserve'` 配置会同步到 OXC，避免 Wevu JSX 被误转换为 React runtime。** [#772](https://github.com/weapp-vite/weapp-vite/pull/772) by @sonofmagic
  升级至 `weapp-tailwindcss@5.2.11`，采用上游对 Tailwind v4 生成器 module ID 查询的统一清理，避免 `weapp-vite` 样式 sidecar 虚拟模块 ID 被当作磁盘路径读取，确保原生模板、脚本和样式增量更新正常输出。

  涉及包：
  - @wevu/api：dependencies.@douyin-microapp/typings
  - @weapp-vite/web：dependencies.rolldown
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - @weapp-vite/dashboard：devDependencies.@iconify/tailwind4
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - rolldown-require：dependencies.get-tsconfig
  - weapp-ide-cli：dependencies.execa
  - weapp-vite：dependencies.@vercel/detect-agent、dependencies.rolldown-plugin-dts
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 📦 **Dependencies** [`c7d8514`](https://github.com/weapp-vite/weapp-vite/commit/c7d85143aeb5edaaf5d1902a8bd3d5fe09ef570e)
  → `rolldown-require@2.0.23`, `wevu@6.19.1`

## 1.4.0

### Minor Changes

- ✨ **新增 Canvas 与视频原生组件的 Web 语义适配，支持跨 Shadow DOM 的上下文定位、常用 2D 绘图命令、媒体属性和微信形状事件。** [#748](https://github.com/weapp-vite/weapp-vite/pull/748) by @sonofmagic

- ✨ **新增 cover-view、cover-image、movable-area 与 movable-view 的 Web 运行时适配，补齐覆盖层定位、图片模式、移动边界、方向限制和微信形状拖拽事件。** [#749](https://github.com/weapp-vite/weapp-vite/pull/749) by @sonofmagic

- ✨ **为 Web 运行时新增 picker、picker-view、picker-view-column 与 slider 原生组件适配，补齐选择器受控值、表单值、滚动选择、滑块样式及微信形状交互事件，并新增同源选择组件视觉与行为门禁。** [#745](https://github.com/weapp-vite/weapp-vite/pull/745) by @sonofmagic

- ✨ **新增 icon、progress 与 rich-text 的 Web 运行时适配，支持内建图标、按进度每增长 1% 计时的动画与 activeend 事件，并将 HTML 字符串和节点数组统一转换为经过危险内容过滤的安全富文本 DOM。** [#754](https://github.com/weapp-vite/weapp-vite/pull/754) by @sonofmagic

- ✨ **补齐 form、label、textarea、checkbox、radio 与 switch 的 Web 运行时语义，支持表单值收集、提交、重置、控件关联及微信形状的交互事件。** [#741](https://github.com/weapp-vite/weapp-vite/pull/741) by @sonofmagic

- ✨ **新增常用小程序组件的语义化 Web 适配、结构化 WXSS 选择器转换和默认设备视口，使页面、导航栏、固定元素与 rpx 在浏览器中按小程序容器一致布局。** [#738](https://github.com/weapp-vite/weapp-vite/pull/738) by @sonofmagic

- ✨ **为 Web Runtime 增加可注入的宿主能力边界，网络、存储、剪贴板、对话框和打开链接可以由测试容器或业务宿主接管，并在未注入时保留浏览器回退行为。** [#750](https://github.com/weapp-vite/weapp-vite/pull/750) by @sonofmagic

- ✨ **对齐 Web 运行时页面栈与小程序生命周期：页面返回时保留并恢复原实例、数据和滚动位置，补全路由回调与卸载语义。** [#744](https://github.com/weapp-vite/weapp-vite/pull/744) by @sonofmagic

- ✨ **为 Web Runtime 增加可配置的浏览器路由模式，支持 history/hash 深链接、地址栏同步及前进后退恢复页面栈，默认继续使用 memory 模式保持现有预览行为。** [#751](https://github.com/weapp-vite/weapp-vite/pull/751) by @sonofmagic

- ✨ **为 Web 运行时新增 navigator、swiper 与 swiper-item 的原生组件适配，补齐声明式页面栈跳转、轮播受控状态、触摸与自动播放事件，并扩展同源页面的微信 DevTools 视觉基线。** [#743](https://github.com/weapp-vite/weapp-vite/pull/743) by @sonofmagic

- ✨ **扩展 Web runtime 对原生小程序与 wevu Vue SFC 项目的自动扫描、编译和宿主初始化能力，为全部内置模板提供统一的 Web 开发与构建命令，并通过工作区生产构建及 Playwright 矩阵持续验证浏览器运行链路。** [#756](https://github.com/weapp-vite/weapp-vite/pull/756) by @sonofmagic

- ✨ **为 Web Runtime 补齐应用前后台生命周期与页面滚动所有权：首次页面挂载前触发 App 启动回调，浏览器可见性切换驱动 onHide/onShow，并让用户滚动、pageScrollTo 与浏览器历史恢复统一归属于当前页面栈项。** [#753](https://github.com/weapp-vite/weapp-vite/pull/753) by @sonofmagic

- ✨ **新增基于 `app.json.tabBar` 的 Web App Shell，补齐 tab 页面缓存与 `switchTab` 页面栈语义，并让 tabBar 显隐、样式、条目、角标和红点 API 真实更新设备视口内的布局。** [#746](https://github.com/weapp-vite/weapp-vite/pull/746) by @sonofmagic

- ✨ **为 Web Runtime 增加页面 Head 与首屏资源提示能力：路由切换会同步小程序页面标题、description 和 canonical，并支持去重注入浏览器 Resource Hints。** [#752](https://github.com/weapp-vite/weapp-vite/pull/752) by @sonofmagic

- ✨ **新增实验性的 uni-app Vue SFC 组件库兼容层与 `WotUiResolver()`，支持显式白名单依赖的条件编译、外部组件图、样式资源和双端注册，并补齐 Wot UI 2.2.0 全部 99 个公开组件在微信小程序、Web 与 headless 运行时所需的编译和运行时语义。外部组件产物使用微信允许的稳定目录名，避免组件文件因命中双下划线保留目录规则而被开发者工具忽略。** [#757](https://github.com/weapp-vite/weapp-vite/pull/757) by @sonofmagic

### Patch Changes

- 🐛 **新增 uview-plus 3.8.86 全组件解析器与三端兼容示例，并完善 uni-app SFC 的条件编译、sidecar、Web 子组件解析、样式预处理和 headless 宿主 API 兼容。** [#758](https://github.com/weapp-vite/weapp-vite/pull/758) by @sonofmagic

- 🐛 **修复 Web 运行时原生页面调用 `setPageLayout()` 时缺少当前页面实例的问题，并补齐 Web 页面布局扫描、动态布局切换与布局组件渲染。** [`fe71afa`](https://github.com/weapp-vite/weapp-vite/commit/fe71afa9a67d74c3a1e0581d9d36038681e3037c) by @sonofmagic

- 🐛 **修复 Web 运行时页面跳转未同步 history 路由，以及页面栈旧页面仍可见的问题。** [`57a60b0`](https://github.com/weapp-vite/weapp-vite/commit/57a60b09c62cda3810061705a15faef65a1bf652) by @sonofmagic
- 📦 **Dependencies** [`878073f`](https://github.com/weapp-vite/weapp-vite/commit/878073f8819a21f7e6baa96d13cf3f7e552d2158)
  → `@weapp-core/constants@0.1.15`, `wevu@6.19.0`, `@weapp-core/shared@3.1.0`

## 1.3.37

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b) by @sonofmagic
  - 默认 catalog 变更键：@vue/language-core, oxc-parser, postcss, rolldown, sass, stylelint, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
  - 同时适配 Monaco Editor 0.56 的 worker 公开入口，恢复 Dashboard 构建。

- 🐛 **引入声明式 runtime provider 契约，让原生小程序、wevu Vue SFC 与 Web 构建通过稳定虚拟入口选择各自运行时，并在入口缺失或契约版本不匹配时给出明确诊断。** [#736](https://github.com/weapp-vite/weapp-vite/pull/736) by @sonofmagic
- 📦 **Dependencies** [`39b6b97`](https://github.com/weapp-vite/weapp-vite/commit/39b6b97d03cdfcd3a492608479bc269d97164cd2)
  → `rolldown-require@2.0.22`, `@weapp-core/constants@0.1.14`, `@weapp-core/shared@3.0.6`

## 1.3.36

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2) by @sonofmagic
  - 默认 catalog 变更键：@vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, autoprefixer, oxc-parser, rolldown, vite, vue, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
- 📦 **Dependencies** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2)
  → `rolldown-require@2.0.21`

## 1.3.35

### Patch Changes

- 📦 **Dependencies** [`511dd9f`](https://github.com/weapp-vite/weapp-vite/commit/511dd9f9eae061d68342c21175d792b9cc44c0b5)
  → `@weapp-core/constants@0.1.13`

## 1.3.34

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`da04b13`](https://github.com/weapp-vite/weapp-vite/commit/da04b1334bd47f5b7182f61b17e66908aad9ca3f) by @sonofmagic
  - 默认 catalog 变更键：@babel/parser, @babel/traverse, @babel/types, @icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, @vue/language-core, lru-cache, oxc-parser, rolldown, tdesign-miniprogram, vite, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)；weapp-tailwindcss-fixed(weapp-tailwindcss)。
- 📦 **Dependencies** [`da04b13`](https://github.com/weapp-vite/weapp-vite/commit/da04b1334bd47f5b7182f61b17e66908aad9ca3f)
  → `rolldown-require@2.0.20`

## 1.3.33

### Patch Changes

- 📦 **Dependencies** [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  → `@weapp-core/shared@3.0.5`

## 1.3.32

### Patch Changes

- 🐛 **修复升级 rolldown 后因全局覆盖 Vite 内部 rolldown 版本导致的构建失败；现在保留 Vite 声明的内部 rolldown 版本，同时继续校验工作区直接使用的 rolldown 版本保持一致。** [`ba39ecc`](https://github.com/weapp-vite/weapp-vite/commit/ba39ecc7ca44117428bf8fba9a19c4684d0623dc) by @sonofmagic

## 1.3.31

### Patch Changes

- 🐛 **升级 workspace catalog 中的 rolldown、Vue、esbuild、sass 与 weapp-tailwindcss 版本，并同步 create-weapp-vite 模板 catalog。安装阶段现在会禁用 pnpm 11 的 optimistic repeat install 早退，确保重新执行 `pnpm i` 时仍会刷新受管 catalog 与 package.json 引用。** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d) by @sonofmagic
- 📦 **Dependencies** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d)
  → `rolldown-require@2.0.19`

## 1.3.30

### Patch Changes

- 🐛 **补齐 Web runtime 对 `rolldown` 的直接依赖声明，确保消费 `rolldown-require` 时在严格依赖解析和 CI 测试环境中可以稳定加载其 peer 依赖。** [`8f7b0e5`](https://github.com/weapp-vite/weapp-vite/commit/8f7b0e58e4105d23df2c67e75eef771ec2f48907) by @sonofmagic

## 1.3.29

### Patch Changes

- 🐛 **优化 wevu 组件首屏挂载时的初始 `setData` 同步：运行时会把小程序原生实例已有的初始 `data` 与内部 owner id 作为首轮快照基线，并在注册组件时把可安全同步求值的 computed 初值合并进原生初始数据，避免已经进入原生首屏渲染的数据再次重复下发；依赖 props 的 computed 会延后到 props 初始化完成后再首轮同步，减少首屏错误值与重复 payload。** [#634](https://github.com/weapp-vite/weapp-vite/pull/634) by @sonofmagic
- 📦 **Dependencies** [`6e5604f`](https://github.com/weapp-vite/weapp-vite/commit/6e5604fd86e11a6921b5eca4722d145dab1c8a1d)
  → `@weapp-core/constants@0.1.12`

## 1.3.28

### Patch Changes

- 📦 **Dependencies** [`578fed1`](https://github.com/weapp-vite/weapp-vite/commit/578fed1b2a1f140eaf6bda433405a97cce49c20d)
  → `@weapp-core/constants@0.1.11`

## 1.3.27

### Patch Changes

- 📦 **Dependencies** [`3a15fb1`](https://github.com/weapp-vite/weapp-vite/commit/3a15fb1fc0263577e01594f4886ca943c77428b0)
  → `rolldown-require@2.0.18`

## 1.3.26

### Patch Changes

- 📦 **Dependencies** [`492e5ee`](https://github.com/weapp-vite/weapp-vite/commit/492e5ee9465456992d6ff248077436f8a4dba710)
  → `@weapp-core/constants@0.1.10`

## 1.3.25

### Patch Changes

- 📦 **Dependencies** [`52fc0f7`](https://github.com/weapp-vite/weapp-vite/commit/52fc0f7ea021ac89ea43e58f939d99e9683e39e3)
  → `@weapp-core/constants@0.1.9`

## 1.3.24

### Patch Changes

- 📦 **Dependencies** [`7ad96ca`](https://github.com/weapp-vite/weapp-vite/commit/7ad96ca963731768a386571865053649c67faf69)
  → `rolldown-require@2.0.17`

## 1.3.23

### Patch Changes

- 🐛 **统一公开包的 workspace 内部依赖发布策略，改为发布时写入精确版本，并补充仓库守卫防止内部依赖再次回退到宽松 range。** [`56da329`](https://github.com/weapp-vite/weapp-vite/commit/56da329a2d6eb582323b7146b480f153f2183d2e) by @sonofmagic

## 1.3.22

### Patch Changes

- 🐛 **补发共享常量包，并同步提升所有公开依赖包版本，确保新增的 wevu 函数 props 运行时常量会随用户更新一起解析到 npm 最新产物。** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2) by @sonofmagic
- 📦 **Dependencies** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2)
  → `@weapp-core/constants@0.1.8`

## 1.3.21

### Patch Changes

- 📦 **Dependencies** [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f)
  → `rolldown-require@2.0.16`

## 1.3.20

### Patch Changes

- 🐛 **将会进入小程序运行时、编译链路和回归示例的 `Object.hasOwn()` 调用改为兼容的 `Object.prototype.hasOwnProperty.call(...)` 封装，并补充 ESLint 限制，避免 Rolldown 无法降级的运行时内建 API 进入小程序产物。** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b) by @sonofmagic

## 1.3.19

### Patch Changes

- 📦 **Dependencies** [`2a9ea57`](https://github.com/weapp-vite/weapp-vite/commit/2a9ea57748425265c35533646bdc0c3fa70c440f)
  → `rolldown-require@2.0.15`, `@weapp-core/constants@0.1.2`

## 1.3.18

### Patch Changes

- 📦 **Dependencies** [`624f9ee`](https://github.com/weapp-vite/weapp-vite/commit/624f9ee0bf09d9cf5a5d0815cbff1aa094cdd702)
  → `rolldown-require@2.0.14`

## 1.3.17

### Patch Changes

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。
- 📦 **Dependencies** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  → `@weapp-core/shared@3.0.4`

## 1.3.16

### Patch Changes

- 🐛 **修复 `@weapp-vite/web` 在迁移到 `tsdown` 后发布产物调试体验退化的问题。默认构建现已显式关闭压缩、开启 sourcemap、关闭 hash 文件名并启用 unbundle 输出，避免入口文件退化为短别名转发到 hash chunk，提升运行时排障与源码追踪可读性。同时补充构建产物回归测试，锁定入口可读性与 sourcemap 产出。** [#463](https://github.com/weapp-vite/weapp-vite/pull/463) by @sonofmagic

## 1.3.15

### Patch Changes

- 🐛 **修复 `weapp-vite` 等公开包对 `@weapp-core/constants` 发布依赖被锁定为精确版本的问题，并补充 constants 包变更必须带 changeset 的发布校验，避免共享常量新增导出后用户安装到旧版 constants 产物时出现运行时报错。** [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446) by @sonofmagic
- 📦 **Dependencies** [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446)
  → `@weapp-core/constants@0.1.1`

## 1.3.14

### Patch Changes

- 📦 **Dependencies** [`db65791`](https://github.com/weapp-vite/weapp-vite/commit/db65791b4d042b3090d3f4eecae30d2cc6ca7da5)
  → `@weapp-core/constants@0.1.0`

## 1.3.13

### Patch Changes

- 📦 **Dependencies** [`0cc4a6e`](https://github.com/weapp-vite/weapp-vite/commit/0cc4a6e8a604f160a14ce1a7868b079cad166522)
  → `rolldown-require@2.0.13`

## 1.3.12

### Patch Changes

- 🐛 **修复多个发布包在严格 TypeScript 校验下的类型问题，补齐 `tsd` 类型回归测试，并同步收敛 `wevu`、`@weapp-vite/mcp`、`@wevu/web-apis` 与 `create-weapp-vite` 的类型契约，减少后续重构时的类型回退风险。** [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75) by @sonofmagic

## 1.3.11

### Patch Changes

- 🐛 **将多个源码包中直接使用的 `fs-extra` 调用统一迁移到 `@weapp-core/shared` 提供的原生 `node:fs` / `node:fs/promises` 兼容层，减少重复文件系统封装，并清理相关直接依赖与测试 mock。** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97) by @sonofmagic
- 📦 **Dependencies** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97)
  → `@weapp-core/shared@3.0.3`

## 1.3.10

### Patch Changes

- 📦 **Dependencies** [`2acd828`](https://github.com/weapp-vite/weapp-vite/commit/2acd828b54fc6d5218cfdce38153691adce46522)
  → `rolldown-require@2.0.12`

## 1.3.9

### Patch Changes

- 📦 **Dependencies** [`0066308`](https://github.com/weapp-vite/weapp-vite/commit/0066308e1af282e9bc204143e685c54edd490f41)
  → `rolldown-require@2.0.11`

## 1.3.8

### Patch Changes

- 📦 **Dependencies** [`3094be8`](https://github.com/weapp-vite/weapp-vite/commit/3094be81a5c569237425602388b7a7a579cdbce0)
  → `rolldown-require@2.0.10`

## 1.3.7

### Patch Changes

- 📦 **Dependencies** [`aae675c`](https://github.com/weapp-vite/weapp-vite/commit/aae675c4084864f16d74cce1d0f19592d6abf0c6)
  → `rolldown-require@2.0.9`

## 1.3.6

### Patch Changes

- 🐛 **升级 `htmlparser2` 到 `^11.0.0`，同步刷新工作区锁文件与相关包的依赖解析结果，确保 `weapp-vite` 与 `@weapp-vite/web` 在后续发布时携带一致的解析器版本。由于本次发布包含 `weapp-vite`，按仓库发布约定同时补充 `create-weapp-vite` 的版本变更。** [`526c0db`](https://github.com/weapp-vite/weapp-vite/commit/526c0dbc3e415095a87b661fb26d9624ef6b4b5d) by @sonofmagic

- 🐛 **升级 `htmlparser2` 到 `^12.0.0`，同步刷新 workspace catalog、脚手架生成 catalog 与锁文件，确保 `weapp-vite` 和 `@weapp-vite/web` 后续发布时解析器版本保持一致。考虑到 `create-weapp-vite` 会下发同一份 catalog 版本，本次也一并补充脚手架包的补丁版本变更。** [`84c227a`](https://github.com/weapp-vite/weapp-vite/commit/84c227a0b537a2f12bc512686970a0f63916366a) by @sonofmagic

- 🐛 **同步升级 workspace catalog 中的 `tdesign-miniprogram` 到 `1.13.0`，并刷新 `create-weapp-vite` 生成 catalog 产物，使脚手架模板解析 `catalog:` 与命名 catalog 时能拿到当前仓库内的一致版本。对应的 `createProject` 单测也改为基于生成 catalog 做断言，避免后续 catalog 升级时因为硬编码版本号而重复误报失败。** [`ff929d6`](https://github.com/weapp-vite/weapp-vite/commit/ff929d605b5cd9fd9d09eb4283a4af1cefa7cfcc) by @sonofmagic
  - 同时将 `@weapp-vite/web` 中的 `domhandler` 依赖提升到 `^6.0.1`，与当前相关解析栈版本保持一致。

## 1.3.5

### Patch Changes

- 🐛 **修复 `packages-runtime/web` 与仓库级构建中的声明打包 warning，减少 `pnpm build` 时的噪音日志，并为包含 Vue SFC 的 e2e 工程补齐 `wevu` 依赖声明，避免构建阶段出现误报警告。** [`2a6d379`](https://github.com/weapp-vite/weapp-vite/commit/2a6d3790d88224f17a26bfe1e0bc28532d0c6380) by @sonofmagic

- 🐛 **优化 `weapp-vite`、`@weapp-vite/mcp`、`@weapp-vite/web`、`@wevu/api` 与 `@weapp-core/schematics` 的构建产物体积与依赖边界：将可复用的 Node 侧运行时依赖改为走 `dependencies`，把 MCP SDK 相关实现和 transport 启动逻辑集中收敛到 `@weapp-vite/mcp`，让 `weapp-vite` 通过包内桥接复用 MCP 能力，同时继续抽取共享 chunk、移除重复声明产物，减少发布包中不必要的内联与重复代码。** [`43a68e2`](https://github.com/weapp-vite/weapp-vite/commit/43a68e28e7ffcc9c6e40fa033d2f346452157140) by @sonofmagic

## 1.3.4

### Patch Changes

- 🐛 **将仓库内原先使用 `tsup` 的发布包统一迁移到 `tsdown` 构建链路，并按现有产物约定保留对应的 ESM/CJS 输出后缀、声明文件生成与多入口导出结构。其中 `@weapp-vite/web` 额外改为由 `tsdown` 负责 JavaScript 产物、`tsc --emitDeclarationOnly` 负责类型声明，以规避当前 `rolldown-plugin-dts` 在该包上的类型生成异常，确保迁移后各包的发布结果与现有消费方式保持兼容。** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8) by @sonofmagic
- 📦 **Dependencies** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8)
  → `rolldown-require@2.0.8`

## 1.3.3

### Patch Changes

- 🐛 **修复 `weapp-vite` 在生成 DTS 时对 `@weapp-vite/web` 类型导出的解析问题：为 `@weapp-vite/web` 增加稳定的 `./plugin` 子路径导出，并让配置类型改为从该子路径引用 `WeappWebPluginOptions`，避免构建类型声明时出现缺失导出报错。** [`4b17371`](https://github.com/weapp-vite/weapp-vite/commit/4b17371069a13272d0e227c682a7d6cabaca9627) by @sonofmagic

## 1.3.2

### Patch Changes

- 📦 **Dependencies** [`88b2d31`](https://github.com/weapp-vite/weapp-vite/commit/88b2d316fe1238ea928abf7d63d0cb63ae29e1e8)
  → `rolldown-require@2.0.7`

## 1.3.1

### Patch Changes

- 🐛 **汇总 `c8f491b328e2151eb8b8d284a1fac0974de09476` 与 `4ba41941f18028bedbb4b8d75426780b442d95c6` 两个重构提交。** [`590893f`](https://github.com/weapp-vite/weapp-vite/commit/590893f02d3bac84a4b3566326cbe5498880edf9) by @sonofmagic
  ## 变更摘要
  1. `c8f491b328e2151eb8b8d284a1fac0974de09476`：重构 `@wevu/compiler`，将过长源码拆分为职责更聚焦的模块（覆盖 JSX 编译流程、`vueSfc` block src 解析、template 元素辅助逻辑、class/style computed 构建、`defineOptions` 序列化等），降低单文件复杂度并提升维护性。该提交以代码组织优化为主，不改变既有编译语义。
  2. `4ba41941f18028bedbb4b8d75426780b442d95c6`：重构 `@weapp-vite/web` 运行时，拆分 `element`、`mediaApi`、`network`、`selectorQuery` 等超长模块为独立子模块（如 `mediaApi/*`、`network/*`），并抽离配套类型定义，增强边界清晰度与后续可扩展性。该提交同样以结构重排为主，不引入对外行为变更。

## 1.3.0

### Minor Changes

- ✨ **继续补齐 Web runtime 的高频兼容桥接能力：** [`67d333e`](https://github.com/weapp-vite/weapp-vite/commit/67d333e05fa999e9bc15595b30987859c4f10621) by @sonofmagic
  - 新增 `wx.hideKeyboard`，通过 `blur` 当前聚焦输入元素近似桥接收起键盘流程。
  - 新增 `wx.loadSubPackage` / `wx.preloadSubpackage`，提供 no-op 成功桥接以兼容分包加载调用链。
  - 新增 `wx.getUpdateManager` / `wx.getLogManager`，提供更新流程与日志能力的 Web 占位桥接。

  同时补齐 `canIUse`、单元测试与 Web 兼容矩阵文档，明确这些能力当前均为 `partial` 实现。

- ✨ **为 Web runtime 补充一批高频兼容桥接能力：** [`297b211`](https://github.com/weapp-vite/weapp-vite/commit/297b211bfe2b2cea0f629f029e5f022e4d92af91) by @sonofmagic
  - 新增 `wx.chooseLocation`，支持通过预设结果或 `prompt` 输入经纬度完成基础选点流程调试。
  - 新增 `wx.getImageInfo`，基于浏览器 `Image` 对象提供图片宽高与类型读取。
  - 新增 `wx.showTabBar` / `wx.hideTabBar` no-op 成功桥接，用于兼容调用链。

  同时补齐对应单测与 Web 兼容矩阵文档说明，明确上述能力当前均为 `partial` 实现。

- ✨ **继续补充 Web runtime 的媒体与刷新兼容桥接：** [`90dfafe`](https://github.com/weapp-vite/weapp-vite/commit/90dfafe1b63f44363d021f5ede5cc72fd3f9b116) by @sonofmagic
  - 新增 `wx.getVideoInfo`，优先读取运行时预设并降级到浏览器 video 元信息读取。
  - 新增 `wx.compressVideo`，提供 no-op 兼容桥接（默认返回原路径），并支持注入预设压缩结果用于调试。
  - 新增 `wx.startPullDownRefresh` no-op 成功桥接，与既有 `wx.stopPullDownRefresh` 形成完整调用链兼容。

  同时补齐对应 `canIUse`、单测和 Web 兼容矩阵文档，明确以上能力当前均为 `partial` 实现。

- ✨ **继续补充 Web runtime 的地址与授权高频桥接能力：** [`7436e05`](https://github.com/weapp-vite/weapp-vite/commit/7436e0536c8222505385b650f84338e29d8f7ff3) by @sonofmagic
  - 新增 `wx.chooseAddress`，支持通过运行时预设或 `prompt` 输入完成地址选择流程调试。
  - 新增 `wx.openAppAuthorizeSetting`，提供应用级授权状态桥接并支持预设状态注入。
  - 新增 `wx.getFuzzyLocation`，优先读取运行时预设并降级到定位结果模糊化（经纬度保留两位小数）桥接。

  同时补齐 `canIUse`、单测与 Web 兼容矩阵文档，明确以上能力当前均为 `partial` 实现。

- ✨ **补充 Web runtime 下一批高频桥接 API：** [`3777574`](https://github.com/weapp-vite/weapp-vite/commit/3777574bbdc425fcb92942631b9d577a16c06bd1) by @sonofmagic
  - 权限相关：新增 `wx.getSetting`、`wx.authorize`、`wx.openSetting`，基于运行时内存态维护常见 scope 的授权结果，便于流程调试。
  - 媒体相关：新增 `wx.chooseMedia`，通过文件选择器桥接图片/视频选择；新增 `wx.compressImage`，优先使用 Canvas 执行近似压缩并在能力缺失时降级。

  同时补齐对应单测与 Web 兼容矩阵文档，明确以上能力当前均为 `partial`。

- ✨ **继续补充 Web runtime 的登录与用户信息高频桥接能力：** [`eb6dbe7`](https://github.com/weapp-vite/weapp-vite/commit/eb6dbe7886610fcd33ba5226d0950e902bae03fe) by @sonofmagic
  - 新增 `wx.checkSession`，提供会话有效性占位校验并支持预设会话状态注入。
  - 新增 `wx.getUserInfo` / `wx.getUserProfile`，提供用户信息读取与授权确认流程桥接，可通过预设结果注入用户资料。

  同时补齐 `canIUse`、单测与 Web 兼容矩阵文档，明确以上能力当前均为 `partial` 实现。

- ✨ **继续补充 Web runtime 的媒体高频桥接能力：** [`7fdef4e`](https://github.com/weapp-vite/weapp-vite/commit/7fdef4e59cabd82885f3d2814adeacf3c7770455) by @sonofmagic
  - 新增 `wx.chooseVideo`，基于浏览器文件选择能力完成视频选择并返回临时路径信息。
  - 新增 `wx.previewMedia`，支持以浏览器新窗口方式预览媒体 URL，用于调试媒体预览调用链。
  - 新增 `wx.saveVideoToPhotosAlbum`，通过浏览器下载行为近似桥接保存流程。

  同时补齐 `canIUse`、单测与 Web 兼容矩阵文档，明确以上能力目前均为 `partial` 实现。

- ✨ **继续补齐 Web runtime 的高频 API 兼容桥：** [`2b648fa`](https://github.com/weapp-vite/weapp-vite/commit/2b648fa4ec6d27d1b0c245a1ebd14b6afa09e41f) by @sonofmagic
  - 新增 `wx.saveFile`，支持将临时文件路径近似持久化到 Web 内存文件系统并返回 `savedFilePath`。
  - 新增 `wx.createVideoContext`，支持 `play/pause/stop/seek/playbackRate/requestFullScreen/exitFullScreen` 基础控制桥接。
  - 新增 `wx.requestSubscribeMessage`，支持模板消息授权结果桥接，并可通过运行时预设注入每个模板的决策结果。

  同时补齐 `canIUse`、单元测试与 Web 兼容矩阵文档，明确以上能力当前为 `partial` 实现。

- ✨ **继续补齐 Web runtime 的页面背景能力桥接：** [`94bdd19`](https://github.com/weapp-vite/weapp-vite/commit/94bdd19112e9f70e1f2275a61d137ac7c4d1475f) by @sonofmagic
  - 新增 `wx.setBackgroundColor`，支持将背景色设置近似映射到 Web 页面样式。
  - 新增 `wx.setBackgroundTextStyle`，支持 `light/dark` 文本样式设置并提供非法参数校验。

  同时补齐 `canIUse`、单元测试与 Web 兼容矩阵文档，明确上述能力均为 `partial` 实现。

- ✨ **继续补充 Web runtime 的文件与视频编辑兼容桥接能力：** [`e091f0a`](https://github.com/weapp-vite/weapp-vite/commit/e091f0a4d58aaa74fb906db164bb3da3dc5d76fa) by @sonofmagic
  - 新增 `wx.chooseFile`，基于文件选择器桥接通用文件选择，支持 `extension` 过滤并返回临时文件信息。
  - 新增 `wx.openVideoEditor`，提供 API 级兼容桥接（默认返回原视频路径），并支持注入预设编辑结果用于流程调试。
  - 新增 `wx.saveFileToDisk`，通过浏览器下载行为近似桥接文件保存流程。

  同时补齐 `canIUse`、单测与 Web 兼容矩阵文档，明确以上能力当前均为 `partial` 实现。

## 1.2.4

### Patch Changes

- 📦 **Dependencies** [`7f1a2b5`](https://github.com/weapp-vite/weapp-vite/commit/7f1a2b5de1f22d5340affc57444f7f01289fa7b4)
  → `rolldown-require@2.0.6`

## 1.2.3

### Patch Changes

- 📦 **Dependencies** [`b15f16f`](https://github.com/weapp-vite/weapp-vite/commit/b15f16f9cc1c3f68b8ec85f54dcd00ccfe389603)
  → `rolldown-require@2.0.5`

## 1.2.2

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic
- 📦 **Dependencies** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f)
  → `rolldown-require@2.0.4`

## 1.2.1

### Patch Changes

- 🐛 **升级多处依赖版本（Babel 7.29、oxc-parser 0.112、@vitejs/plugin-vue 6.0.4 等）。** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628) by @sonofmagic
  - 同步模板与示例的 tdesign-miniprogram、weapp-tailwindcss、autoprefixer 等版本，确保脚手架默认依赖一致。

- 🐛 **Miscellaneous improvements** [`c4d3abb`](https://github.com/weapp-vite/weapp-vite/commit/c4d3abb8e4642dc38fa9a47efc7ac26b41703db1) by @sonofmagic
  - 新增共享 chunk 的配置能力，并在构建阶段仅使用 rolldown（忽略 rollupOptions）。
  - web 插件在未扫描模板列表时也可直接转换 wxml。
- 📦 **Dependencies** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628)
  → `rolldown-require@2.0.3`

## 1.2.0

### Minor Changes

- ✨ **Miscellaneous improvements** [`9632f14`](https://github.com/weapp-vite/weapp-vite/commit/9632f14e874d38b271b77d5ac978569e794c44b5) by @sonofmagic
  - WXML 支持 `slot` 原生标签，并为 `wx-import` / `wx-include` 提供别名处理。
  - `<template is>` 支持 `data` 简写对象语法，自动补齐为对象字面量。
  - WXML 编译递归收集 `import` / `include` 依赖，缺失或循环时给出警告。
  - 缺失模板时给出告警并安全返回空输出，避免运行时报错。
  - WXS 增强：解析扩展名顺序、`?wxs` 标记、`require` 规则与缺失模块告警。
  - `defineComponent` 支持 `observerInit`，初始化阶段只触发一次 observer。
  - Component behaviors 支持递归合并 data / properties / methods / lifetimes，并保持顺序。

## 1.1.0

### Minor Changes

- ✨ **Web 运行时 weapp-button 样式对齐小程序默认按钮，并支持通过 adoptedStyleSheets 复用样式，降低 ShadowRoot 注入成本。** [`f7810a7`](https://github.com/weapp-vite/weapp-vite/commit/f7810a7ff4647307824bd8f4fd8a2fab0c7fa716) by @sonofmagic

- ✨ **新增 Web 模式的 --host CLI 参数，并增强 Web 编译期组件标签映射与属性绑定，提升 H5 运行时的交互兼容性。** [`f38965c`](https://github.com/weapp-vite/weapp-vite/commit/f38965c654802dfb5a415d7f85e88c079bdb85b9) by @sonofmagic

## 1.0.1

### Patch Changes

- 🐛 **Web 端 HMR 支持保留页面状态，模板/样式/逻辑更新不触发全量刷新。** [`dd2b69d`](https://github.com/weapp-vite/weapp-vite/commit/dd2b69d81b8b0aa530654b349be304c6081b8500) by @sonofmagic

- 🐛 **Web 端新增导航栏对齐能力：构建期注入 `weapp-navigation-bar`，并补齐 `wx.setNavigationBarTitle/setNavigationBarColor/showNavigationBarLoading/hideNavigationBarLoading` 等 API 以支持安全区与样式更新。** [`6e1c9c7`](https://github.com/weapp-vite/weapp-vite/commit/6e1c9c71ce0c861ec35be4028b78992b8769c059) by @sonofmagic

## 1.0.0

### Major Changes

- 🚀 **改为纯 ESM 产物，移除 CJS 导出，并将 Node 引擎版本提升至 ^20.19.0 || >=22.12.0。** [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda) by @sonofmagic
  - `vite.config.ts` 等配置请统一使用 ESM 写法，避免 `__dirname`/`require` 这类 CJS 语法。
  - `loadConfigFromFile` 在遇到 CJS 写法导致加载失败时，应提示：`XXX` 为 CJS 格式，需要改为 ESM 写法（可参考 `import.meta.dirname` 等用法）。

## 0.0.3

### Patch Changes

- [`a876ddb`](https://github.com/weapp-vite/weapp-vite/commit/a876ddb9f35757093f2d349c2a9c70648c278c44) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 0.0.2

### Patch Changes

- [`252b807`](https://github.com/weapp-vite/weapp-vite/commit/252b80772508ef57a0dc533febddc1a1e69aa4c2) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增 autoImportComponents.htmlCustomData 选项，支持在 VS Code 等编辑器中生成小程序组件的 HTML Custom Data；同时扩展 H5 运行时对多种模板后缀的识别能力，使 `.html` 等模板与小程序组件共用自动导入机制。
