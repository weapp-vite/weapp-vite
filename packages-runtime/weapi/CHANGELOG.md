# @wevu/api

## 0.4.13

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
  - @weapp-core/api@0.4.13

## 0.4.12

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- Updated dependencies:
  - @weapp-core/api@0.4.12

## 0.4.11

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

- Updated dependencies:
  - @weapp-core/api@0.4.11

## 0.4.10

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
  - @weapp-core/api@0.4.10

## 0.4.9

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
  - @weapp-core/api@0.4.9

## 0.4.8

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

- Updated dependencies:
  - @weapp-core/api@0.4.8

## 0.4.7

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
  - @weapp-core/api@0.4.7

## 0.4.6

### Patch Changes

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

- Updated dependencies:
  - @weapp-core/api@0.4.6

## 0.4.5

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
  - @weapp-core/api@0.4.5

## 0.4.4

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- Updated dependencies:
  - @weapp-core/api@0.4.4

## 0.4.3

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
  - @weapp-core/api@0.4.3

## 0.4.2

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

- Updated dependencies:
  - @weapp-core/api@0.4.2

## 0.4.1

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

- fix(types): 由共享类型包提供模块内的完整官方小程序声明，在消费者显式加载官方声明时保留原生类型身份，修复 API、运行时及 i18n 在独立 Node、DOM 与 Vitest 消费者中的全局冲突和类型入口缺失。

- Updated dependencies:
  - @weapp-core/api@0.4.1

## 0.4.0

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
  - @weapp-core/api@0.4.0

## 0.3.9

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

- Updated dependencies:
  - @weapp-core/api@0.3.9

## 0.3.8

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
  - @weapp-core/api@0.3.8

## 0.3.7

### Patch Changes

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

- Updated dependencies:
  - @weapp-core/api@0.3.7

## 0.3.6

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- Updated dependencies:
  - @weapp-core/api@0.3.6

## 0.3.5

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
  - @weapp-core/api@0.3.5

## 0.3.4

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
  - @weapp-core/api@0.3.4

## 0.3.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- Updated dependencies:
  - @weapp-core/api@0.3.3

## 0.3.2

### Patch Changes

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- Updated dependencies:
  - @weapp-core/api@0.3.2

## 0.3.1

### Patch Changes

- 修复微信同步返回 API 被错误 Promise 化的问题，补齐无 `Sync` 后缀 API 的运行时与类型契约。

- Updated dependencies:
  - @weapp-core/api@0.3.1

## 0.3.0

### Minor Changes

- 新增类型安全的 Vitest API mock：支持通过 setup 子路径一次替换 `api` / `wpi`，也可使用独立 factory 与局部 reset；Promise、回调、同步和事件 API 均保留原类型契约，并同步提供 `@wevu/api` 与 `wevu/api` 兼容入口。

### Patch Changes

- Updated dependencies:
  - @weapp-core/api@0.3.0

## 0.2.18

### Patch Changes

- 新增框架与运行时无关的 `@weapp-core/api` 多端小程序 API 代理包，支持内置宿主自动探测与显式 adapter 注入；`@wevu/api` 调整为兼容入口，继续保留 `wpi`、`createWeapi` 及既有类型导出。

- 修复 `wpi` 的 `success`、`fail`、`complete` 以及无 callback 时 Promise 链类型与平台 API 声明不一致的问题，补充 `.then`、`.catch`、`.finally` 和 `async/await` 的全量类型校验。微信公共对象复用官方 typings，失败回调保留各平台专属错误字段，显式上游模糊类型保持原语义并仅在可识别的微信错误上补充 `errno`。

- Updated dependencies:
  - @weapp-core/api@0.2.0

## 0.2.17

### Patch Changes

- 增强 wpi Promise 错误类型推导，并为微信兼容错误补充 errno 类型。

- Updated dependencies:
  - @weapp-core/shared@3.2.0

## 0.2.16

### Patch Changes

- 📦 **Dependencies** [`5fab295`](https://github.com/weapp-vite/weapp-vite/commit/5fab295bf59c714e39ebae7c617040c93692650b)
  → `@weapp-core/shared@3.1.1`

## 0.2.15

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de) by @sonofmagic
  - 默认 catalog 变更键：miniprogram-api-typings, tsx, weapp-tailwindcss。命名 catalog 变更键：latest(miniprogram-api-typings)；weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 0.2.14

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

