# @weapp-vite/ast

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

- perf(ast): 修复 Oxc 对带类型和 JSX 页面钩子、转导出及组件属性的识别，按需加载 Babel，并保留复杂脚本的兼容回退

- Updated dependencies:
  - @weapp-core/shared@3.6.5

## 7.16.2

## 7.16.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- Updated dependencies:
  - @weapp-core/shared@3.6.4

## 7.16.0

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

- fix(weapp-vite): 修复分包异步分析边界、复制共享块路径重写与 componentPlaceholder 校验

  - `@weapp-vite/ast`：`getRequireAsyncLiteralToken` 忽略计算属性 `require[async]`，避免将其误改写为内部异步目标标记。
  - `@wevu/compiler`：编译 Vue SFC 配置时同步将 `componentPlaceholder` 键名及已声明自定义占位组件名对齐为 kebab-case，与规范化后的 `usingComponents` 保持一致。
  - `weapp-vite`：
    - 扩展 `requireAnalysis` 模块过滤至 `.vue` SFC 及 `.mts`/`.cts`/`.mjs`/`.cjs`/`.tsx`/`.jsx`（并跳过虚拟模块与非脚本子请求），防止跨分包异步代码在 `.vue`/`.mts` 中漏转或泄漏至主包；
    - 支持改写 `sharedStrategy: 'duplicate'` 复制/本地化生成的 `.js` `OutputAsset` 中的 `require.async` 目标标记并同步组合 `.map` 源码映射，同时让 classic HMR 局部发布保留此类异步目标依赖；
    - 在 `weapp` 平台输出最终 JSON 时新增非阻断 `componentPlaceholder` 静态校验警告，并收紧 `wv analyze` 的占位覆盖判定口径。

- Updated dependencies:
  - @weapp-core/shared@3.6.3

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

- Updated dependencies:
  - @weapp-core/shared@3.6.2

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

- Updated dependencies:
  - @weapp-core/shared@3.6.1

## 7.13.0

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：vite-plus, vitest。命名 catalog 变更键：tilde(vitest)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, rolldown, tailwind-variants, vite, vue-router。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/preset-env, @babel/traverse, @icebreakers/eslint-config, @icebreakers/stylelint-config, @wot-ui/ui, ai, autoprefixer, eslint, oxc-parser, sharp, vue-router。命名 catalog 变更键：无。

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

- Updated dependencies:
  - @weapp-core/shared@3.6.0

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
  - @weapp-core/shared@3.5.3

## 7.12.1

## 7.12.0

### Patch Changes

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

- Updated dependencies:
  - @weapp-core/shared@3.5.2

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

- Updated dependencies:
  - @weapp-core/shared@3.5.1

## 7.11.0

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- Updated dependencies:
  - @weapp-core/shared@3.5.0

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

- Updated dependencies:
  - @weapp-core/shared@3.4.3

## 7.9.0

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

- fix(compiler): 统一 uni-app 条件编译在普通转换、组件元数据和开发资产刷新的输入，按声明的块类型处理外部 SFC 模板、脚本和样式，避免被平台裁剪的组件残留引用导致发布产物缺件。补充 Vue 资产阶段和代码重写的 HMR 观察数据，复用会话内的纯内容分析，减少未变化组件的重复工作。

  区分组件导入分析的成功空结果与解析失败，并为 JSON 宏提供明确的静态分析标记；开发构建仅复用已证明静态的配置事实，动态配置继续逐轮求值。

  原生组件资产按当前逻辑入口图发布，避免普通脚本导入残留孤立模板和 JSON；组件路径映射与构建代次的入口发射分开管理，静态与动态入口共享本代去重账本，完整重扫后仍保留所需的共享组件产物。无脚本布局依据当前父入口、布局依赖和实际 JS 资产确认归属，保留模板、JSON 和样式的完整发布。

  完整入口扫描与局部扫描分别记录本代发射统计，避免异步新事件污染上一代的观察值。uni-app 的纯兼容转换结果使用会话内有界缓存，实际源码仍逐代读取；本地组件候选路径的存在性检查在单代合并，下一代、注册变化和失败继续重新观察，不跳过与内置标签同名的本地组件。

  普通脚本的归属检查与同步输入通知共享本次真实路径解析，发布阶段沿用通知捕获的输入身份，避免冻结输入因符号链接随后改指而错配。路径事实不跨操作或异步边界保留。

  外部组件的输出路径规划在同一同步作用域内复用成功的目标、父目录及配置根解析，保留缺失路径的重新探测、相对路径 override 和作用域结束后的符号链接、配置更新。

- Updated dependencies:
  - @weapp-core/shared@3.4.2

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

- fix(types): 随包安装公开声明所需的第三方类型，修复独立 TypeScript 消费者无法解析 convert-source-map、ws 和 set-value 声明的问题。

- Updated dependencies:
  - @weapp-core/shared@3.4.1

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

- Updated dependencies:
  - @weapp-core/shared@3.4.0

## 7.6.0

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

- fix(ast): 修复 Babel 8 后端按需导入与同步 AST 分析并发时的模块加载竞争，保持同步分析接口和未使用后端的按需加载行为。

- Updated dependencies:
  - @weapp-core/shared@3.3.0

## 7.5.0

### Minor Changes

- feat(engines)!: 将框架及编译依赖链的 Node.js 支持范围对齐为 `^22.18.0 || ^24.11.0 || >=26.0.0`，不再承诺 Node 20、23、25 或低于最低补丁版本的环境。CLI 在加载构建依赖前读取发布包声明并明确拒绝不支持的运行时；发布消费检查覆盖三系统最低版本和当前支持的 LTS 补丁版本。已有项目请先升级 Node.js；脚手架自身仍要求 Node 22.22.2、24.15.0 或 26 及以上版本，不降低其依赖所需版本。

### Patch Changes

- chore(deps): 合并本轮 catalog、生产依赖和构建工具链升级，联动所有受影响可发布包及脚手架，保持现有公开 peer 范围和各包声明的最低运行环境。

  - 同步 Vite、Rolldown、Babel、Oxc、Devframe、Sass、Tailwind 引擎、AI/MCP SDK、CLI 依赖及工作区锁文件；脚手架模板 catalog、React SWC 和生成 AI 指引随构建基线更新。
  - Rust Oxc/N-API 适配新版解析结果与箭头函数 AST，保留批量分析、嵌套函数边界及可选 native 回退。
  - 对齐 React 19.3 / reconciler 0.34 所需异步提交 hook，修复 `startTransition` 因缺失宿主方法而失败。
  - 适配新版 Vite 样式客户端，防止 DOM 客户端进入小程序 stateful HMR 产物；迁移 Vite/Rolldown 生命周期补丁并接入上游 macOS 原生 watch 修复，减少连续保存和拓扑更新丢失事件。
  - 适配上游 stateful ESM 图及内联 helper，在原生输出 hook 保留宿主 CommonJS 格式、sourcemap 和完整 runtime 契约。
  - 更新 uview-plus 与兼容矩阵，保留 `u-flex` / `up-flex` 自动导入、组件交互及 `u-video` 覆盖；条码 nextTick 补丁因上游已修复而移除。
  - 更新 repoctl 并移除上游已实现的发布补丁，保留 catalog 消费者、共享 constants 依赖和固定版本组的联动发布。

- Updated dependencies:
  - @weapp-core/shared@3.2.8

## 7.4.0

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
  - @weapp-core/shared@3.2.7

## 7.3.0

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- Updated dependencies:
  - @weapp-core/shared@3.2.6

## 7.2.1

## 7.2.0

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
  - @weapp-core/shared@3.2.5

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

- Updated dependencies:
  - @weapp-core/shared@3.2.4

## 7.1.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- Updated dependencies:
  - @weapp-core/shared@3.2.3

## 7.1.2

## 7.1.1

### Patch Changes

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- Updated dependencies:
  - @weapp-core/shared@3.2.2

## 7.1.0

## 7.0.4

## 7.0.3

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.1

## 7.0.2

## 7.0.1

## 7.0.0

## 6.25.1

## 6.25.0

### Minor Changes

- 将 SFC HMR 语义下沉到 `@wevu/compiler`，新增 script、template、style、config block 级签名与变更分类，并扩展可选 native 载荷保持同构回退。`weapp-vite` 仅保存编译器快照并继续通过 `ModuleGraphService` 传播失效；脚本文本候选分析统一由 `@weapp-vite/ast` 提供。

## 6.24.0

### Patch Changes

- 将包主页、随包文档、脚手架默认链接与小程序 JSON Schema 地址统一迁移到 `vite.weapp.dev`，确保新生成项目和公开元数据使用新的文档主域名。

## 6.23.0

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.0

## 6.22.0

## 6.21.0

## 6.20.5

### Patch Changes

- 升级工作区非 TypeScript 依赖并同步公共包的发布意图，覆盖 SWC、Vue tooling、Tailwind CSS、dayjs 等版本；同时兼容 SWC 1.16 函数体 AST 结构和 weapp-tailwindcss 5.3 的 Skyline 样式入口。

- 升级 Oxc 与 Vitest 依赖，并将脚手架模板使用的 weapp-tailwindcss 版本同步至 5.3.1，确保发布包和新建项目采用一致的依赖基线。

- 升级除 TypeScript 外的工作区依赖，同步 Oxc、Rolldown、SWC、Sass、weapp-tailwindcss 与脚手架模板依赖基线，并保持构建产物使用一致版本。

## 6.20.4

## 6.20.3

## 6.20.2

### Patch Changes

- 📦 **Dependencies** [`5fab295`](https://github.com/weapp-vite/weapp-vite/commit/5fab295bf59c714e39ebae7c617040c93692650b)
  → `@weapp-core/shared@3.1.1`

## 6.20.1

## 6.20.0

### Patch Changes

- 🐛 **自动补充依赖升级发布记录。** [`4197538`](https://github.com/weapp-vite/weapp-vite/commit/4197538abacf278136db75cdb1e84c4cfb88c5a8) by @sonofmagic
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

## 6.19.4

## 6.19.3

## 6.19.2

## 6.19.1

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

## 6.19.0

### Patch Changes

- 🐛 **修复跨分包 `require(path, callback, errorCallback)` 被当成同步 CommonJS 依赖并提升到主包的问题，统一通过 `require.async()` Promise 通道输出异步模块，同时补充 callback、Promise 与真实小程序运行时回归覆盖。** [#755](https://github.com/weapp-vite/weapp-vite/pull/755) by @sonofmagic

- 🐛 **新增微信普通分包原生动态导入模式，将符合条件的静态 `import()` 转换为 `require.async()`，同时修复异步 require 源码扩展名未改写的问题，并补齐模拟器兼容支持。** [#759](https://github.com/weapp-vite/weapp-vite/pull/759) by @sonofmagic
- 📦 **Dependencies** [`1b06f6e`](https://github.com/weapp-vite/weapp-vite/commit/1b06f6e47cf2e16904c319acf84ab383e8cd347b)
  → `@weapp-core/shared@3.1.0`

## 6.18.7

## 6.18.6

## 6.18.5

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b) by @sonofmagic
  - 默认 catalog 变更键：@vue/language-core, oxc-parser, postcss, rolldown, sass, stylelint, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
  - 同时适配 Monaco Editor 0.56 的 worker 公开入口，恢复 Dashboard 构建。
- 📦 **Dependencies** [`9097806`](https://github.com/weapp-vite/weapp-vite/commit/9097806cf6a88144ddb161532dd77bbf78a44ccb)
  → `@weapp-core/shared@3.0.6`

## 6.18.4

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2) by @sonofmagic
  - 默认 catalog 变更键：@vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, autoprefixer, oxc-parser, rolldown, vite, vue, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 6.18.3

## 6.18.2

## 6.18.1

## 6.18.0

### Minor Changes

- ✨ **新增可选的 native AST 批量分析与性能评估能力，将同一份脚本上的多项静态检查合并为一次 JS 与 Rust 通信和一次解析，并在 bundle rewrite 热路径复用分析缓存。native binding 未配置、加载失败或执行失败时继续回退 Babel、Oxc 与 Vue compiler 路径，保持现有构建兼容性。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

## 6.17.8

## 6.17.7

## 6.17.6

## 6.17.5

## 6.17.4

## 6.17.3

## 6.17.2

### Patch Changes

- 📦 **Dependencies** [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  → `@weapp-core/shared@3.0.5`

## 6.17.1

### Patch Changes

- 🐛 **修复升级 rolldown 后因全局覆盖 Vite 内部 rolldown 版本导致的构建失败；现在保留 Vite 声明的内部 rolldown 版本，同时继续校验工作区直接使用的 rolldown 版本保持一致。** [`ba39ecc`](https://github.com/weapp-vite/weapp-vite/commit/ba39ecc7ca44117428bf8fba9a19c4684d0623dc) by @sonofmagic

## 6.17.0

### Minor Changes

- ✨ **升级 Babel 相关依赖到 8.x，并同步适配 Babel 8 的 AST 与 ESM 导出变化。WXS 转换继续保持 CommonJS/ES5 输出，Vue SFC 编译和 VS Code 扩展中的动态 import、泛型剥离、可选链调用识别、组件宏元数据提取和脚手架依赖目录也同步兼容新的 Babel 行为。** [#690](https://github.com/weapp-vite/weapp-vite/pull/690) by @sonofmagic

## 6.16.47

### Patch Changes

- 🐛 **修正 Oxc 引擎下 `onPageScroll` 性能诊断的遍历边界，避免重复扫描已命中的回调体，并跳过嵌套函数声明中的调用，降低 HMR 热路径上的无效 AST 遍历。** [`dda8c7a`](https://github.com/weapp-vite/weapp-vite/commit/dda8c7a917017407e314839a9799b0faf13f5a8a) by @sonofmagic

- 🐛 **优化 HMR 热路径中的 AST 预检逻辑，减少组件属性和页面特性分析在无关源码上的 Babel/Oxc 解析开销，并为 HMR lab 增加 Babel/Oxc 引擎横向对比报告能力。** [`477ca39`](https://github.com/weapp-vite/weapp-vite/commit/477ca391b93313286412a62a468b854c4b3ccbf2) by @sonofmagic

## 6.16.46

## 6.16.45

## 6.16.44

## 6.16.43

## 6.16.42

## 6.16.41

## 6.16.40

## 6.16.39

## 6.16.38

## 6.16.37

## 6.16.36

## 6.16.35

## 6.16.34

## 6.16.33

## 6.16.32

## 6.16.31

## 6.16.30

## 6.16.29

## 6.16.28

## 6.16.27

## 6.16.26

## 6.16.25

## 6.16.24

## 6.16.23

## 6.16.22

## 6.16.21

### Patch Changes

- 🐛 **增强原生小程序渐进迁移到 weapp-vite 的项目 skill，补充工具链优先接入、原生页面与 Vue SFC 共存、分波次迁移、回滚边界和验证矩阵说明，方便既有小程序在不一次性重写的前提下逐步采用现代化工程链路。** [`f3868b2`](https://github.com/weapp-vite/weapp-vite/commit/f3868b23d1483ab7d9af14f78d11ac914a368f78) by @sonofmagic

## 6.16.20

## 6.16.19

## 6.16.18

## 6.16.17

### Patch Changes

- 🐛 **补发共享常量包，并同步提升所有公开依赖包版本，确保新增的 wevu 函数 props 运行时常量会随用户更新一起解析到 npm 最新产物。** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2) by @sonofmagic

## 6.16.16

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`3515293`](https://github.com/weapp-vite/weapp-vite/commit/3515293ede9d200c85ece4c1e6a874dcf7c1eabf) by @sonofmagic
  - 默认 catalog 变更键：@types/node, @vue/language-core, lru-cache, oxc-parser, vue-tsc。命名 catalog 变更键：无。

## 6.16.15

## 6.16.14

## 6.16.13

### Patch Changes

- 🐛 **修复 `@weapp-vite/ast` 的 Babel `generate` 包装函数类型边界，避免消费方在依赖树中同时存在 Babel 7 与 Babel 8 RC 类型时出现 AST 节点类型不兼容，恢复 `weapp-vite` 包级 typecheck。** [`36e8f68`](https://github.com/weapp-vite/weapp-vite/commit/36e8f687807f04e5a0fb64650477f1b5c72c6db2) by @sonofmagic

## 6.16.12

## 6.16.11

## 6.16.10

## 6.16.9

### Patch Changes

- 🐛 **将当前发布分支的运行时代码回滚到 6.16.7 稳定基线，仅保留 issue #553、#554、#555 与 #563 的修复，避免 6.16.8 中 scoped slot 运行时同步改动继续影响页面运行。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

## 6.16.8

## 6.16.7

## 6.16.6

### Patch Changes

- 🐛 **将会进入小程序运行时、编译链路和回归示例的 `Object.hasOwn()` 调用改为兼容的 `Object.prototype.hasOwnProperty.call(...)` 封装，并补充 ESLint 限制，避免 Rolldown 无法降级的运行时内建 API 进入小程序产物。** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b) by @sonofmagic

## 6.16.5

## 6.16.4

## 6.16.3

## 6.16.2

## 6.16.1

## 6.16.0

## 6.15.18

## 6.15.17

## 6.15.16

## 6.15.15

## 6.15.14

## 6.15.13

## 6.15.12

## 6.15.11

## 6.15.10

## 6.15.9

## 6.15.8

## 6.15.7

### Patch Changes

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。
- 📦 **Dependencies** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  → `@weapp-core/shared@3.0.4`

## 6.15.6

## 6.15.5

## 6.15.4

## 6.15.3

## 6.15.2

## 6.15.1

## 6.15.0

## 6.14.3

### Patch Changes

- 🐛 **修复多个发布包在严格 TypeScript 校验下的类型问题，补齐 `tsd` 类型回归测试，并同步收敛 `wevu`、`@weapp-vite/mcp`、`@wevu/web-apis` 与 `create-weapp-vite` 的类型契约，减少后续重构时的类型回退风险。** [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75) by @sonofmagic

## 6.14.2

## 6.14.1

### Patch Changes

- 🐛 **同步升级构建链路与模板目录中的部分依赖版本，包括 `rolldown`、`vite`、`rolldown-plugin-dts`、`@inquirer/prompts` 及相关 lint 配置，并更新 `create-weapp-vite` 内置模板 catalog 的对应版本映射。** [`8bb15f2`](https://github.com/weapp-vite/weapp-vite/commit/8bb15f2f5db775bb2cec4b1d90e6c6ac746e50aa) by @sonofmagic

## 6.14.0

## 6.13.4

## 6.13.3

## 6.13.2

## 6.13.1

## 6.13.0

## 6.12.4

## 6.12.3

## 6.12.2

## 6.12.1

## 6.12.0

### Minor Changes

- ✨ **增强 `@weapp-vite/ast` 面向多小程序平台分析场景的共享 helper 导出，补充 `platformApi`、`require`、`scriptSetupImports`、`featureFlags`、`jsxAutoComponents`、`onPageScroll`、`componentProps` 等操作中的可复用纯函数，并完善对应单元测试覆盖，便于跨 Babel/Oxc 引擎复用一致的分析能力。** [`c46de52`](https://github.com/weapp-vite/weapp-vite/commit/c46de52e65ed10146784ab583580600daa4320bf) by @sonofmagic

## 6.11.9

## 6.11.8

## 6.11.7

## 6.11.6

## 6.11.5

## 6.11.4

## 6.11.3

## 6.11.2

## 6.11.1

## 6.11.0

## 6.10.2

## 6.10.1

## 6.10.0

## 6.9.1

## 6.9.0

### Minor Changes

- ✨ **为 `@weapp-vite/ast` 新增 `collectJsxAutoComponentsFromCode` 共享分析能力，并让 `@wevu/compiler` 的 JSX 自动组件收集逻辑复用该公共实现。这样可以继续把 Babel/Oxc 双后端 AST 分析能力从业务包中抽离出来，减少重复实现并统一后续扩展入口。** [`3021847`](https://github.com/weapp-vite/weapp-vite/commit/302184760fc7680d7f57ec3ecd50664311652808) by @sonofmagic

- ✨ **为 `@weapp-vite/ast` 新增 Babel AST 只读节点辅助与 JSX 模块分析辅助，包括类型包裹表达式解包、对象静态属性读取，以及从 Babel AST 中提取 JSX 自动组件分析所需的导入组件和默认导出组件表达式，进一步减少 `@wevu/compiler` 中的重复 AST 分析实现。** [`7296b72`](https://github.com/weapp-vite/weapp-vite/commit/7296b723d46a62060d48830af578852d56dbc339) by @sonofmagic

- ✨ **新增 `@weapp-vite/ast` 共享 AST 分析包，统一封装 Babel/Oxc 解析能力以及平台 API、require、`<script setup>` 导入分析等通用操作，并让 `weapp-vite` 与 `@wevu/compiler` 复用这套内核，降低后续编译分析工具的维护分叉成本。** [`7bc7ecc`](https://github.com/weapp-vite/weapp-vite/commit/7bc7ecca2aef913b0751d18f9c0f586bd582dc01) by @sonofmagic
