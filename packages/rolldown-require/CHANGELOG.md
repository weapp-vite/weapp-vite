# rolldown-require

## 2.1.14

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

## 2.1.13

### Patch Changes

- fix(rolldown-require): 修复加载配置时向 Rolldown 1.6 传递无效顶层 define 选项的警告

  加载小程序脚本 JSON 配置时，通过 `transform.define` 注入 `import.meta.env` 和文件路径变量，移除对全局 `console.warn` 的临时覆盖。统一使用顶层 `tsconfig`，显式指定的配置优先于旧的 `resolve.tsconfigFilename`。同步更新脚手架的依赖版本。

## 2.1.12

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

## 2.1.11

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

## 2.1.10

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

## 2.1.9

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

## 2.1.8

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

## 2.1.7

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

## 2.1.6

### Patch Changes

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

## 2.1.5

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

## 2.1.4

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

## 2.1.3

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

## 2.1.2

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

## 2.1.1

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

## 2.0.36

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

## 2.0.35

### Patch Changes

- fix(vite): 修复 Vite 宿主的 npm 输出、干净项目受管类型生成、符号链接入口与引擎依赖兼容性。

  - npm 自定义构建回调与手工映射由宿主原生 emit/write 发布，按整轮输出归属清理旧文件，保留 sourcemap、返回 `false` 跳过依赖的公开类型和父包 Node 解析语义。修正各平台默认 npm 输出根及相对目录的重复解释。
  - 在真实构建开始后生成受管 TypeScript 文件，支持未运行 prepare 的干净项目；修复符号链接、自定义源码目录下的 React、插件与库入口识别。
  - 联动更新 Rolldown 适配包的 peer 约束及脚手架依赖，避免严格安装时仍解析到要求旧引擎的发布包。

- chore(deps): 合并本轮 catalog、生产依赖和构建工具链升级，联动所有受影响可发布包及脚手架，保持现有公开 peer 范围和各包声明的最低运行环境。

  - 同步 Vite、Rolldown、Babel、Oxc、Devframe、Sass、Tailwind 引擎、AI/MCP SDK、CLI 依赖及工作区锁文件；脚手架模板 catalog、React SWC 和生成 AI 指引随构建基线更新。
  - Rust Oxc/N-API 适配新版解析结果与箭头函数 AST，保留批量分析、嵌套函数边界及可选 native 回退。
  - 对齐 React 19.3 / reconciler 0.34 所需异步提交 hook，修复 `startTransition` 因缺失宿主方法而失败。
  - 适配新版 Vite 样式客户端，防止 DOM 客户端进入小程序 stateful HMR 产物；迁移 Vite/Rolldown 生命周期补丁并接入上游 macOS 原生 watch 修复，减少连续保存和拓扑更新丢失事件。
  - 适配上游 stateful ESM 图及内联 helper，在原生输出 hook 保留宿主 CommonJS 格式、sourcemap 和完整 runtime 契约。
  - 更新 uview-plus 与兼容矩阵，保留 `u-flex` / `up-flex` 自动导入、组件交互及 `u-video` 覆盖；条码 nextTick 补丁因上游已修复而移除。
  - 更新 repoctl 并移除上游已实现的发布补丁，保留 catalog 消费者、共享 constants 依赖和固定版本组的联动发布。

## 2.0.34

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

## 2.0.33

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

## 2.0.32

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

## 2.0.31

### Patch Changes

- 升级 weapp-tailwindcss 至 5.5.6，同步工作区默认依赖、固定版本回归环境及脚手架模板映射，使新建项目与仓库验证使用一致的 Tailwind 集成版本。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, eslint, lru-cache。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - weapp-vite：dependencies.@babel/preset-env
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

## 2.0.30

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

## 2.0.29

### Patch Changes

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

## 2.0.28

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, happy-dom, rolldown, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 2.0.27

### Patch Changes

- 将包主页、随包文档、脚手架默认链接与小程序 JSON Schema 地址统一迁移到 `vite.weapp.dev`，确保新生成项目和公开元数据使用新的文档主域名。

## 2.0.26

### Patch Changes

- 升级除 TypeScript 外的工作区依赖，同步 Oxc、Rolldown、SWC、Sass、weapp-tailwindcss 与脚手架模板依赖基线，并保持构建产物使用一致版本。

## 2.0.25

### Patch Changes

- 🐛 **统一 Rolldown 依赖的 workspace catalog 引用，避免 pnpm 更新后将 catalog 协议写回为固定版本；同时同步 magic-string、sass-embedded 及相关构建依赖版本，并更新脚手架模板 catalog。** [`b8e2739`](https://github.com/weapp-vite/weapp-vite/commit/b8e2739f3d72bcc939146d1e744ef2a341f25423) by @sonofmagic

## 2.0.24

### Patch Changes

- 🐛 **自动补充依赖升级发布记录。** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de) by @sonofmagic
  涉及包：
  - @weapp-vite/web：dependencies.postcss-selector-parser、dependencies.rolldown
  - @wevu/compiler：dependencies.postcss-selector-parser
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - rolldown-require：peerDependencies.rolldown
  - weapp-vite：dependencies.rolldown
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

## 2.0.23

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

## 2.0.22

### Patch Changes

- 🐛 **修复 Vue SFC 使用裸包路径的 `<style src>` 时，外部样式加载失败并将完整 SFC 源码错误送入 CSS 编译的问题；同时修复 Windows 下 CJS 外部依赖绝对路径中的反斜杠被错误转义，确保 `app.json.ts` 脚本配置可以稳定加载依赖。** [#729](https://github.com/weapp-vite/weapp-vite/pull/729) by @sonofmagic

## 2.0.21

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2) by @sonofmagic
  - 默认 catalog 变更键：@vitejs/plugin-vue, @vue/compiler-core, @vue/compiler-dom, autoprefixer, oxc-parser, rolldown, vite, vue, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 2.0.20

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`da04b13`](https://github.com/weapp-vite/weapp-vite/commit/da04b1334bd47f5b7182f61b17e66908aad9ca3f) by @sonofmagic
  - 默认 catalog 变更键：@babel/parser, @babel/traverse, @babel/types, @icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, @vue/language-core, lru-cache, oxc-parser, rolldown, tdesign-miniprogram, vite, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)；weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 2.0.19

### Patch Changes

- 🐛 **升级 workspace catalog 中的 rolldown、Vue、esbuild、sass 与 weapp-tailwindcss 版本，并同步 create-weapp-vite 模板 catalog。安装阶段现在会禁用 pnpm 11 的 optimistic repeat install 早退，确保重新执行 `pnpm i` 时仍会刷新受管 catalog 与 package.json 引用。** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d) by @sonofmagic

## 2.0.18

### Patch Changes

- 🐛 **修复自动路由内联执行 `app.json.ts` 时会在源目录旁生成 `.auto-routes-inline` 临时文件的问题，改为通过 `rolldown-require` 的入口源码覆盖能力执行内联内容，并保留原始文件路径的相对导入、`__filename` 和 `__dirname` 语义。** [`3a15fb1`](https://github.com/weapp-vite/weapp-vite/commit/3a15fb1fc0263577e01594f4886ca943c77428b0) by @sonofmagic

## 2.0.17

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`7ad96ca`](https://github.com/weapp-vite/weapp-vite/commit/7ad96ca963731768a386571865053649c67faf69) by @sonofmagic
  - 默认 catalog 变更键：@types/node, @vue/language-core, echarts, lru-cache, rolldown, stylelint, vue-tsc。命名 catalog 变更键：无。

## 2.0.16

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f) by @sonofmagic
  - 默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, @vitejs/plugin-vue, @vue/language-core, miniprogram-api-typings, rolldown, stylelint, vite, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)。

## 2.0.15

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`2a9ea57`](https://github.com/weapp-vite/weapp-vite/commit/2a9ea57748425265c35533646bdc0c3fa70c440f) by @sonofmagic
  - 默认 catalog 变更键：@vue/compiler-core, @vue/compiler-dom, miniprogram-api-typings, rolldown, vite, vue。命名 catalog 变更键：latest(miniprogram-api-typings)。

## 2.0.14

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`624f9ee`](https://github.com/weapp-vite/weapp-vite/commit/624f9ee0bf09d9cf5a5d0815cbff1aa094cdd702) by @sonofmagic
  - 默认 catalog 变更键：@icebreakers/eslint-config, @vue/language-core, rolldown, vite, vue-tsc。命名 catalog 变更键：无。

## 2.0.13

### Patch Changes

- 🐛 **同步 `create-weapp-vite` 内置模板的依赖版本，升级 ESLint/Stylelint 配置与部分示例请求依赖；同时更新 `rolldown-require` 的 `rolldown` 兼容版本声明，跟进最新 `rolldown` 版本。** [`0cc4a6e`](https://github.com/weapp-vite/weapp-vite/commit/0cc4a6e8a604f160a14ce1a7868b079cad166522) by @sonofmagic

## 2.0.12

### Patch Changes

- 🐛 **修复 Windows 环境下的路径与包元数据兼容问题。`weapp-vite` 现在会将 watch file 路径统一规范化为 POSIX 形式，避免布局与依赖监听在 Windows 上产出反斜杠路径；`rolldown-require` 现在会在读取 `package.json` 时自动去除 UTF-8 BOM，避免部分环境下解析版本信息时报 JSON 语法错误。** [#367](https://github.com/weapp-vite/weapp-vite/pull/367) by @sonofmagic

## 2.0.11

### Patch Changes

- 🐛 **补发 `rolldown-require` patch 版本，确保其发布版本的 `rolldown` peer 约束与仓库当前使用的 `rolldown@1.0.0-rc.11` 保持一致，避免下游安装时出现误导性的版本告警。** [`0066308`](https://github.com/weapp-vite/weapp-vite/commit/0066308e1af282e9bc204143e685c54edd490f41) by @sonofmagic

- 🐛 **修复新建项目在使用 Yarn 安装依赖时的 `rolldown` peer dependency 警告。`weapp-vite` 现将 `rolldown-plugin-dts` 回退到与 `rolldown@1.0.0-rc.11` 兼容的 `0.22.5`，并同步重新发布 `rolldown-require` 与 `create-weapp-vite`，确保脚手架默认生成项目的依赖版本保持一致，减少安装期的误导性告警。** [`60487a4`](https://github.com/weapp-vite/weapp-vite/commit/60487a4e9ea8057c4b3b6952870ab94355a20cc8) by @sonofmagic

## 2.0.10

### Patch Changes

- 🐛 **同步升级 `weapp-vite` 与 `rolldown-require` 对 `rolldown@1.0.0-rc.11` 的依赖约束，并更新部分 Vue 3.5.31、`tsdown` 等构建链路依赖版本，减少脚手架与实际构建环境之间的版本漂移。** [`3094be8`](https://github.com/weapp-vite/weapp-vite/commit/3094be81a5c569237425602388b7a7a579cdbce0) by @sonofmagic

## 2.0.9

### Patch Changes

- 🐛 **升级 `rolldown-require` 对 `get-tsconfig` 的依赖版本，并完成构建与测试验证。该升级用于保持 tsconfig 解析链路与上游兼容性，包含 `tsconfig paths` 在内的现有解析行为未出现回归。** [`aae675c`](https://github.com/weapp-vite/weapp-vite/commit/aae675c4084864f16d74cce1d0f19592d6abf0c6) by @sonofmagic

## 2.0.8

### Patch Changes

- 🐛 **将仓库内原先使用 `tsup` 的发布包统一迁移到 `tsdown` 构建链路，并按现有产物约定保留对应的 ESM/CJS 输出后缀、声明文件生成与多入口导出结构。其中 `@weapp-vite/web` 额外改为由 `tsdown` 负责 JavaScript 产物、`tsc --emitDeclarationOnly` 负责类型声明，以规避当前 `rolldown-plugin-dts` 在该包上的类型生成异常，确保迁移后各包的发布结果与现有消费方式保持兼容。** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8) by @sonofmagic

## 2.0.7

### Patch Changes

- 🐛 **将 `rolldown-require` 的 `rolldown` peer 依赖最低版本提升到 `1.0.0-rc.9`，并为 `weapp-vite` 增加安装时的真实 rolldown 版本检查与运行时版本判断修复，避免工作区继续解析旧的 `1.0.0-rc.3`，同时同步 `create-weapp-vite` 的模板依赖目录版本。** [`88b2d31`](https://github.com/weapp-vite/weapp-vite/commit/88b2d316fe1238ea928abf7d63d0cb63ae29e1e8) by @sonofmagic

## 2.0.6

### Patch Changes

- 🐛 **chore: upgrade get-tsconfig to 4.13.5** [`7f1a2b5`](https://github.com/weapp-vite/weapp-vite/commit/7f1a2b5de1f22d5340affc57444f7f01289fa7b4) by @sonofmagic

## 2.0.5

### Patch Changes

- 🐛 **chore: "rolldown": ">=1.0.0-rc.3"** [`b15f16f`](https://github.com/weapp-vite/weapp-vite/commit/b15f16f9cc1c3f68b8ec85f54dcd00ccfe389603) by @sonofmagic

## 2.0.4

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic

## 2.0.3

### Patch Changes

- 🐛 **升级多处依赖版本（Babel 7.29、oxc-parser 0.112、@vitejs/plugin-vue 6.0.4 等）。** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628) by @sonofmagic
  - 同步模板与示例的 tdesign-miniprogram、weapp-tailwindcss、autoprefixer 等版本，确保脚手架默认依赖一致。

## 2.0.2

### Patch Changes

- 🐛 **Add sourcemap support for debugging with automatic inline mode and tests.** [`0f4dcbf`](https://github.com/weapp-vite/weapp-vite/commit/0f4dcbf91630b3c0222ac5602b148ee5d500dd17) by @sonofmagic

- 🐛 **Optimize externalization resolution and cache checks; remove unused resolver dependencies.** [`f4ae9e2`](https://github.com/weapp-vite/weapp-vite/commit/f4ae9e20b9822df6febd9ef4cea76292d095eb2e) by @sonofmagic

- 🐛 **Add cache precheck to skip bundling on valid hits and extend test coverage.** [`bbadce5`](https://github.com/weapp-vite/weapp-vite/commit/bbadce58b77a11fdfa37680f57a18495b87e0deb) by @sonofmagic

## 2.0.1

### Patch Changes

- 🐛 **新增 multiPlatform 多平台配置支持，允许按平台加载 `project.config` 并支持 `--project-config` 覆盖路径。** [`763e936`](https://github.com/weapp-vite/weapp-vite/commit/763e9366831f17042592230d7f0d09af9df53373) by @sonofmagic
  - 补充 `LoggerConfig`/`WeappWebConfig` 的 JSDoc 示例，提升 IDE 提示体验。 避免 rolldown-require 在配置 `codeSplitting` 时触发 `inlineDynamicImports` 的警告。

- 🐛 **对齐 `watch`/`watchEffect` 的 `flush`/`scheduler`/`once`/`deep:number` 行为与类型，并补充 `traverse` 分支覆盖；修复 rolldown-require 的类型构建错误。** [`28ea55d`](https://github.com/weapp-vite/weapp-vite/commit/28ea55d72429fd416502d80fa9819c099fe16dd3) by @sonofmagic

## 2.0.0

### Major Changes

- 🚀 **改为纯 ESM 产物，移除 CJS 导出，并将 Node 引擎版本提升至 ^20.19.0 || >=22.12.0。** [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda) by @sonofmagic
  - `vite.config.ts` 等配置请统一使用 ESM 写法，避免 `__dirname`/`require` 这类 CJS 语法。
  - `loadConfigFromFile` 在遇到 CJS 写法导致加载失败时，应提示：`XXX` 为 CJS 格式，需要改为 ESM 写法（可参考 `import.meta.dirname` 等用法）。

## 1.0.6

### Patch Changes

- [`1a71186`](https://github.com/weapp-vite/weapp-vite/commit/1a711865b415a0197e1b7017b98fb22a573bb8a6) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Fix bundle loading cache flow by validating in-memory meta, guarding cache writes when require fails, and keeping memory entries in sync with on-disk metadata to avoid stale hits.

- [`adec557`](https://github.com/weapp-vite/weapp-vite/commit/adec557eaf08d9d0c05e55e5be20f05d4b3a8941) Thanks [@sonofmagic](https://github.com/sonofmagic)! - add benchmark harness vs unrun (in separate bench package), document results/conclusions, and improve bare import externalization (nested node_modules awareness)

- [`fa4bce0`](https://github.com/weapp-vite/weapp-vite/commit/fa4bce0dfd628a791f49f9249e0e05f54f76b6d7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - add persistent cache option with temp fallback, update docs, and cover cache/temp output with tests; fix TS types for cache path

- [`fa4bce0`](https://github.com/weapp-vite/weapp-vite/commit/fa4bce0dfd628a791f49f9249e0e05f54f76b6d7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Refactor rolldown-require into smaller modules, tidy lint warnings, and keep bundle/load exports unchanged.

- [`a560261`](https://github.com/weapp-vite/weapp-vite/commit/a5602611084a55c09ada38c7b5eafd8e376a44b5) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix externalization helper call signature, add persistent cache (validated by mtime/size, default dir with fallbacks), harden temp output fallback (node_modules/.rolldown-require -> tmp -> data URL), and silence intended console warn patch block

## 1.0.5

### Patch Changes

- [`352554a`](https://github.com/weapp-vite/weapp-vite/commit/352554ad802d1e5a1f4802a55dd257a9b32d1d18) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Re-route the injected globals through `transform.define` and filter rolldown's legacy warnings so esbuild 0.25 builds run cleanly.

## 1.0.4

### Patch Changes

- [`32949af`](https://github.com/weapp-vite/weapp-vite/commit/32949afff0c5cd4f410062209e504fef4cc56a4a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Refactor the bundler core, prune unused utilities, and add new dependency graph coverage to keep behaviour well-defined.

  重构打包核心，清理未使用的工具方法，并补充依赖图相关测试，确保行为更明确。

## 1.0.3

### Patch Changes

- [`2bda01c`](https://github.com/weapp-vite/weapp-vite/commit/2bda01c969c33c858e3dd30f617de232ba149857) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(rolldown-require): upgrade deps

## 1.0.2

### Patch Changes

- [`1ad45c3`](https://github.com/weapp-vite/weapp-vite/commit/1ad45c3f36e8e23a54b15afc81a0b81a94c7acb7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - feat(rolldown-require): add `rolldownOptions` `input` and `output` options
  - chore: set `rolldown` `outputOptions.exports` default value as `named`

## 1.0.1

### Patch Changes

- [`e2cd39d`](https://github.com/weapp-vite/weapp-vite/commit/e2cd39def4b893c8f06be955fafe55744365b810) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: set `#module-sync-enabled` as `external`

  chore: add home page url and npm keywords