## 0.2.13

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`98aa0bc`](https://github.com/weapp-vite/weapp-vite/commit/98aa0bcce2aa02df4ef6760f382143240dd76c17) by @sonofmagic
  - 默认 catalog 变更键：@types/node, miniprogram-api-typings, oxc-parser, postcss, tailwind-variants, weapp-tailwindcss。命名 catalog 变更键：latest(miniprogram-api-typings)；weapp-tailwindcss-fixed(weapp-tailwindcss)。
- 📦 **Dependencies** [`1b06f6e`](https://github.com/weapp-vite/weapp-vite/commit/1b06f6e47cf2e16904c319acf84ab383e8cd347b)
  → `@weapp-core/shared@3.1.0`

## 0.2.12

### Patch Changes

- 📦 **Dependencies** [`9097806`](https://github.com/weapp-vite/weapp-vite/commit/9097806cf6a88144ddb161532dd77bbf78a44ccb)
  → `@weapp-core/shared@3.0.6`

## 0.2.11

### Patch Changes

- 📦 **Dependencies** [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  → `@weapp-core/shared@3.0.5`

## 0.2.10

### Patch Changes

- 🐛 **修复微信平台下 `wpi.saveFile` 与 `wpi.removeSavedFile` 会触发开发者工具废弃 API 告警的问题；现在会通过 `wx.getFileSystemManager()` 获取文件管理器后调用对应方法，避免访问已废弃的 `wx.saveFile` / `wx.removeSavedFile` 全局 API。** [`2aad19f`](https://github.com/weapp-vite/weapp-vite/commit/2aad19fe79a30cefd6feced87fedda88af932d84) by @sonofmagic

## 0.2.9

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f) by @sonofmagic
  - 默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, @vitejs/plugin-vue, @vue/language-core, miniprogram-api-typings, rolldown, stylelint, vite, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)。

## 0.2.8

### Patch Changes

- 🐛 **移除会进入小程序运行时、编译输出和模板示例链路的 `Array.prototype.at()` 依赖，改用更基础的索引访问方式，避免低版本或受限小程序宿主缺少 `.at()` 时出现兼容性问题。** [`6703f0b`](https://github.com/weapp-vite/weapp-vite/commit/6703f0b283cf956b6f61d6eed8e3530f5c5de5eb) by @sonofmagic

- 🐛 **将会进入小程序运行时、编译链路和回归示例的 `Object.hasOwn()` 调用改为兼容的 `Object.prototype.hasOwnProperty.call(...)` 封装，并补充 ESLint 限制，避免 Rolldown 无法降级的运行时内建 API 进入小程序产物。** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b) by @sonofmagic

## 0.2.7

### Patch Changes

- 🐛 **修复支付宝小程序 worker 环境中 `window`、`self`、`global` 同时存在但缺少 `globalThis` 时，weapi 网络策略和 wpi 注入读取宿主配置或平台 API 可能命中错误全局根对象的问题。** [`1d4d1c0`](https://github.com/weapp-vite/weapp-vite/commit/1d4d1c01a4f3848e3087864613a6bf42d68f7803) by @sonofmagic

- 🐛 **同步微信小程序 typings 源版本元数据到 5.2.0，修复 API 清单校验在构建时失败的问题。** [`4821193`](https://github.com/weapp-vite/weapp-vite/commit/482119390185ab735d38b4a022b8e73f461e0fcc) by @sonofmagic

## 0.2.6

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`2a9ea57`](https://github.com/weapp-vite/weapp-vite/commit/2a9ea57748425265c35533646bdc0c3fa70c440f) by @sonofmagic
  - 默认 catalog 变更键：@vue/compiler-core, @vue/compiler-dom, miniprogram-api-typings, rolldown, vite, vue。命名 catalog 变更键：latest(miniprogram-api-typings)。

## 0.2.5

### Patch Changes

- 🐛 **修复 `@wevu/api` 在 promisify 类型映射中把“末尾 `option` 对象没有任何必填字段”的宿主 API 仍然推断为必须传参的问题。现在像 `wpi.scanCode()`、`wpi.getSetting()`、`wpi.stopPullDownRefresh()` 这类本来允许零参调用的 API，会正确暴露零参 Promise 签名；同时新增基于 TypeScript API 的守卫脚本，自动校验微信 typings 中所有 `option` 全可选的方法都被 `weapi` 正确映射为可零参调用，避免后续回归。** [`6587638`](https://github.com/weapp-vite/weapp-vite/commit/6587638d0708f63455a01a026eca789fd45387cd) by @sonofmagic

## 0.2.4

### Patch Changes

- 🐛 **继续收敛多平台接入链路：统一默认平台与微信兼容别名导出，补充宿主 source registry/contract 类型入口，并让抖音 typings 元数据、tsconfig 生成与脚手架模板依赖池保持一致。** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3) by @sonofmagic

- 🐛 **补充 weapi 抖音 raw adapter source 的 `Douyin*` 语义主名，并保留 `Tt*` 兼容别名，减少多平台类型扩展继续依赖运行时缩写命名。** [`18d34af`](https://github.com/weapp-vite/weapp-vite/commit/18d34afd6ed8b62a5027a7d788acf2a08b786fc6) by @sonofmagic

- 🐛 **补充 weapi 的类型源元数据视图导出，拆分平台语义视图与运行时兼容视图，减少内部和外部继续直接依赖 `wx`/`my`/`tt` 原始键名的必要。** [`e0eb293`](https://github.com/weapp-vite/weapp-vite/commit/e0eb2935876f5e33e141b21f6c38282d01951af8) by @sonofmagic

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。

- 🐛 **补充 weapi 微信 raw adapter 的 `Wechat*` 语义主名，并保留 `Wx*` 兼容别名，减少公开类型继续围绕运行时缩写命名扩展。** [`78b9112`](https://github.com/weapp-vite/weapp-vite/commit/78b9112d0607c84134955481f0ab68583e00d3b2) by @sonofmagic

- 🐛 **继续收敛 weapi 的多平台原始适配器类型入口，拆分平台语义名称与运行时别名名称，并补充对应的 raw adapter source registry 类型，减少新平台接入时继续围绕 `wx` / `my` / `tt` 混用命名。** [`604b518`](https://github.com/weapp-vite/weapp-vite/commit/604b51815d754007c68a8337698ba4c18d1e55d5) by @sonofmagic

- 🐛 **为 `@wevu/api` 补充平台语义化与运行时兼容两层的 type source key 类型别名，方便多平台 metadata 接入时区分 `wechat/alipay/douyin` 与 `wx/my/tt` 两类命名。** [`da287fb`](https://github.com/weapp-vite/weapp-vite/commit/da287fb2c0ed219f27925cbd2d3e003f06ae5700) by @sonofmagic

- 🐛 **为 `@wevu/api` 补充支付宝与抖音小程序 raw adapter source 类型导出，并新增宿主中立的 API catalog 类型别名与类型来源键名，方便后续继续扩展多平台类型入口。** [`ce99193`](https://github.com/weapp-vite/weapp-vite/commit/ce99193ea285bcb5c09169b6b8fc37fd44dd5543) by @sonofmagic
- 📦 **Dependencies** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  → `@weapp-core/shared@3.0.4`

## 0.2.3

### Patch Changes

- 🐛 **修复 `@wevu/api` 对非 Promise 化小程序 API 的类型推断，避免同步句柄与上下文能力被错误包装为异步返回；同时继续清理零售模板中的页面、服务与组件类型问题，收敛到可通过类型检查的状态。由于模板内容会随 `create-weapp-vite` 一起分发，因此同步补一个补丁版本。** [`e001dfe`](https://github.com/weapp-vite/weapp-vite/commit/e001dfe7f2ccc6db95668af627a9b7cfc6d4b6ad) by @sonofmagic

## 0.2.2

### Patch Changes

- 🐛 **优化 `weapp-vite`、`@weapp-vite/mcp`、`@weapp-vite/web`、`@wevu/api` 与 `@weapp-core/schematics` 的构建产物体积与依赖边界：将可复用的 Node 侧运行时依赖改为走 `dependencies`，把 MCP SDK 相关实现和 transport 启动逻辑集中收敛到 `@weapp-vite/mcp`，让 `weapp-vite` 通过包内桥接复用 MCP 能力，同时继续抽取共享 chunk、移除重复声明产物，减少发布包中不必要的内联与重复代码。** [`43a68e2`](https://github.com/weapp-vite/weapp-vite/commit/43a68e28e7ffcc9c6e40fa033d2f346452157140) by @sonofmagic

## 0.2.1

### Patch Changes

- 🐛 **同步升级仓库内 `miniprogram-api-typings` 到 `5.1.2`，并更新 `create-weapp-vite` 模板 catalog 与 `@wevu/api` 的类型来源、微信 API 名单生成产物，确保脚手架生成结果和 API 类型基线与当前 workspace 保持一致。** [`f3bacb9`](https://github.com/weapp-vite/weapp-vite/commit/f3bacb9197ae3ec248876dcff917a272b2009d0e) by @sonofmagic

## 0.2.0

### Minor Changes

- ✨ **整合 weapi 跨端对齐与严格兼容相关 changeset（含此前 patch 与 minor 变更）。** [`3449921`](https://github.com/weapp-vite/weapp-vite/commit/3449921ee8d3ff327ccbbad114ad1984a858781e) by @sonofmagic
  ## 变更摘要
  1. **afraid-seas-sparkle.md**：继续移除 `@wevu/api` 的非等价重启能力映射：`restartMiniProgram` 在支付宝与抖音侧不再映射到 `reLaunch`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  2. **blue-forks-sneeze.md**：继续补齐 `@wevu/api` 第二批高频 API 对齐：新增 `login`、`chooseVideo`、`hideHomeButton`、`getWindowInfo`、`getDeviceInfo`、`getAccountInfoSync` 的跨端映射，并补充参数/返回值语义转换（如 `chooseMedia` 结果对齐为 `chooseVideo` 结构、`getEnvInfoSync` 对齐为账号信息结构）。同时更新单元测试、类型文档矩阵与兼容报告，进一步提升三端按微信命名调用的可用覆盖率。
  3. **bright-apples-fold.md**：修正跨端 API 的 fallback 策略：移除将不等价事件 API 近似映射到 `onAppShow/offAppShow` 的行为，并默认关闭通用 fallback。 当目标平台缺少对应 API 且不存在功能等价显式映射时，`weapi` 现在会按 `unsupported` 处理并在调用时返回标准 not supported 错误，避免“可调用但语义错误”的假对齐。
  4. **brown-tomatoes-peel.md**：继续移除 `@wevu/api` 的非等价订阅消息映射：`requestSubscribeDeviceMessage` 与 `requestSubscribeEmployeeMessage` 在支付宝与抖音侧不再映射到 `requestSubscribeMessage`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  5. **calm-ligers-flow.md**：继续提升 `weapi` 三端语义对齐：为 `openCard`、`openChannelsActivity`、`openChannelsEvent`、`openChannelsLive`、`openChannelsLiveNoticeInfo`、`openChannelsUserProfile`、`openChatTool`、`openHKOfflinePayView`、`openInquiriesTopic`、`openOfficialAccountArticle`、`openOfficialAccountChat`、`openOfficialAccountProfile`、`openPrivacyContract`、`openSystemBluetoothSetting`、`reportEvent`、`reportMonitor`、`reportPerformance` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步降低支付宝与抖音 fallback 缺口。
  6. **chilly-pandas-kiss.md**：继续移除 `@wevu/api` 的非等价分享能力映射：`showShareImageMenu`、`updateShareMenu` 在支付宝/抖音侧不再映射到 `showSharePanel`/`showShareMenu`，统一改为在无同等 API 时返回 unsupported。同步更新测试、类型注释与兼容报告。
  7. **clean-rabbits-wave.md**：继续提升 `weapi` 三端语义对齐：为 `chooseInvoiceTitle`、`chooseLicensePlate`、`choosePoi`、`closeBLEConnection`、`createBLEConnection`、`cropImage`、`editImage`、`exitVoIPChat`、`faceDetect`、`getApiCategory`、`getBackgroundFetchToken`、`getChannelsLiveInfo`、`getChannelsLiveNoticeInfo`、`getChannelsShareKey`、`getChatToolInfo`、`getCommonConfig`、`getGroupEnterInfo`、`getPrivacySetting`、`initFaceDetect`、`join1v1Chat` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步减少支付宝与抖音 fallback 缺口。
  8. **clever-cups-hammer.md**：改进 weapi 的网络请求兼容行为：新增默认超时与 `__wxConfig.networkTimeout` 读取、请求级 `timeout` 优先级处理、`referer` 头过滤、`request/uploadFile/downloadFile` 并发上限（10）与 `connectSocket` 并发上限（5），并将并发溢出策略调整为默认 `queue`（可通过 `network.overflowPolicy: 'strict'` 切换为超限即失败），同时补充前后台切换下的 `fail interrupted` 语义与回归测试。
  9. **cold-pens-swim.md**：继续移除 `@wevu/api` 中剩余的 synthetic fallback：`reportAnalytics`（支付宝侧）、`onWindowResize`/`offWindowResize`（支付宝侧）以及 `offMemoryWarning`（抖音侧）在无同等 API 时统一改为 unsupported；同时删除 `createWeapi` 内对应 synthetic 运行时桥接逻辑，保持“仅同等能力可映射，否则直接报错”的策略一致性。
  10. **cool-chips-trade.md**：继续补齐 `@wevu/api` 的高频跨端同义 API 映射，新增 20 组微信命名到支付宝/抖音目标 API 的对齐规则（如 `pluginLogin` -> `my.getAuthCode` / `tt.login`、`openEmbeddedMiniProgram` -> `navigateToMiniProgram`）。同时补充对应单元测试、类型文档矩阵与兼容报告生成产物，提升按微信命名调用时的三端覆盖率与一致性。
  11. **cool-coins-stay.md**：继续移除 `@wevu/api` 的非等价文件能力映射：`saveFileToDisk` 在抖音侧不再映射到 `saveFile`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  12. **cool-yaks-remember.md**：继续提升 `weapi` 三端语义对齐：为 `openSingleStickerView`、`openStickerIPView`、`openStickerSetView`、`openStoreCouponDetail`、`openStoreOrderDetail`、`pauseBackgroundAudio`、`pauseVoice`、`playBackgroundAudio`、`playVoice`、`postMessageToReferrerMiniProgram`、`postMessageToReferrerPage`、`preDownloadSubpackage`、`preloadAssets`、`preloadSkylineView`、`preloadWebview`、`removeSecureElementPass` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步降低支付宝与抖音 fallback 缺口。
  13. **curly-hotels-knock.md**：继续推进 `weapi` 三端语义对齐，补充 `batchSetStorage`、`batchGetStorage`、`batchSetStorageSync`、`batchGetStorageSync`、`createCameraContext`、`offMemoryWarning`、`cancelIdleCallback` 的显式映射与 synthetic 运行时兼容；同步新增对应单测并更新类型文档与兼容性报告，进一步降低 fallback 数量并提升三端语义对齐率。
  14. **curly-owls-divide.md**：继续收紧 `weapi` 的严格兼容策略：移除支付宝/抖音对 `openCustomerServiceChat`、`compressVideo`、`openVideoEditor`、`getShareInfo`、`joinVoIPChat`，以及抖音 `openDocument` 的 synthetic 成功 shim。上述 API 在对应平台缺失时统一返回 unsupported 错误，仅保留功能完全一致的映射；并同步更新单元测试、类型文档与兼容性报告。
  15. **dirty-seahorses-explain.md**：继续补齐 `@wevu/api` 的媒体与广告语义映射：新增 `previewMedia`、`createInterstitialAd`、`createRewardedVideoAd`、`createLivePlayerContext`、`createLivePusherContext`、`getVideoInfo` 的支付宝/抖音显式映射与参数对齐（如 `sources.url -> urls`、`src -> filePath`、`adUnitId` 入参规范化）。同时补充单元测试与兼容报告更新，进一步降低 fallback 依赖并提升三端语义对齐覆盖率。
  16. **early-meals-draw.md**：继续提升 `weapi` 三端语义对齐：为 `requestCommonPayment`、`requestDeviceVoIP`、`requestMerchantTransfer`、`requirePrivacyAuthorize`、`reserveChannelsLive`、`selectGroupMembers`、`sendHCEMessage`、`sendSms`、`setBackgroundFetchToken`、`setEnable1v1Chat`、`setTopBarText`、`setWindowSize`、`stopHCE`、`stopLocalServiceDiscovery`、`stopLocationUpdate`、`stopRecord`、`stopVoice`、`subscribeVoIPVideoMembers`、`updateVoIPChatMuteConfig`、`updateWeChatApp` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步减少支付宝与抖音 fallback 缺口。
  17. **eight-lobsters-serve.md**：增强 `weapi` 三端语义对齐能力，补充 `chooseMedia`、`chooseMessageFile`、`setBackgroundColor`、`setBackgroundTextStyle`、`getNetworkType`、`getBatteryInfo`、`getBatteryInfoSync` 的跨端映射与参数/结果归一化；同时新增对应单元测试、类型文档矩阵与 API 兼容性报告更新，提升支付宝与抖音在微信命名下的可调用一致性与语义覆盖。
  18. **eighty-snakes-cheat.md**：继续移除 `@wevu/api` 的非等价系统信息映射：`getNetworkType`、`getBatteryInfo`、`getBatteryInfoSync` 在抖音侧不再映射到 `getSystemInfo/getSystemInfoSync`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  19. **empty-squids-live.md**：继续提升 `weapi` 三端语义对齐：将 `onAfterPageLoad`、`onAfterPageUnload`、`onApiCategoryChange`、`onAppRoute`、`onAppRouteDone`、`onBackgroundAudioPause`、`onBackgroundAudioPlay`、`onBackgroundAudioStop`、`onBackgroundFetchData`、`onBatteryInfoChange`、`offAfterPageLoad`、`offAfterPageUnload`、`offApiCategoryChange`、`offAppRoute`、`offAppRouteDone`、`offBatteryInfoChange`、`offBeforeAppRoute`、`offBeforePageLoad`、`offBeforePageUnload`、`offBLEConnectionStateChange` 从通用 fallback 升级为显式跨端映射（`onAppShow/offAppShow` 近似策略）；同步补充运行时单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步降低 fallback 缺口。
  20. **fair-bananas-rhyme.md**：修复 `WeapiPromisify` 对“可选尾参”方法的类型推导：`getSystemInfoAsync` 等接口在类型层不再错误退化为 `Promise<void>`，恢复为与微信定义一致的返回值。同步收敛 `WeapiInstance` 类型组合与 `tsd` 断言，避免重载交叉导致的返回类型不稳定。
  21. **fair-moles-visit.md**：为 `@wevu/api` 增加兼容能力分级与严格模式：`resolveTarget` 新增 `supportLevel/semanticAligned`，`supports` 支持语义模式判断；`createWeapi` 新增 `strictCompatibility` 选项用于关闭通用 fallback。并将兼容报告升级为“双指标”视图（可调用覆盖率 + 语义对齐覆盖率），同时输出各平台 fallback 方法规模，便于在高覆盖与高语义一致性之间做可观测的取舍。
  22. **fair-oranges-stop.md**：继续移除 `@wevu/api` 的非等价认证能力映射：`login`、`authorize`、`checkSession` 在支付宝侧不再映射到 `getAuthCode`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  23. **fair-peas-argue.md**：继续推进 `weapi` 严格兼容策略：移除支付宝/抖音对 `chooseInvoiceTitle`、`chooseLicensePlate`、`choosePoi`、`closeBLEConnection`、`createBLEConnection`、`cropImage`、`editImage`、`exitVoIPChat`、`faceDetect`、`getApiCategory`、`getBackgroundFetchToken`、`getChannelsLiveInfo`、`getChannelsLiveNoticeInfo`、`getChannelsShareKey`、`getChatToolInfo`、`getCommonConfig`、`getGroupEnterInfo`、`getPrivacySetting`、`initFaceDetect`、`join1v1Chat` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  24. **fair-seahorses-compete.md**：继续移除 `@wevu/api` 的非等价用户信息映射：`getUserProfile` 与 `getUserInfo` 在支付宝侧不再映射到 `getOpenUserInfo`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  25. **five-kiwis-join.md**：继续增强 `weapi` 三端兼容层：新增 `nextTick`、`getLogManager`、`reportAnalytics`、`onWindowResize`、`offWindowResize` 的内置 synthetic 对齐能力，补齐 `getFuzzyLocation` 映射，并为抖音 `showActionSheet` 增加 `showModal` 降级 shim。同步更新单元测试、类型文档与兼容性报告，使三端可调用完全对齐达到 100%。
  26. **flat-planets-scream.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `loadBuiltInFontFace`、`notifyGroupMembers`、`requestIdleCallback`、`revokeBufferURL`、`rewriteRoute`、`seekBackgroundAudio`、`setEnableDebug`、`setInnerAudioOption` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  27. **fluffy-oranges-sip.md**：补充支付宝 BLE 连接状态事件的严格等价映射： - `onBLEConnectionStateChange` 对齐到 `my.onBLEConnectionStateChanged` - `offBLEConnectionStateChange` 对齐到 `my.offBLEConnectionStateChanged` 该调整只处理名称差异导致的不一致，不引入任何近似 fallback。抖音端保持 `unsupported`，避免错误语义对齐。
  28. **forty-books-tie.md**：继续收紧 `@wevu/api` 的严格兼容策略：移除 `pluginLogin` 在支付宝/抖音侧的异名映射（不再映射到 `getAuthCode/login`），统一改为无同等 API 时返回 unsupported，并同步更新测试、类型注释和兼容报告。
  29. **four-moose-live.md**：继续移除 `@wevu/api` 的非等价启动参数映射：`getEnterOptionsSync` 在抖音侧不再映射到 `getLaunchOptionsSync`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  30. **fresh-emus-judge.md**：为 `@wevu/api` 新增运行时能力探测 API：`resolveTarget(method)` 可返回当前平台下的目标方法映射与可调用状态，`supports(method)` 可快速判断微信命名 API 在当前适配器上是否可用。同时在 CI 中补充 `weapi` 专项守卫任务，强制校验 catalog/docs/report 生成结果与单元/类型测试，避免类型源升级后兼容矩阵与报告失真。
  31. **fresh-lamps-boil.md**：进一步收紧 weapi 的非等价兼容策略：移除抖音端 `showActionSheet` 缺失时降级 `showModal` 的行为。 现在当 `tt.showActionSheet` 不可用时，会按 `unsupported` 返回标准 not supported 错误；仅在目标平台存在功能等价 API 时才进行显式映射。
  32. **funny-beds-visit.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `shareAppMessageToGroup`、`shareEmojiToGroup`、`shareFileMessage`、`shareFileToGroup`、`shareImageToGroup`、`shareToOfficialAccount`、`shareToWeRun`、`shareVideoMessage`、`shareVideoToGroup`、`showRedPackage`、`startDeviceMotionListening`、`startHCE`、`startLocalServiceDiscovery`、`startLocationUpdate`、`startLocationUpdateBackground`、`startRecord`、`startSoterAuthentication`、`stopBackgroundAudio`、`stopDeviceMotionListening`、`stopFaceDetect` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  33. **funny-gorillas-admire.md**：继续移除 `@wevu/api` 中非等价映射：`chooseMedia` 在支付宝侧不再映射到 `chooseImage`，`chooseMessageFile` 在支付宝/抖音侧不再映射到 `chooseImage`。当平台缺少同等 API 时统一返回 unsupported，并同步删除对应无效转换逻辑、更新单元测试与兼容报告。
  34. **fuzzy-plums-sip.md**：继续收紧 `@wevu/api` 的严格兼容策略：移除 `chooseVideo` 在抖音侧映射到 `chooseMedia` 的非等价适配，改为无同等 API 时直接返回 unsupported；同步删除对应无效参数/返回值转换逻辑，更新测试与兼容报告。
  35. **gentle-nails-raise.md**：新增 SOTER 查询能力在支付宝端的严格等价映射：`checkIsSoterEnrolledInDevice` 映射到 `my.checkIsIfaaEnrolledInDevice`，`checkIsSupportSoterAuthentication` 映射到 `my.checkIsSupportIfaaAuthentication`。同时对 `speech` 模式补充运行时保护（按不支持报错），并补齐单元测试与兼容报告。
  36. **green-snails-clean.md**：继续提升 `weapi` 三端语义对齐：为 `canvasGetImageData`、`canvasPutImageData` 与 `checkDeviceSupportHevc`、`checkEmployeeRelation`、`checkIsAddedToMyMiniProgram`、`checkIsOpenAccessibility`、`checkIsPictureInPictureActive`、`checkIsSoterEnrolledInDevice`、`checkIsSupportSoterAuthentication` 增加显式映射与 synthetic shim；同步补充单元测试与 tsd 类型断言，并更新支持矩阵文档与 API 兼容性报告，进一步减少支付宝/抖音 fallback 缺口。
  37. **hungry-carpets-repeat.md**：补齐抖音 API 清单提取逻辑：在原有 `typeof tt` 类型提取基础上，新增从 `@douyin-microapp/typings/api/**/*.d.ts` 的可调用导出中补充方法，修复 `showActionSheet`、`createRewardedVideoAd`、`createMediaRecorder` 等能力被低估的问题。同步更新兼容矩阵与测试断言，提升抖音侧及三端对齐覆盖率统计准确性。
  38. **long-baboons-kiss.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `openSystemBluetoothSetting`、`reportEvent`、`reportMonitor`、`reportPerformance`、`openSingleStickerView`、`openStickerIPView`、`openStickerSetView`、`openStoreCouponDetail`、`openStoreOrderDetail`、`pauseBackgroundAudio`、`pauseVoice`、`playBackgroundAudio`、`playVoice`、`postMessageToReferrerMiniProgram`、`postMessageToReferrerPage`、`preDownloadSubpackage`、`preloadAssets`、`preloadSkylineView`、`preloadWebview`、`removeSecureElementPass` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  39. **loud-boats-fail.md**：继续按严格对齐策略收敛 `@wevu/api`：移除抖音端 `createRewardedVideoAd -> createInterstitialAd` 与 `saveVideoToPhotosAlbum -> saveImageToPhotosAlbum` 的非等价映射，统一改为 unsupported；同时清理 `methodMapping` 中已失效的 synthetic 支持死代码，避免误判平台可用性。
  40. **mean-tips-whisper.md**：继续收敛 `@wevu/api` 的严格兼容策略：移除 `previewMedia` 在支付宝/抖音侧映射到 `previewImage` 的非等价适配，统一改为在无同等 API 时返回 unsupported；并删除对应无效参数转换逻辑，同步更新测试和兼容报告。
  41. **new-files-clean.md**：继续移除 `@wevu/api` 的非等价扫码映射：`scanCode` 在支付宝侧不再映射到 `scan`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  42. **new-oranges-film.md**：继续移除 `@wevu/api` 的非等价窗口背景映射：`setBackgroundColor` 与 `setBackgroundTextStyle` 在抖音侧不再映射到 `setNavigationBarColor`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  43. **nice-goats-share.md**：新增 `getSystemInfoAsync(wx)` 在抖音端的严格等价映射：转调 `tt.getSystemInfo`，统一按微信命名暴露异步系统信息查询能力。支付宝端仍保持 unsupported。同步补充单元测试、类型注释与兼容矩阵报告。
  44. **ninety-pumas-wave.md**：进一步提升 `weapi` 三端语义对齐：新增 `openCustomerServiceChat`、`createVKSession`、`compressVideo`、`openVideoEditor`、`getShareInfo`、`joinVoIPChat`、`openDocument` 的显式映射与 synthetic shim；补充 `saveVideoToPhotosAlbum` 在抖音侧映射到 `saveImageToPhotosAlbum`。同步更新测试、类型文档与兼容性报告，显著降低高频 fallback 缺口。
  45. **odd-icons-turn.md**：继续清理 `@wevu/api` 的非等价映射：移除支付宝侧 `createLivePlayerContext`、`createLivePusherContext` 到 `createVideoContext` 的兼容映射，改为在无同等 API 时直接返回 unsupported；并同步更新单元测试、类型注释与兼容报告。
  46. **odd-radios-dance.md**：继续提升 `weapi` 三端语义对齐：将 `onBeforeAppRoute`、`onBeforePageLoad`、`onBeforePageUnload`、`onBLEConnectionStateChange`、`onBLEMTUChange`、`onBLEPeripheralConnectionStateChanged`、`onCopyUrl`、`onEmbeddedMiniProgramHeightChange`、`onGeneratePoster`、`onHCEMessage`、`offBLEMTUChange`、`offBLEPeripheralConnectionStateChanged`、`offCopyUrl`、`offEmbeddedMiniProgramHeightChange`、`offGeneratePoster`、`offHCEMessage`、`offKeyboardHeightChange`、`offKeyDown`、`offKeyUp`、`offLocalServiceDiscoveryStop` 从通用 fallback 升级为显式跨端映射（`onAppShow/offAppShow` 近似策略）；同步补充运行时单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步降低 fallback 缺口。
  47. **odd-radios-teach.md**：继续收紧 `@wevu/api` 的三端兼容策略：移除 `addPhoneContact`、`openOfficialAccountArticle`、`openOfficialAccountChat`、`openOfficialAccountProfile`、`openPrivacyContract` 在支付宝/抖音端的 synthetic no-op 支持（其中 `addPhoneContact` 保留支付宝直连能力）。当宿主端缺少同等能力时，统一按 unsupported 报错，并同步更新单测、支持矩阵与 API 兼容报告。
  48. **orange-seas-smash.md**：继续推进 `weapi` 严格兼容策略：移除支付宝/抖音对 `requestCommonPayment`、`requestDeviceVoIP`、`requestMerchantTransfer`、`requirePrivacyAuthorize`、`reserveChannelsLive`、`selectGroupMembers`、`sendHCEMessage`、`sendSms`、`setBackgroundFetchToken`、`setEnable1v1Chat`、`setTopBarText`、`setWindowSize`、`stopHCE`、`stopLocalServiceDiscovery`、`stopLocationUpdate`、`stopRecord`、`stopVoice`、`subscribeVoIPVideoMembers`、`updateVoIPChatMuteConfig`、`updateWeChatApp` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  49. **orange-spoons-wave.md**：继续移除 `@wevu/api` 的非等价系统设置映射：`getSystemSetting` 与 `getAppAuthorizeSetting` 在抖音侧不再映射到 `getSetting`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  50. **perfect-weeks-count.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `addCard`、`addFileToFavorites`、`addPaymentPassFinish`、`addPaymentPassGetCertificateData`、`addPhoneCalendar`、`addPhoneRepeatCalendar`、`addVideoToFavorites`、`authorizeForMiniProgram`、`authPrivateMessage`、`bindEmployeeRelation`、`canAddSecureElementPass`、`openCard`、`openChannelsActivity`、`openChannelsEvent`、`openChannelsLive`、`openChannelsLiveNoticeInfo`、`openChannelsUserProfile`、`openChatTool`、`openHKOfflinePayView`、`openInquiriesTopic` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  51. **polite-cameras-jam.md**：继续移除 `@wevu/api` 的非等价广告能力映射：`createRewardedVideoAd` 在支付宝侧不再映射到 `createRewardedAd`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  52. **pretty-cobras-heal.md**：增强支付宝 `showModal` 映射的严格等价约束：当传入 `showCancel=false`、`editable=true` 或 `placeholderText` 等微信独有能力时，改为直接按不支持报错，避免误降级到不等价行为。同时补齐映射异常在 Promise 与 callback 两种调用方式下的单元测试，确保错误返回一致。
  53. **quick-lamps-clean.md**：继续提升 `weapi` 三端语义对齐：为 `createBLEPeripheralServer`、`createBufferURL`、`createCacheManager`、`createGlobalPayment`、`createInferenceSession`、`createMediaAudioPlayer`、`createMediaContainer`、`createMediaRecorder`、`createTCPSocket`、`createUDPSocket`、`createVideoDecoder`、`loadBuiltInFontFace`、`notifyGroupMembers`、`requestIdleCallback`、`revokeBufferURL`、`rewriteRoute`、`seekBackgroundAudio`、`setEnableDebug`、`setInnerAudioOption` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步减少支付宝与抖音 fallback 缺口。
  54. **quiet-candles-punch.md**：继续移除 `@wevu/api` 的非等价音频上下文映射：`createAudioContext`、`createWebAudioContext` 在支付宝/抖音侧不再映射到 `createInnerAudioContext`，统一改为无同等 API 时返回 unsupported，并同步更新测试、类型注释和兼容报告。
  55. **quiet-pants-think.md**：继续移除 `@wevu/api` 的非等价首页按钮映射：`hideHomeButton` 在支付宝侧不再映射到 `hideBackHome`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  56. **real-taxis-join.md**：将支付宝端两组严格等价异名能力对齐到微信命名：`createBLEConnection` / `closeBLEConnection` 分别映射到 `my.connectBLEDevice` / `my.disconnectBLEDevice`（并补充 `error|errorCode/errorMessage` 到 `errCode/errMsg` 的结果规范化），`getSystemInfoAsync` 映射到 `my.getSystemInfo`。同步补齐正反向单测、类型测试与兼容报告更新，抖音侧无同等能力的接口仍保持 unsupported。
  57. **seven-lamps-lick.md**：继续移除 `@wevu/api` 的非等价授权设置映射：`openAppAuthorizeSetting` 在支付宝与抖音侧不再映射到 `openSetting`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  58. **short-books-kick.md**：继续推进 `@wevu/api` 语义映射批次：新增 `authorize`、`checkSession`、`requestPayment`、`requestOrderPayment`、`requestPluginPayment`、`requestVirtualPayment` 的支付宝/抖音显式映射与参数对齐（含 `scope -> scopes`、`package -> orderStr/orderInfo`）。同时补充单元测试并更新兼容报告，降低 fallback 依赖，提升三端语义对齐覆盖率。
  59. **short-nails-applaud.md**：继续移除 `@wevu/api` 的非等价账号信息映射：`getAppBaseInfo` 与 `getAccountInfoSync` 在抖音侧不再映射到 `getEnvInfoSync`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  60. **silent-fans-develop.md**：继续移除 `@wevu/api` 的非等价设备信息映射：`getWindowInfo` 在抖音侧不再映射到 `getSystemInfo`，`getDeviceInfo` 在支付宝与抖音侧不再映射到 `getSystemInfo`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  61. **six-mangoes-shout.md**：继续移除 `@wevu/api` 的非等价地址能力映射：`chooseAddress` 在支付宝侧不再映射到 `getAddress`，统一改为在无同等 API 时返回 unsupported，并同步更新单元测试、类型注释和兼容报告。
  62. **sixty-bears-ring.md**：继续移除 `@wevu/api` 的非等价映射：抖音侧 `getVideoInfo` 不再映射到 `getFileInfo`，在缺少同等 API 的情况下统一返回 unsupported；并同步删除对应无效参数转换逻辑、更新测试和兼容报告。
  63. **slimy-timers-lie.md**：继续收紧 `@wevu/api` 的跨端映射：移除 `createInterstitialAd` 在支付宝侧的非等价映射（不再映射到 `createRewardedAd`），以及移除 `createLivePusherContext` 在抖音侧的非等价映射（不再映射到 `createVideoContext`）。同时保留同名直连能力，仅在宿主缺失同等 API 时返回 unsupported，并同步更新测试与兼容报告。
  64. **soft-walls-clap.md**：将 `hideHomeButton` 在支付宝端从 unsupported 调整为严格等价映射到 `my.hideBackHome`，并补齐对应单元测试、类型测试与兼容报告同步。对抖音侧 `getAccountInfoSync -> getEnvInfoSync` 进行了严格证据复核，结论为证据不足，继续保持 unsupported。
  65. **solid-forks-sparkle.md**：为 `@wevu/api` 引入三端（微信/支付宝/抖音）API 全量清单自动同步能力，覆盖率统计改为基于微信全量方法集计算，并新增全量路由单测与类型覆盖校验（含平台独有方法）。同时补充分段 Markdown 兼容报告产物与生成脚本，便于持续追踪同名直连、异名映射与不支持 API 的分布情况。
  66. **spicy-lobsters-ring.md**：继续移除 `@wevu/api` 的非等价支付能力映射：`requestPayment`、`requestOrderPayment`、`requestPluginPayment`、`requestVirtualPayment` 在支付宝与抖音侧不再映射到 `tradePay/pay`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  67. **strong-spoons-smile.md**：继续提升 `weapi` 三端语义对齐：为 `getBackgroundAudioPlayerState`、`getDeviceBenchmarkInfo`、`getDeviceVoIPList`、`getHCEState`、`getInferenceEnvInfo`、`getNFCAdapter`、`getPerformance`、`getRandomValues`、`getRealtimeLogManager`、`getRendererUserAgent`、`getScreenRecordingState`、`getSecureElementPasses`、`getSelectedTextRange`、`getShowSplashAdStatus`、`getSkylineInfo`、`getUserCryptoManager`、`getWeRunData`、`getXrFrameSystem`、`isBluetoothDevicePaired`、`isVKSupport` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步减少支付宝与抖音 fallback 缺口。
  68. **tall-hounds-marry.md**：继续移除 `@wevu/api` 的非等价小程序跳转映射：`openEmbeddedMiniProgram` 在支付宝与抖音侧不再映射到 `navigateToMiniProgram`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  69. **ten-shrimps-joke.md**：继续收紧 `@wevu/api` 的严格兼容策略：移除 `canvasGetImageData`、`canvasPutImageData` 以及 `checkDeviceSupportHevc` 等 7 个 `check*` API 在支付宝/抖音端的 synthetic shim 与运行时兜底实现。对于无同等能力的场景，统一改为 unsupported 报错，并同步更新支持矩阵文案、单元测试断言与 API 兼容报告产物。
  70. **tidy-rabbits-kick.md**：新增 `createRewardedVideoAd(wx)` 到 `createRewardedAd(my)` 的严格等价映射：创建参数自动提取 `adUnitId`，并对返回广告实例的 `load/show/destroy` 自动注入 `adUnitId` 以兼容微信调用方式。同时对 `multiton`、`disableFallbackSharePage` 等支付宝无等价能力参数在运行时按不支持报错，并补充对应单元测试。
  71. **tiny-laws-decide.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `getBackgroundAudioPlayerState`、`getDeviceBenchmarkInfo`、`getDeviceVoIPList`、`getHCEState`、`getInferenceEnvInfo`、`getNFCAdapter`、`getPerformance`、`getRandomValues`、`getRealtimeLogManager`、`getRendererUserAgent`、`getScreenRecordingState`、`getSecureElementPasses`、`getSelectedTextRange`、`getShowSplashAdStatus`、`getSkylineInfo`、`getUserCryptoManager`、`getWeRunData`、`getXrFrameSystem`、`isBluetoothDevicePaired`、`isVKSupport` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  72. **tiny-plums-roll.md**：继续按严格对齐策略清理 `@wevu/api`：移除 `createVKSession`、`batchSetStorage`、`batchGetStorage`、`batchSetStorageSync`、`batchGetStorageSync`、`createCameraContext`、`cancelIdleCallback`、`nextTick`、`getLogManager` 在支付宝/抖音端的 synthetic 兜底支持。对于无同等 API 的平台统一返回 unsupported，并同步更新单元测试、类型文档注释与兼容报告。
  73. **tough-zoos-call.md**：继续提升 `weapi` 三端语义对齐：为 `shareAppMessageToGroup`、`shareEmojiToGroup`、`shareFileMessage`、`shareFileToGroup`、`shareImageToGroup`、`shareToOfficialAccount`、`shareToWeRun`、`shareVideoMessage`、`shareVideoToGroup`、`showRedPackage`、`startDeviceMotionListening`、`startHCE`、`startLocalServiceDiscovery`、`startLocationUpdate`、`startLocationUpdateBackground`、`startRecord`、`startSoterAuthentication`、`stopBackgroundAudio`、`stopDeviceMotionListening`、`stopFaceDetect` 增加显式映射与 synthetic no-op shim；同步补充单元测试、tsd 类型断言及支持矩阵/兼容性报告，进一步减少支付宝与抖音 fallback 缺口。
  74. **twelve-colts-drum.md**：继续按严格等价策略收敛 `@wevu/api`：移除 `getFuzzyLocation` 在支付宝与抖音侧映射到 `getLocation` 的非等价适配。对于无同等 API 的场景统一返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  75. **two-pumpkins-fetch.md**：继续移除 `@wevu/api` 的非等价系统信息映射：`getSystemInfoAsync` 在支付宝与抖音侧不再映射到 `getSystemInfo`，统一改为无同等 API 时返回 unsupported，并同步更新单元测试、类型注释与兼容报告。
  76. **weak-ravens-relax.md**：为 `@wevu/api` 增加跨端通用降级映射策略：当微信命名 API 在支付宝/抖音端无同名或显式映射时，按方法类别自动路由到可调用占位能力（`on*`/`off*`/`*Sync`/异步 API 分别处理），从而显著提升三端按微信命名的可调用对齐率；并同步更新兼容报告与覆盖率统计。
  77. **wet-baboons-train.md**：继续收紧 `weapi` 严格兼容策略：移除支付宝/抖音对 `createBLEPeripheralServer`、`createBufferURL`、`createCacheManager`、`createGlobalPayment`、`createInferenceSession`、`createMediaAudioPlayer`、`createMediaContainer`、`createMediaRecorder`、`createTCPSocket`、`createUDPSocket`、`createVideoDecoder` 的 synthetic no-op 支持。对应平台缺失时统一按 unsupported 报错，并同步更新单元测试、类型文档与 API 兼容报告。
  78. **wise-oranges-fly.md**：继续提升 `weapi` 三端语义对齐：补充 `addCard`、`addFileToFavorites`、`addPaymentPassFinish`、`addPaymentPassGetCertificateData`、`addPhoneCalendar`、`addPhoneContact`、`addPhoneRepeatCalendar`、`addVideoToFavorites`、`authorizeForMiniProgram`、`authPrivateMessage`、`bindEmployeeRelation`、`canAddSecureElementPass` 的显式映射与 synthetic no-op shim，并同步更新单元测试、类型文档与兼容性报告，进一步降低 fallback 数量。

## 0.1.1

### Patch Changes

- 🐛 **feat: 增强支付宝平台高频 API 的微信语义映射。** [`29e5f50`](https://github.com/weapp-vite/weapp-vite/commit/29e5f5034583c97368a1d4e73b128930d6d0f416) by @sonofmagic
  - 在 `alipay` 平台下，新增 `showToast`、`showLoading`、`showActionSheet`、`showModal`、`chooseImage`、`saveFile` 的参数与返回值映射。
  - 保持以微信 API 语义为基底（如 `itemList/tapIndex`、`confirmText/cancelText`、`tempFilePath/tempFilePaths`）。
  - 继续支持剪贴板 API 映射，减少跨平台业务代码分支判断。

## 0.1.0

### Minor Changes

- ✨ **新增跨平台 API 代理，默认导出 `wpi`，支持 Promise 与回调两种调用风格，并兼容多小程序平台。** [`caa9ca5`](https://github.com/weapp-vite/weapp-vite/commit/caa9ca54f2453357a56cf2a433404498bacbd206) by @sonofmagic

### Patch Changes

- 🐛 **完善微信小程序 API 的类型提示与 Promise 风格推导，并补充 tsd 类型测试覆盖。** [`a70029a`](https://github.com/weapp-vite/weapp-vite/commit/a70029a72d7e60b715faee5b4601591b012b4b43) by @sonofmagic

## 0.0.1

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic
