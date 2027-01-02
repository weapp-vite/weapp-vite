# weapp-ide-cli

## 6.4.13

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
  - @weapp-core/logger@3.2.13
  - @weapp-core/shared@3.6.5
  - @weapp-vite/devtools-runtime@0.7.13
  - @weapp-vite/miniprogram-automator@1.6.2

## 6.4.12

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- Updated dependencies:
  - @weapp-core/logger@3.2.12
  - @weapp-core/shared@3.6.4
  - @weapp-vite/devtools-runtime@0.7.12
  - @weapp-vite/miniprogram-automator@1.6.1

## 6.4.11

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

- fix(mcp): 补全工具注解、输出契约、截图图像块与资源错误协议

  - 为 `@weapp-vite/mcp` 与 `weapp-ide-cli` 注册的全部 MCP 工具补全 `annotations`（`readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`）与宽松 `outputSchema`
  - 任意 `wx`、页面及组件方法调用和项目验收命令声明外部访问能力，截图及对比工具声明覆盖已有输出文件的风险
  - `weapp_devtools_capture` 返回标准 `image` 内容块与元数据文本摘要，同时保留原有 `structuredContent.result` 兼容结构
  - `source-template` 资源模板读取失败时改为抛出标准 MCP 协议错误，不再返回普通错误文本
  - `wv mcp init claude-code` 命令型配置显式补齐 `type: "stdio"`
  - 修复 Stable 2.02.2612010 搭配基础库 3.18.3 时组件方法调用丢失实例上下文的问题

- Updated dependencies:
  - @weapp-core/logger@3.2.11
  - @weapp-core/shared@3.6.3
  - @weapp-vite/devtools-runtime@0.7.11
  - @weapp-vite/miniprogram-automator@1.6.0

## 6.4.10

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

- fix(ide): 默认 automator 端口冲突时回退到可用端口

- Updated dependencies:
  - @weapp-core/logger@3.2.10
  - @weapp-core/shared@3.6.2
  - @weapp-vite/devtools-runtime@0.7.10
  - @weapp-vite/miniprogram-automator@1.5.10

## 6.4.9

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

- fix(weapp-ide-cli): 补全 Windows 宿主本地化进程名并统一归属判断

  Windows 宿主身份检查原先只匹配英文旧进程名，会漏检本地化的 `微信开发者工具.exe`，使共享宿主可被隐式接管。现将进程清单统一覆盖英文旧名与本地化名称，宿主归属判断收敛为单一实现。

- Updated dependencies:
  - @weapp-core/logger@3.2.9
  - @weapp-core/shared@3.6.1
  - @weapp-vite/devtools-runtime@0.7.9
  - @weapp-vite/miniprogram-automator@1.5.9

## 6.4.8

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

- fix(weapp-ide-cli): Windows 上扫描安装根时，受 ACL 保护的目录（如系统应用目录）会让候选发现整体失败并返回 `EPERM: operation not permitted, scandir`，未使用管理员权限的本机与 CI runner 无法完成真实 IDE 前置检查。目录列举现在只把缺失、类型不符和权限拒绝视为“该目录不可扫描”并跳过，显式登记或显式传入的 CLI 仍按原有错误完整上报；非预期的扫描异常继续抛出，不会被吞掉。

- fix(weapp-ide-cli): 非 macOS 回退窗口关闭证据时按完整项目路径和受管会话启动时间定位 MAIN 日志，避免误选历史会话并修复 Windows 日志累积后的清理歧义。

- fix(weapp-ide-cli): 扫描微信开发者工具安装目录时忽略无权限的受保护目录，修复 Windows 上因 `Program Files\WindowsApps` 返回 EPERM 导致安装发现与 IDE 自动化整体失败的问题。

- Updated dependencies:
  - @weapp-core/logger@3.2.8
  - @weapp-core/shared@3.6.0
  - @weapp-vite/devtools-runtime@0.7.8
  - @weapp-vite/miniprogram-automator@1.5.8

## 6.4.7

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

- fix(weapp-ide-cli): 修复日志桥连接陈旧会话、接管手工窗口和冷启动端口竞态。

- Updated dependencies:
  - @weapp-core/logger@3.2.7
  - @weapp-core/shared@3.5.3
  - @weapp-vite/devtools-runtime@0.7.7
  - @weapp-vite/miniprogram-automator@1.5.7

## 6.4.6

### Patch Changes

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

- fix(weapp-ide-cli): 修复微信开发者工具冷启动后受管项目导入可能挂起的问题。

  受管启动由同一安装的官方 `agent start` 加载项目并确认窗口。移除启动前重复的项目列表导入，避免等待无响应的导入回执。

- fix(weapp-vite): 修复独立输出目录的 npm 落位与构建钩子时序，并提前诊断 automator 项目配置。

  生产应用的 npm 文件随 bundler 一同输出，支持在 writeBundle 与 closeBundle 中观察最终文件，避免并行拷贝覆盖后处理。原输出树内的相对 npm 映射跟随 outDir，外部映射保持固定。automator 与 acceptance 在缺少或损坏 project.config.json 时提供可操作的项目根配置指引。

- Updated dependencies:
  - @weapp-core/logger@3.2.6
  - @weapp-core/shared@3.5.2
  - @weapp-vite/devtools-runtime@0.7.6
  - @weapp-vite/miniprogram-automator@1.5.6

## 6.4.5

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
  - @weapp-core/logger@3.2.5
  - @weapp-core/shared@3.5.1
  - @weapp-vite/devtools-runtime@0.7.5
  - @weapp-vite/miniprogram-automator@1.5.5

## 6.4.4

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- fix(weapp-ide-cli): 为交互式终端中的配置文件和 CLI 路径提示添加超链接，显示文字保留原始路径，文件地址及特殊字符编码隐藏在链接目标中。在支持 OSC 8 的 macOS Terminal 中可按 Command 双击打开对应文件，重定向日志与配置数据不添加超链接控制序列。

- Updated dependencies:
  - @weapp-core/logger@3.2.4
  - @weapp-core/shared@3.5.0
  - @weapp-vite/devtools-runtime@0.7.4
  - @weapp-vite/miniprogram-automator@1.5.4

## 6.4.3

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
  - @weapp-core/logger@3.2.3
  - @weapp-core/shared@3.4.3
  - @weapp-vite/devtools-runtime@0.7.3
  - @weapp-vite/miniprogram-automator@1.5.3

## 6.4.2

### Patch Changes

- fix(weapp-ide-cli): 让受管项目日志读取支持取消信号，取消后停止遍历后续记录和子日志，保留原有作用域与身份校验。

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
  - @weapp-core/logger@3.2.2
  - @weapp-core/shared@3.4.2
  - @weapp-vite/devtools-runtime@0.7.2
  - @weapp-vite/miniprogram-automator@1.5.2

## 6.4.1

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

- fix(weapp-ide-cli): 为已停止任务提供显式同路径安装替换恢复，保留原目标、失败及两轮退出证据；默认继续拒绝安装身份漂移，并核验全部登记宿主已退出。

- Updated dependencies:
  - @weapp-core/logger@3.2.1
  - @weapp-core/shared@3.4.1
  - @weapp-vite/devtools-runtime@0.7.1
  - @weapp-vite/miniprogram-automator@1.5.1

## 6.4.0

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

- fix(ide): 改善命令退出和受管进程清理。

  微信 CLI 操作结束后不再暂停非交互输入流，开发命令能够正常收到管道 EOF 并完成退出清理。

  修复 macOS 将已退出的僵尸子进程误报为无法核验、导致清理失败的问题；存活进程或身份无法确认的进程仍会保留并报告。

  减少清理前资源扫描的重复磁盘读取，清理范围仍限于当前任务拥有的资源；发现身份变化时停止处理，避免影响其他任务。

  IDE 退出核验在固定时间预算内检查完整进程清单，不再因其他程序的短时进程活动过早失败；身份未知或所选安装仍有存活进程时，不会释放资源。

- Updated dependencies:
  - @weapp-core/logger@3.2.0
  - @weapp-core/shared@3.4.0
  - @weapp-vite/devtools-runtime@0.7.0
  - @weapp-vite/miniprogram-automator@1.5.0

## 6.3.0

### Minor Changes

- feat(weapp-ide-cli): 支持微信开发者工具 Stable、RC 与 nightly 多安装发现、登记和统一选择，默认使用本机最新 Stable，并提供串行多版本 E2E 矩阵与实际运行版本报告。矩阵采用非交互模式，将登录失效记录为需要重新登录并继续其他版本，允许单账号按需切换和补测。

### Patch Changes

- feat(automator): 完整吸收官方 miniprogram-automator 0.13.0 的公开协议、CDP、触摸字段和诊断能力。新增 `MiniProgram.send()`、共享连接的 `CDP()` 及可取消事件订阅；`changedTouches` 优先于保留的弃用别名 `changeTouches`，启动失败附带脱敏、有界的 CLI 输出。

  `Transport.close()`、`Connection.dispose()`、`MiniProgram.disconnect()` 与共享会话释放方法的返回值改为 `Promise<void>`，调用方应使用 `await` 确认关闭完成。断开立即拒绝未决 RPC，避免上游清理回归；并发清理共享结果，超时或释放失败保留资源归属及重试机会，同时保留业务错误与清理错误。

  headless 同步触摸传递、异步断开和已有真实语义的五个公开协议，CDP 与其他协议明确报告 `HEADLESS_PROTOCOL_UNSUPPORTED`。同步 IDE CLI、MCP、日志、doctor 与重连的等待边界及迁移文档。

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

- fix(weapp-ide-cli): 修复 macOS 安装退出核验重复解析进程映像路径导致无关受保护目录阻塞清理的问题，并避免已删除映像的路径被替换后误判归属。保留进程身份、端口和任务资源登记的校验。

  在 `lsof` 解析边界还原中文和字面反斜杠路径，拒绝歧义控制表示、无效编码及截断清单；Unix 安装根不再把字面反斜杠改成目录分隔符。保留采样失败后独立确认进程消失及 PID 复用的检查，移除按当前磁盘文件集合重新判定运行中映像归属的分支。

- fix: 修复官方 CLI 通用 code 10（例如项目路径不存在）被误判为登录失效的问题，统一 CLI 与 automator 的登录分类，并保留明确登录错误的重试与退出行为。

- fix(ide): 重连和释放受管项目时直接重读已固定安装的本地身份，避免官网版本查询的网络故障阻断本地校验和资源清理；严格选版入口继续核验官方版本，并拒绝活动会话中的安装元数据漂移。

- fix(weapp-ide-cli): 修复非交互开发命令关闭日志转发后仍保留空闲自动化连接的问题，使开发进程能正常退出，同时保留其他会话正在使用的连接。

- fix: 修复 Linux 进程在身份检查期间退出时 ESRCH 错误中断受管资源清理的问题，保留其他读取错误和启动身份校验。

- fix(weapp-ide-cli): 修复受管 automator 插件快照在窗口预算前覆盖共享目录、断开后失去清理归属的问题。快照改为绑定当前任务 journal 的独立目录，原生窗口与端口确认释放后才精确回收；未知启动回执、借用窗口和删除失败保留证据并阻止下一任务。

- fix(weapp-ide-cli): 修复 macOS 开发者工具退出核验被其他应用的受保护映射文件阻断的问题。使用系统提供的运行中映像路径区分所选安装与其他文件，不重复访问每个映像的当前磁盘路径；继续拒绝身份不明、输出不完整及仍在运行的安装映像。

  映像采样失败时独立复核进程是否已退出，避免短命进程在核验期间消失导致误报；PID 被复用或清单不可读取时仍拒绝推断退出。

- fix: 修复 macOS 进程标题变更被误判为可执行文件身份漂移的问题，批量读取内核路径并核对前后启动时间，在原有总时限内保留严格的进程归属检查。

- fix(weapp-ide-cli): 将 Windows 进程身份查询的默认总预算调整为 30 秒，涵盖 PowerShell 冷启动和内核或 CIM 初始化，避免在查询脚本尚未开始执行时误报失败。调用方指定的更短预算和取消信号继续优先，查询超时或身份不完整时仍拒绝清理资源。

- Updated dependencies:
  - @weapp-core/logger@3.1.10
  - @weapp-core/shared@3.3.0
  - @weapp-vite/devtools-runtime@0.6.0
  - @weapp-vite/miniprogram-automator@1.4.0

## 6.2.0

### Minor Changes

- fix(devtools): 统一微信开发者工具安装、连接、受管窗口和机器租约的所有权，避免连续验证残留窗口或误清理用户项目。

  - 显式 CLI 选择贯穿安装、HTTP 端口、会话与恢复；同机跨工作区互斥，保留登录数据和其他安装连接。命名会话动态端口可正确重连，关闭保留项目路径与 CLI 参数，验收可等待宿主编译完成。
  - 启动、连接、版本/App ready、登录提示及有限重试共享总截止时间和取消信号，隔离迟到结果，移除就绪后固定等待；只释放本次持有的连接、CLI 子进程和端口。
  - 通过官方回执区分新建/复用窗口，journal 独立核验所有权并覆盖断连、失败及工作进程退出。默认整个受管任务及子任务最多一个窗口，双项目场景可明确申请两个；同一项目只能连接已登记端点，归属未确认或超额时停止后续启动。
  - 启动与关闭共用作用域门禁及登记锁，子作用域登记 borrower；中断后先核验子任务停止再回收，清理未完成继续阻断下一轮。原子租约变更保留等待预算，防止旧 owner 查询期间误删新锁。
  - 窗口销毁证据绑定已核验主进程及完整日志设备号/inode，支持 BACKEND 开头、日志轮换和同主进程多份有效日志。固定流内核对关闭及双销毁事件、窗口/WebContents/端口释放，拒绝不安全大小或游标及其他日志冲突，不因辅助日志新增而重复关窗。
  - 显式恢复核对原租约、封存 scope、精确 cleanup 绑定及已停止后代；安装退出恢复在原任务停止、安装身份一致、全部所选安装进程和登记端口消失后，可终结未知启动资源及失败关窗记录。普通未知归属仍拒绝清理，失败保留首错、销毁证据和阻塞。
  - 恢复操作只在原始 scope 和完整接管快照一致的回调中授权；等待在途领域操作结束，回调后不延长授权。Windows guard 的 EPERM 沿原预算重试，不删除其他持有者的锁。
  - Windows 身份查询保留有界首次 PowerShell/CIM 初始化预算、取消和严格比较，不永久缓存查询失败；journal 当前 writer 使用 Process API 与严格 UTF-8 文本，保留既有启动时间和十秒预算，支持中文安装路径。
  - 打开、重连和截图恢复仅重试目标连接；显式关闭失败不扩大到应用退出或按进程匹配清理。受管 automator 延迟加载，配置、恢复诊断走 stderr，保持 JSON stdout 可解析。

### Patch Changes

- fix(acceptance): 修复 Doctor 会话清理、HMR profile 交接与测试产物缓存的归属和失效边界。

  - Doctor 分阶段保存宿主事实及脱敏清理证据，共享总预算；工具信息失败仍保留已连接事实，释放本次连接而不误删持久化会话。原生 CLI 登录查询仅显式启用，只采信布尔结果，超时或无效响应保持未知。
  - 拓扑替换独立移交原始计时与时钟，仅在完整产物发布后结算；保留重启失败、交接失效和关闭诊断。畸形枚举记录被跳过而不影响后续合法样本，异步写入使用已固定快照。
  - profile 监听只排除实际启用的输出文件，避免失败重建自触发；关闭 profile 时同名用户文件及相邻源码仍可触发更新。
  - 测试产物按进程、配置和 generation 隔离，基于源码、配置依赖和产物内容验证缓存，避免旧结果复用或覆盖在用产物；内容摘要去重重复通知，保留显式重建、构建中再编辑、合并更新、可等待关闭及过期缓存失败隔离。

- fix(mpcore): 对齐 mpcore Node/浏览器模拟器的原生生命周期、插槽和导航行为，并完善独立测试产物及会话释放。

  - Component 页面同时声明顶层生命周期和 pageLifetimes 时不再重复回调；双向派发页面事件。`navigateTo` 的 success/complete 等待目标 ready 与渲染提交后执行。
  - 插槽投影保留事件，attached 同步事件沿承载者传播；`selectOwnerComponent()` 遵循 `wx://component-export`，测试桥仍可访问原始实例。
  - 声明生命周期独立于可见投影：初始关闭的默认/具名插槽仍创建有效子组件，关闭不卸载、删除声明才释放；转发复用声明，循环按宿主归一化的有效 key 保持实例身份并无损编码 UTF-16 地址。
  - 对齐私有模板构造、created、初始 observer 和 attached 的顺序；隐藏声明可查询但不进入组合可见树或被就绪探针误报为正尺寸节点。
  - 挂载期间父级写入、条件插入与 observer 重入会同步最新有效属性，避免旧遍历覆盖兄弟节点。created 中 setData 后仍保留私有子树构造/属性交付边界；卸载写入不引发重入循环，事务刷新改为迭代避免兄弟 attached 写入累积调用栈。
  - WXML 插值前移除标签间静态换行缩进，保留绑定表达式生成的显式空格，Node/browser 行为一致。
  - headless 会话提供同步幂等 `disconnect()`，释放所属 runtime，包括启动取消后迟到的资源，保留其他项目；外部 automator bridge 登记会话供 CLI 安全复用。

- perf(runtime): 按实际启用能力延迟加载可选插件与 Node 运行时，降低普通 CLI 和小程序构建的启动开销。

  - 仅在实际启用时加载 Web、Tailwind、高级路径、Dashboard、MCP 与 automator 依赖；保留同步配置 API、公开导出和包含延迟初始化的总超时预算，MCP 默认配置统一到共享常量。

- chore(deps): 合并本轮 catalog、生产依赖和构建工具链升级，联动所有受影响可发布包及脚手架，保持现有公开 peer 范围和各包声明的最低运行环境。

  - 同步 Vite、Rolldown、Babel、Oxc、Devframe、Sass、Tailwind 引擎、AI/MCP SDK、CLI 依赖及工作区锁文件；脚手架模板 catalog、React SWC 和生成 AI 指引随构建基线更新。
  - Rust Oxc/N-API 适配新版解析结果与箭头函数 AST，保留批量分析、嵌套函数边界及可选 native 回退。
  - 对齐 React 19.3 / reconciler 0.34 所需异步提交 hook，修复 `startTransition` 因缺失宿主方法而失败。
  - 适配新版 Vite 样式客户端，防止 DOM 客户端进入小程序 stateful HMR 产物；迁移 Vite/Rolldown 生命周期补丁并接入上游 macOS 原生 watch 修复，减少连续保存和拓扑更新丢失事件。
  - 适配上游 stateful ESM 图及内联 helper，在原生输出 hook 保留宿主 CommonJS 格式、sourcemap 和完整 runtime 契约。
  - 更新 uview-plus 与兼容矩阵，保留 `u-flex` / `up-flex` 自动导入、组件交互及 `u-video` 覆盖；条码 nextTick 补丁因上游已修复而移除。
  - 更新 repoctl 并移除上游已实现的发布补丁，保留 catalog 消费者、共享 constants 依赖和固定版本组的联动发布。

- Updated dependencies:
  - @weapp-core/logger@3.1.9
  - @weapp-core/shared@3.2.8
  - @weapp-vite/devtools-runtime@0.5.0
  - @weapp-vite/miniprogram-automator@1.3.0

## 6.1.9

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
  - @weapp-core/logger@3.1.8
  - @weapp-core/shared@3.2.7
  - @weapp-vite/devtools-runtime@0.4.24
  - @weapp-vite/miniprogram-automator@1.2.23

## 6.1.8

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- Updated dependencies:
  - @weapp-core/logger@3.1.7
  - @weapp-core/shared@3.2.6
  - @weapp-vite/devtools-runtime@0.4.23
  - @weapp-vite/miniprogram-automator@1.2.22

## 6.1.7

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
  - @weapp-core/logger@3.1.6
  - @weapp-core/shared@3.2.5
  - @weapp-vite/devtools-runtime@0.4.22
  - @weapp-vite/miniprogram-automator@1.2.21

## 6.1.6

### Patch Changes

- 升级 weapp-tailwindcss 至 5.5.6，同步工作区默认依赖、固定版本回归环境及脚手架模板映射，使新建项目与仓库验证使用一致的 Tailwind 集成版本。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, eslint, lru-cache。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - weapp-vite：dependencies.@babel/preset-env
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 检测微信开发者工具服务端口时，在同等有效的实例配置中优先使用最近写入的配置，避免多版本安装残留的旧端口导致 IDE 命令连接失败。

- Updated dependencies:
  - @weapp-core/logger@3.1.5
  - @weapp-core/shared@3.2.4
  - @weapp-vite/devtools-runtime@0.4.21
  - @weapp-vite/miniprogram-automator@1.2.20

## 6.1.5

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- 修复开发态日志桥将微信开发者工具启动超时截断为连接探针超时的问题，保留调用方的启动预算，避免启动中断后重试导致自动化端口冲突。

- Updated dependencies:
  - @weapp-core/logger@3.1.4
  - @weapp-core/shared@3.2.3
  - @weapp-vite/devtools-runtime@0.4.20
  - @weapp-vite/miniprogram-automator@1.2.19

## 6.1.4

### Patch Changes

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- Updated dependencies:
  - @weapp-core/logger@3.1.3
  - @weapp-core/shared@3.2.2
  - @weapp-vite/devtools-runtime@0.4.19
  - @weapp-vite/miniprogram-automator@1.2.18

## 6.1.3

### Patch Changes

- 修复后台控制台桥接在 DevTools 尚未就绪时反复输出终局连接错误的问题。连接探针保留调试诊断，启动失败仍正常上报，交互命令的错误提示保持完整。

- 修复首次打开微信开发者工具项目前预建不完整信任记录的问题。仅更新 IDE 已完成导入的项目缓存，保留项目能力配置，避免缺失 `attr.setting` 导致编译失败和自动化连接超时。

- 修复微信开发者工具已登录时 `open` 被误判为登录失效的问题：已知项目路径时优先通过 HTTP `/open` 打开，HTTP 服务不可用时回退官方 CLI。

- 为开发者工具 HTTP 命令和 engine build 增加可选 AbortSignal，取消时停止请求、轮询等待和 CLI 回退，取消或超时终止 CLI 时同步清理其子进程树，等待正在执行的请求或子进程结束后返回，并保留原始取消原因以便调用方准确处理超时与重试。

- Updated dependencies:
  - @weapp-core/logger@3.1.2
  - @weapp-vite/devtools-runtime@0.4.18
  - @weapp-vite/miniprogram-automator@1.2.17

## 6.1.2

### Patch Changes

- Updated dependencies:
  - @weapp-core/shared@3.2.1

## 6.1.1

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：happy-dom, tsx, uview-plus, weapp-tailwindcss, zod。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

## 6.1.0

### Minor Changes

- 将 MCP 服务端升级至 TypeScript SDK v2 并显式支持 2026-07-28 协议；stdio 与 HTTP 保持旧客户端兼容，HTTP 增加 Host/Origin 防护，并新增 XPath 元素查询工具。

### Patch Changes

- Updated dependencies:
  - @weapp-vite/devtools-runtime@0.4.17
  - @weapp-vite/miniprogram-automator@1.2.16

## 6.0.8

### Patch Changes

- 修复 `dev -o` 通过官方 CLI 打开项目后未启动项目稳定 automator 端口，以及 automator 启动耗尽超时预算后重复等待的问题，确保控制台转发、截图、MCP 与 IDE 自动化能够及时恢复并连接当前项目，同时保留打开前仅复用已有会话的行为。

- Updated dependencies:
  - @weapp-core/shared@3.2.0
  - @weapp-vite/devtools-runtime@0.4.16
  - @weapp-vite/miniprogram-automator@1.2.15

## 6.0.7

### Patch Changes

- Updated dependencies:
  - @weapp-vite/devtools-runtime@0.4.15
  - @weapp-vite/miniprogram-automator@1.2.14

## 6.0.6

### Patch Changes

- 🐛 **修复插件模板在微信开发者工具自动化打开时被错误按小程序模式校验的问题，保留插件项目的 `compileType: "plugin"` 与 `version: "dev"` 开发配置；同时增强已打开 automator 会话的就绪检查、缺失 SDKVersion 兼容和 IDE E2E 分层入口，使 `e2e:ide:full` 默认执行核心高信号套件，完整逐文件回归保留在 `e2e:ide:full:exhaustive`。** [#802](https://github.com/weapp-vite/weapp-vite/pull/802) by @sonofmagic

- 🐛 **统一微信开发者工具的 CLI-first 打开流程，默认先打开项目再连接 automator，避免部分 DevTools 版本在自动化启动阶段反复回退。新增 `wv ide doctor` 诊断 CLI、服务端口、登录、项目会话和 DevTools 能力，并改进开发快捷键重复操作提示。** [#807](https://github.com/weapp-vite/weapp-vite/pull/807) by @sonofmagic
- 📦 **Dependencies** [`dcee1d2`](https://github.com/weapp-vite/weapp-vite/commit/dcee1d2c7efe5dca0ff3751c4c9d4f5ea83a4e89)
  → `@weapp-vite/miniprogram-automator@1.2.13`, `@weapp-core/shared@3.1.1`, `@weapp-vite/devtools-runtime@0.4.14`

## 6.0.5

### Patch Changes

- 🐛 **修复 JSX/TSX 动态属性表达式中的字符串引号导致生成的 WXML 无法编译、dynamic island 模板自递归被微信运行时截断、模拟器未展开 WXML template 调用，以及 `weapp-ide-cli --help` 被错误透传到微信 CLI 的问题。** [`952d280`](https://github.com/weapp-vite/weapp-vite/commit/952d2801c97c962448348acd92b8a57ecd151662) by @sonofmagic

## 6.0.4

### Patch Changes

- 📦 **Dependencies** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de)
  → `@weapp-vite/miniprogram-automator@1.2.12`, `@weapp-vite/devtools-runtime@0.4.13`

## 6.0.3

### Patch Changes

- 📦 **Dependencies** [`b055929`](https://github.com/weapp-vite/weapp-vite/commit/b055929f8c18a2a9be800eff88f8f7806a9a4f46)
  → `@weapp-vite/miniprogram-automator@1.2.11`, `@weapp-vite/devtools-runtime@0.4.12`

## 6.0.2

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
  → `@weapp-vite/miniprogram-automator@1.2.10`, `@weapp-vite/devtools-runtime@0.4.11`

## 6.0.1

### Patch Changes

- 🐛 **修复真实微信开发者工具自动化中的会话复用、页面重启、日志收集与截图清理稳定性问题，避免 `forwardConsole` 重复连接现有会话，并降低完整 IDE E2E 在组件库和 GitHub issue 回归场景中的重复启动成本。** [#770](https://github.com/weapp-vite/weapp-vite/pull/770) by @sonofmagic
- 📦 **Dependencies** [`aceaafa`](https://github.com/weapp-vite/weapp-vite/commit/aceaafaadb179498a56261721ce4db9bcbee1d0c)
  → `@weapp-vite/miniprogram-automator@1.2.9`, `@weapp-core/shared@3.1.0`, `@weapp-vite/devtools-runtime@0.4.10`

## 6.0.0

### Major Changes

- 🚀 **升级 execa 10，并将最低 Node.js 版本提升至 22。** [`4d87781`](https://github.com/weapp-vite/weapp-vite/commit/4d877818a53f168725e25eeaed5e4bc0accfc630) by @sonofmagic

### Patch Changes

- 📦 **Dependencies** [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b)
  → `@weapp-vite/miniprogram-automator@1.2.8`, `@weapp-core/shared@3.0.6`, `@weapp-vite/devtools-runtime@0.4.9`

## 5.4.12

### Patch Changes

- 📦 **Dependencies** [`7caa834`](https://github.com/weapp-vite/weapp-vite/commit/7caa8345cfc208b9a1321cba6d7cf4b7965a9221)
  → `@weapp-vite/miniprogram-automator@1.2.7`, `@weapp-vite/devtools-runtime@0.4.8`

## 5.4.11

### Patch Changes

- 🐛 **增强微信开发者工具真实运行时与自动化链路稳定性。新版 DevTools 中 Page 域 RPC 超时后，页面查询、数据读取、setData 和页面方法调用会降级到 App-Service route 查询，避免自动化探针长期卡住；同时完善真实 DOM 与运行时状态验收，降低 request globals 场景的 setData 传输体积，并保持 native 加速能力缺失时的回退路径。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- 🐛 **修复微信开发者工具真实运行时中的插件页面识别、插件路由跳转、选择器查询、WXML 读取与页面栈切换稳定性，并确保 Wevu 组件注册在默认导出前完成。IDE 自动化现在会对受限协议提供明确的降级证据，同时保留真实路由、DOM 状态和构建产物验收。** [`99a816a`](https://github.com/weapp-vite/weapp-vite/commit/99a816ab79b0d93aed711a5b54f4ae4b0a4a86e3) by @sonofmagic
- 📦 **Dependencies** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc)
  → `@weapp-vite/miniprogram-automator@1.2.6`, `@weapp-vite/devtools-runtime@0.4.7`

## 5.4.10

### Patch Changes

- 🐛 **修复开发态长截图在复杂页面上依赖 `Page.getWindowProperties` 容易超时的问题，并让 `wv dev -o` 的 `s` 截图热键保持默认整页长截图，同时避免截图期间的日志桥 automator 会话干扰截图协议。** [`1806559`](https://github.com/weapp-vite/weapp-vite/commit/1806559c3d461b9bccca25dfdbde316a08f6ef50) by @sonofmagic

- 🐛 **修复整页长截图拼接时滚动内容和底部固定区域重复出现的问题。** [`2cfe961`](https://github.com/weapp-vite/weapp-vite/commit/2cfe961a4d74c1bf7b82934f09e14b9025a17ad0) by @sonofmagic

- 🐛 **修复微信开发者工具长截图在部分版本中触发 `__inspectee__ is not defined` 时直接失败的问题。现在长截图读取滚动指标遇到该兼容错误时会降级为当前视口截图，保证 `wv screenshot --full-page` 和 dev 快捷键截图仍能输出图片。** [`6019f7b`](https://github.com/weapp-vite/weapp-vite/commit/6019f7b46e5093b2d49be396e644a08e2fbb4391) by @sonofmagic

## 5.4.9

### Patch Changes

- 📦 **Dependencies** [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  → `@weapp-core/shared@3.0.5`

## 5.4.8

### Patch Changes

- 🐛 **修复 `dev -o` / `dev:open` 场景下 forwardConsole 可能显示已连接但无法持续收到微信开发者工具控制台日志的问题。现在日志桥会优先绑定项目专属 automator 会话，并在普通 open 回退场景下自动连接已打开的开发者工具会话，同时保持日志订阅可用，避免打开或编译后的页面上下文刷新导致终端不再收到小程序日志。** [`3a549d7`](https://github.com/weapp-vite/weapp-vite/commit/3a549d758d7493d59e1395a6dc59b3c5dab82423) by @sonofmagic
  - 同时调整微信开发者工具打开后的项目稳定流程，默认不再调用 DevTools `/v2/resetfileutils`，避免每次打开项目时触发 `wx.saveFile` / `wx.removeSavedFile` 废弃 API 警告；如确需恢复旧的 fileutils 重置行为，可通过 `WEAPP_VITE_RESET_IDE_FILEUTILS=1` 显式开启。

- 🐛 **修复 `wv dev -o` 打开微信开发者工具后没有稳定接入 `forwardConsole` 的问题，避免日志桥接在自动化会话未就绪时二次拉起开发者工具，并优化小程序日志的终端颜色展示。** [`cd13a17`](https://github.com/weapp-vite/weapp-vite/commit/cd13a176f129a82cf6e4b58a5ba7449d77bd2175) by @sonofmagic
- 📦 **Dependencies** [`cd13a17`](https://github.com/weapp-vite/weapp-vite/commit/cd13a176f129a82cf6e4b58a5ba7449d77bd2175)
  → `@weapp-vite/devtools-runtime@0.4.6`, `@weapp-vite/miniprogram-automator@1.2.5`

## 5.4.7

### Patch Changes

- 🐛 **增强 DevTools 截图链路的超时与可恢复失败重试能力，避免 IDE 自动化、MCP runtime 截图和 `weapp-ide-cli screenshot` 在 `App.captureScreenshot` 暂时无响应或返回截图失败时直接中断。** [`1e8dc3d`](https://github.com/weapp-vite/weapp-vite/commit/1e8dc3d5dfa0cbbb409b304c2dc3ebac97b7443b) by @sonofmagic
- 📦 **Dependencies** [`1e8dc3d`](https://github.com/weapp-vite/weapp-vite/commit/1e8dc3d5dfa0cbbb409b304c2dc3ebac97b7443b)
  → `@weapp-vite/miniprogram-automator@1.2.4`, `@weapp-vite/devtools-runtime@0.4.5`

## 5.4.6

### Patch Changes

- 🐛 **修复 `wv open` 默认通过微信开发者工具 automator 临时包装项目打开的问题，并避免 `wv open` / `wv dev -o` 在官方 CLI 打开项目成功后继续通过 DevTools HTTP `/open` 二次打开项目。同时会从官方 CLI 本次输出中捕获真实服务端口，避免后续 fileutils 与 engine build 刷新误连旧端口。** [`8a75b6e`](https://github.com/weapp-vite/weapp-vite/commit/8a75b6e86990a76449e17cb02365b95ed1b4d967) by @sonofmagic

## 5.4.5

### Patch Changes

- 🐛 **修复 `wv dev -o` 打开微信开发者工具时频繁提示不支持自动 engine build 刷新的问题。现在 HTTP engine build 接口不可用时会回退到官方 CLI 刷新项目，减少启动 warning 并避免模拟器继续读取旧状态。** [`c3cfed8`](https://github.com/weapp-vite/weapp-vite/commit/c3cfed863ba555c8b1a8a038de7c8325a64f7e07) by @sonofmagic
- 📦 **Dependencies** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d)
  → `@weapp-vite/miniprogram-automator@1.2.3`, `@weapp-vite/devtools-runtime@0.4.4`

## 5.4.4

### Patch Changes

- 🐛 **修复 `weapp-vite dev -o` 通过 automator 打开带 `miniprogramRoot` 项目时可能切到临时哈希目录的问题。开发模式现在直接打开真实项目目录，打开后的 HTTP 编译刷新失败时也不会回退到会创建临时 wrapper 的 automator 编译；开发态 `s` 截图热键会保留真实项目根，避免微信开发者工具监听临时拷贝导致后续热更新失效。** [`9799aa2`](https://github.com/weapp-vite/weapp-vite/commit/9799aa221f999a1dbd28ab95b21723336e8de680) by @sonofmagic

- 🐛 **修复多个 TailwindCSS 模板同时执行 `pnpm dev:open` 时，截图、MCP 与其他微信开发者工具联动可能连接到默认全局 automator 端口或其他项目窗口的问题。开发态普通 open 后会为真实项目根目录准备独立的默认 automator 会话，MCP runtime 默认保留真实项目根目录，确保多开场景下各模板的热更新、截图和运行时调试都绑定到自己的项目。** [`16150fa`](https://github.com/weapp-vite/weapp-vite/commit/16150fa2039be50c0cd124688bdc43266181800d) by @sonofmagic

- 🐛 **修复多个模板或项目同时/顺序运行 `weapp-vite dev -o` 时，微信开发者工具 automator 默认端口可能复用旧项目窗口的问题。`dev:open` 现在会为每个真实项目派生稳定的 automator 端口，并将截图、MCP 与会话重建路径绑定到对应项目，避免热更新、截图或 MCP 误连到其它模板。** [`2221135`](https://github.com/weapp-vite/weapp-vite/commit/2221135ba56eea877feee3480d6eacebcf5f4cb9) by @sonofmagic
- 📦 **Dependencies** [`9799aa2`](https://github.com/weapp-vite/weapp-vite/commit/9799aa221f999a1dbd28ab95b21723336e8de680)
  → `@weapp-vite/devtools-runtime@0.4.3`

## 5.4.3

### Patch Changes

- 🐛 **修复 wevu 在 performance 模式下 scoped slot 与默认 slot 首屏同步失败的问题，确保插槽 owner 与静态 slot 元数据在真实小程序运行时稳定传递，并避免 prop-backed 插槽组件触发运行时循环更新；同时增强微信开发者工具 IDE e2e 的模拟器启动失败恢复能力，在 DevTools 内部缓存状态损坏时自动清理并重试。Vue SFC 模板编译现在会将静态对象字面量 prop 直接输出为小程序 WXML 对象表达式，并且仅在全部 slot 元数据无条件、slot 名可作为普通标识符输出时静态内联 `vueSlots`，其他动态、条件、循环或非标识符 slot 名继续使用运行时绑定，避免微信 IDE 无法解析 computed object key。** [#669](https://github.com/weapp-vite/weapp-vite/pull/669) by @sonofmagic

- 🐛 **升级模板与初始化流程中的 weapp-tailwindcss 默认版本，并增强 weapp-ide-cli 在截图、审计和当前页面查询场景下的目录创建与超时提示，降低残留 DevTools 会话导致 IDE 自动化任务卡住时的排查成本。** [#671](https://github.com/weapp-vite/weapp-vite/pull/671) by @sonofmagic

## 5.4.2

### Patch Changes

- 📦 **Dependencies** [`90f71b0`](https://github.com/weapp-vite/weapp-vite/commit/90f71b013cd6314977d3054fedbbc043eb24dcfd)
  → `@weapp-vite/miniprogram-automator@1.2.2`, `@weapp-vite/devtools-runtime@0.4.2`

## 5.4.1

### Patch Changes

- 🐛 **修复 DevTools 自动化会话生命周期与截图恢复逻辑，为 wevu + Tailwind CSS + TDesign 模板补充稳定选择器，并把真实 IDE 打开、截图、DOM 操作与登录失效诊断流程纳入 e2e 覆盖。** [`574c130`](https://github.com/weapp-vite/weapp-vite/commit/574c130f8c18b40cb60af8c97e38cd2db46da1ad) by @sonofmagic

- 🐛 **修复微信开发者工具登录失效后 open 流程可能重复提示登录重试的问题，并让截图与 MCP/DOM 自动化连接在登录恢复后复用同一套重试流程。** [`56f4ecd`](https://github.com/weapp-vite/weapp-vite/commit/56f4ecd00bbfcebd3ad79958fd0e944c089d9b4d) by @sonofmagic
- 📦 **Dependencies** [`574c130`](https://github.com/weapp-vite/weapp-vite/commit/574c130f8c18b40cb60af8c97e38cd2db46da1ad)
  → `@weapp-vite/miniprogram-automator@1.2.1`, `@weapp-vite/devtools-runtime@0.4.1`

## 5.4.0

### Minor Changes

- ✨ **支持按端口或 sessionId 区分多个 DevTools automator 会话，并为自动启动流程增加并发安全的端口租约，避免多个自动化任务同时启动时争抢同一个 websocket 端口。** [#661](https://github.com/weapp-vite/weapp-vite/pull/661) by @sonofmagic

### Patch Changes

- 📦 **Dependencies** [`643c2fe`](https://github.com/weapp-vite/weapp-vite/commit/643c2fe8c0e64d3a817503d3080162b51c0d314a)
  → `@weapp-vite/miniprogram-automator@1.2.0`, `@weapp-vite/devtools-runtime@0.4.0`

## 5.3.3

### Patch Changes

- 🐛 **优化微信开发者工具缺少 engine build 接口时的错误处理，避免将 DevTools 返回的 HTML 404 原样暴露为构建失败，并在打开 IDE 时跳过不兼容的自动刷新步骤。** [#655](https://github.com/weapp-vite/weapp-vite/pull/655) by @sonofmagic

## 5.3.2

### Patch Changes

- 📦 **Dependencies** [`3eb68b6`](https://github.com/weapp-vite/weapp-vite/commit/3eb68b6e3d31ffc29c90c4c29a44ce0fc05fd1ea)
  → `@weapp-vite/miniprogram-automator@1.1.3`, `@weapp-vite/devtools-runtime@0.3.2`

## 5.3.1

### Patch Changes

- 📦 **Dependencies** [`28bade7`](https://github.com/weapp-vite/weapp-vite/commit/28bade743e164d87316fd8949d6c82fd3dda1e07)
  → `@weapp-vite/miniprogram-automator@1.1.2`, `@weapp-vite/devtools-runtime@0.3.1`

## 5.3.0

### Minor Changes

- ✨ **新增 `weapp mcp` 标准 MCP 入口，让 AI 客户端可以直接连接微信开发者工具 automator 会话，并调用页面读取、元素查询、点击输入、截图与基础宿主 API 工具完成小程序模拟器里的 E2E 验证。** [`f41e375`](https://github.com/weapp-vite/weapp-vite/commit/f41e37591bb104b03ae9e7d60ae4499e46ce37fb) by @sonofmagic
  - 同时将 DevTools MCP 的路径解析、结构化输出序列化和元素快照读取抽到 `@weapp-vite/devtools-runtime` 公共模块，供 `@weapp-vite/mcp` 与 `weapp-ide-cli` 复用，避免两套 MCP 入口重复维护基础运行时契约。

### Patch Changes

- 📦 **Dependencies** [`f41e375`](https://github.com/weapp-vite/weapp-vite/commit/f41e37591bb104b03ae9e7d60ae4499e46ce37fb)
  → `@weapp-vite/devtools-runtime@0.3.0`

## 5.2.11

### Patch Changes

- 🐛 **统一公开包的 workspace 内部依赖发布策略，改为发布时写入精确版本，并补充仓库守卫防止内部依赖再次回退到宽松 range。** [`56da329`](https://github.com/weapp-vite/weapp-vite/commit/56da329a2d6eb582323b7146b480f153f2183d2e) by @sonofmagic

## 5.2.10

### Patch Changes

- 📦 **Dependencies** [`4276782`](https://github.com/weapp-vite/weapp-vite/commit/4276782841181ef7b540be4eb5e722e979f4363f)
  → `@weapp-vite/miniprogram-automator@1.1.1`, `@weapp-vite/devtools-runtime@0.2.3`

## 5.2.9

### Patch Changes

- 📦 **Dependencies** [`f0d3142`](https://github.com/weapp-vite/weapp-vite/commit/f0d3142250ec0ac70329215009ef5f0cff144ad9)
  → `@weapp-vite/miniprogram-automator@1.1.0`, `@weapp-vite/devtools-runtime@0.2.2`

## 5.2.8

### Patch Changes

- 🐛 **让自动化 CLI 命令优先复用本地 DevTools runtime REST 服务，从而与 MCP、REST HTTP 共享同一个模拟器连接；服务不可用时仍回退到原有直连模式。** [`952e885`](https://github.com/weapp-vite/weapp-vite/commit/952e885042746bf1579eff111e651b68ea78a46f) by @sonofmagic
- 📦 **Dependencies** [`6e78d57`](https://github.com/weapp-vite/weapp-vite/commit/6e78d570d4dbf459397410e0c17f8ca2ebafe873)
  → `@weapp-vite/miniprogram-automator@1.0.5`, `@weapp-vite/devtools-runtime@0.2.1`

## 5.2.7

### Patch Changes

- 🐛 **为 MCP 服务新增微信开发者工具 runtime 工具集，并抽出共享 DevTools runtime 会话包，支持连接复用、页面跳转、截图、日志读取、页面数据、元素查询和组件交互等自动化能力。** [#527](https://github.com/weapp-vite/weapp-vite/pull/527) by @sonofmagic
- 📦 **Dependencies** [`a3451df`](https://github.com/weapp-vite/weapp-vite/commit/a3451df4f907a58d7ba1c7ebaa78bd215c017da4)
  → `@weapp-vite/devtools-runtime@0.2.0`

## 5.2.6

### Patch Changes

- 🐛 **修复 `weapp auto-preview -p` 在微信开发者工具不在前台时可能无法唤起小程序预览的问题。现在 `auto-preview` 会在执行前先按同一项目定位信息唤起开发者工具，再继续运行官方自动预览命令，提升后台场景下的预览启动稳定性。** [#506](https://github.com/weapp-vite/weapp-vite/pull/506) by @sonofmagic

- 🐛 **修复 ESM shared chunk 中 request runtime 安装代码覆盖第三方库同名局部变量的问题，并稳定微信开发者工具打开后的项目索引刷新流程。现在 request globals 共享安装阶段只同步运行时 actuals 与 `globalThis`，避免把 `Request`、`WebSocket` 等 Web API 绑定回写到 chunk 内部变量；同时 `wv open` / `wv dev --open` 会在打开后刷新项目、重置 fileutils 并在 HTTP engine build 端点缺失时回退到官方 CLI，减少模拟器首次启动时读取陈旧配置导致的 `subPackages` 异常。** [`471286e`](https://github.com/weapp-vite/weapp-vite/commit/471286ea43d918d07c0dd38058429987c0c335e1) by @sonofmagic

## 5.2.5

### Patch Changes

- 🐛 **继续增强微信开发者工具命令链路的稳定封装。`weapp-ide-cli` 新增了更完整的程序化命令层与顶层 helper 分发，覆盖 `open`、`login`、`preview`、`upload`、`cache`、`close`、`quit`、`build-npm`、`open-other`、`auto`、`auto-replay`、`build-apk`、`build-ipa`、`reset-fileutils`、`engine build` 等官方命令，并为 `engine build` 补齐了 `logPath` 日志落盘语义；同时补充了 DevTools HTTP `engine build` 流程，以及基于已打开 automator 会话优先执行的 `Tool.*` 程序化 helper（如 `compile`、`clearCache`、`toolInfo`、`ticket` 相关能力）。`weapp-vite` 则开始在 IDE 顶层转发、统一执行器与 `npm` / `close` 等入口优先复用这些稳定 helper，并新增 `wv ide info`、`wv ide test-accounts`、`wv ide ticket`、`wv ide ticket:set`、`wv ide ticket:refresh` 等用户入口，减少对原始 argv 透传和官方 CLI 黑盒行为的直接耦合。** [`1ebbab3`](https://github.com/weapp-vite/weapp-vite/commit/1ebbab3f3a650caf146f340be39a0b63491f9e46) by @sonofmagic

- 🐛 **修复 `weapp-vite dev --open` 的微信开发者工具快捷键与会话协同逻辑。现在 `r` 仅用于手动重新构建当前小程序产物，不再误触发开发者工具项目重开；`c` / `C` 改为重置当前 automator 会话或重置后重开项目。与此同时，`weapp-ide-cli` 新增基于 DevTools HTTP `/open` 的项目重开能力，并统一共享输入挂起与登录重试处理，避免快捷键、重试确认和已打开会话之间发生按键冲突。** [`b3a30a3`](https://github.com/weapp-vite/weapp-vite/commit/b3a30a3454ad0ed441b14c97a15cd5e230a628b5) by @sonofmagic

- 🐛 **修复并收敛小程序开发态的 DevTools 交互流程：`weapp-vite dev --open` 现在将 `r` 明确用于通知微信开发者工具重新编译，将手动重新构建产物调整为 `R`，并修复手动重建清空 `dist` 后 `app.json` 等关键产物未重新写回的问题；同时统一 IDE 打开、登录失效重试与终端按键输入协调逻辑，避免在微信开发者工具登录过期时出现热键监听、重试提示与重新编译动作互相干扰的情况。** [`b759e42`](https://github.com/weapp-vite/weapp-vite/commit/b759e42b1b8d1e42ae1e8de60ed64418364bdb0c) by @sonofmagic
- 📦 **Dependencies** [`1ebbab3`](https://github.com/weapp-vite/weapp-vite/commit/1ebbab3f3a650caf146f340be39a0b63491f9e46)
  → `@weapp-vite/miniprogram-automator@1.0.4`

## 5.2.4

### Patch Changes

- 🐛 **改进微信开发者工具打开项目的兼容性：启动前会检测并尊重用户当前的服务端口配置，不再盲目覆盖已有设置；当用户关闭服务端口时，会保留原配置并回退到普通打开流程。同时补齐 Windows 下的默认 CLI 路径探测、批处理启动兼容、项目信任预写入与调试回退错误定位，降低 automator 打开项目时的启动与信任失败概率。** [`cd33619`](https://github.com/weapp-vite/weapp-vite/commit/cd336193b4cd6c7002e574d1eeb9031c14755484) by @sonofmagic

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。
- 📦 **Dependencies** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  → `@weapp-core/shared@3.0.4`, `@weapp-vite/miniprogram-automator@1.0.3`

## 5.2.3

### Patch Changes

- 🐛 **增强微信开发者工具启动前的本地配置预热能力。`weapp-ide-cli` 现在会在 `open`、`auto`、`auto-preview` 与 automator 启动前自动补齐 DevTools 安全设置，并可按命令参数或全局配置自动信任目标项目；同时新增 `autoBootstrapDevtools`、`autoTrustProject` 配置项与更直观的 `config show` / `config doctor` 输出。`weapp-vite` 复用了这套底层能力，新增 `ide setup` 命令，并让 `open`、`dev --open`、`build --open` 共享同一套 DevTools 预热与项目信任策略。** [`08fd6ae`](https://github.com/weapp-vite/weapp-vite/commit/08fd6ae8093f7935ee6a9df51eef639c185fa861) by @sonofmagic

## 5.2.2

### Patch Changes

- 🐛 **修复 `weapp-ide-cli --full-page` 整页长截图会改变当前页面滚动位置的问题。现在截图前会记录当前页面的 y 轴位置，完成从顶部到底部的拼接后自动恢复原位置，并在截图异常中断时同样执行滚动恢复，避免调试现场被截图流程打断。** [`0ea8493`](https://github.com/weapp-vite/weapp-vite/commit/0ea84934b344ea19607090bcda070452c6e41dbe) by @sonofmagic

## 5.2.1

### Patch Changes

- 🐛 **修复微信开发者工具自动化会话在启动抖动阶段容易误判为“HTTP 服务端口未开启”的问题。现在会在 `Extension context invalidated`、websocket 启动超时等可恢复场景下自动重试一次，并在仍然失败时输出更贴近真实状态的错误分类。同步修正 `weapp-vite-tailwindcss-vant-template` 的布局演示页操作区排版，避免 `@vant/weapp` 按钮以内联方式挤压换行导致页面错乱。** [`b4cfb7b`](https://github.com/weapp-vite/weapp-vite/commit/b4cfb7b6503ee4fc8758b9275aabd5f57372dd3e) by @sonofmagic

- 🐛 **在 `weapp-ide-cli` 底层新增按 `projectPath` 复用的共享 automator 会话能力，并将 `weapp-vite dev` 的截图热键切换为通过该共享会话执行。这样后续更多 DevTools 操作都可以基于底层统一的会话复用机制扩展，而不是继续在上层命令里各自维护连接状态。** [`257b037`](https://github.com/weapp-vite/weapp-vite/commit/257b0372857734a2ae5180862ab0a33aef974e4b) by @sonofmagic

- 🐛 **修复 `weapp-vite dev -o` 开发态截图热键每次都重新连接 DevTools 的问题。现在开发态会优先复用已建立的 automator 会话来执行截图，并默认生成整页长截图，减少重复连接导致的超时与卡顿；底层 `weapp-ide-cli` 截图命令也新增了复用现有 `miniProgram` 会话的能力。** [`2e1f557`](https://github.com/weapp-vite/weapp-vite/commit/2e1f557e2d09027116d807ad50f68e213f85fb87) by @sonofmagic

- 🐛 **修复小程序截图链路在微信开发者工具无响应或自动化会话异常时的诊断行为，并为 `weapp-vite screenshot` / `wv screenshot` / `weapp-ide-cli screenshot` 新增 `--full-page` 整页长截图能力。现在截图命令会正确等待异步命令完成；当 DevTools websocket 连接失败、截图请求长时间不返回，或清理会话时 `App.exit` / `Tool.close` 无响应时，会显式抛出可排查的错误提示，而不再静默退出或表现为“成功但没有产物”；同时 `--page pages/...` 这类常见写法也会自动归一化为小程序路由所需的前导 `/`。** [`2a5882b`](https://github.com/weapp-vite/weapp-vite/commit/2a5882b016a6018ae5e5e73d48db11a3e0456676) by @sonofmagic
- 📦 **Dependencies** [`b4cfb7b`](https://github.com/weapp-vite/weapp-vite/commit/b4cfb7b6503ee4fc8758b9275aabd5f57372dd3e)
  → `@weapp-vite/miniprogram-automator@1.0.2`

## 5.2.0

### Minor Changes

- ✨ **为 `weapp-ide-cli` 新增 `weapp compare` 截图对比命令，基于 `pixelmatch` 支持基准图比对、diff 图输出、阈值判定与 JSON 结果输出，并同步接入 `weapp-vite` / `wv` 的上层命令透传与 AI 工作流文档。** [`d43b232`](https://github.com/weapp-vite/weapp-vite/commit/d43b2320b0cb38b69d8993d00d41930eb65d0fbc) by @sonofmagic

### Patch Changes

- 🐛 **将多个源码包中直接使用的 `fs-extra` 调用统一迁移到 `@weapp-core/shared` 提供的原生 `node:fs` / `node:fs/promises` 兼容层，减少重复文件系统封装，并清理相关直接依赖与测试 mock。** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97) by @sonofmagic
- 📦 **Dependencies** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97)
  → `@weapp-core/shared@3.0.3`

## 5.1.5

### Patch Changes

- 🐛 **补齐 `weapp-ide-cli cache` 命令的参数校验与使用示例。现在 `cache` 命令会显式校验 `--clean/-c` 是否传入，以及清理类型是否属于 `storage`、`file`、`compile`、`auth`、`network`、`session`、`all`；同时同步补充 `weapp-vite` 与 `weapp-ide-cli` 文档中的缓存清理示例，明确该能力已作为正式 CLI 集成能力提供。** [`4212f6b`](https://github.com/weapp-vite/weapp-vite/commit/4212f6b6421dd08c93acc57d55f3b97063381101) by @sonofmagic

## 5.1.4

### Patch Changes

- 📦 **Dependencies** [`fcf09b3`](https://github.com/weapp-vite/weapp-vite/commit/fcf09b343c38ca1d5abe662dd15dd6d9414f1ab3)
  → `@weapp-vite/miniprogram-automator@1.0.1`

## 5.1.3

### Patch Changes

- 🐛 **新增 `@weapp-vite/miniprogram-automator` 包，作为对微信官方 `miniprogram-automator` 的现代化兼容替代实现，提供纯根入口 named exports、`MiniProgram / Page / Element / Native` 等核心类、内置二维码解析与终端渲染能力，并接入 `weapp-vite` 生态内的 headless 运行时适配能力。** [`a979852`](https://github.com/weapp-vite/weapp-vite/commit/a97985294bb7f2fd7321aafd28b0faad4d383c8e) by @sonofmagic
  - 同时将 `weapp-ide-cli` 与仓库内 e2e 运行时切换到新的 workspace automator 包，为后续完全替换官方依赖做准备。

- 🐛 **重构 `weapp-ide-cli` 的命令行入口，改为基于 `cac` 的顶层命令注册与解析，同时继续保持现有微信开发者工具透传命令、automator 子命令、`config` 子命令与 `minidev` 转发入口的兼容行为。内部的 automator 会话层也已切换到现代化的 `@weapp-vite/miniprogram-automator` 命名导出与 `Launcher` 启动路径。** [`d94a443`](https://github.com/weapp-vite/weapp-vite/commit/d94a44378ad53b3b27019bed4855f782926147ff) by @sonofmagic
  - `@weapp-vite/miniprogram-automator` 现在只发布 ESM 产物，不再提供 CJS 入口。包导出与构建配置已经同步收敛为纯 ESM 形式，使用 `require()` 加载该包的旧调用方式将不再受支持。
- 📦 **Dependencies** [`a979852`](https://github.com/weapp-vite/weapp-vite/commit/a97985294bb7f2fd7321aafd28b0faad4d383c8e)
  → `@weapp-vite/miniprogram-automator@1.0.0`

## 5.1.2

### Patch Changes

- 🐛 **新增 `weapp.forwardConsole` 开发态日志转发能力：在微信开发者工具连接成功后，可将小程序 `console` 日志与未捕获异常桥接到终端输出。默认在检测到 AI 终端时自动开启，并支持通过配置控制启用状态、日志级别与异常转发行为。** [`22897df`](https://github.com/weapp-vite/weapp-vite/commit/22897df1dbe8a460955bb41fa9147fbc33e0f81e) by @sonofmagic

## 5.1.1

### Patch Changes

- 🐛 **将仓库内原先使用 `tsup` 的发布包统一迁移到 `tsdown` 构建链路，并按现有产物约定保留对应的 ESM/CJS 输出后缀、声明文件生成与多入口导出结构。其中 `@weapp-vite/web` 额外改为由 `tsdown` 负责 JavaScript 产物、`tsc --emitDeclarationOnly` 负责类型声明，以规避当前 `rolldown-plugin-dts` 在该包上的类型生成异常，确保迁移后各包的发布结果与现有消费方式保持兼容。** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8) by @sonofmagic
- 📦 **Dependencies** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8)
  → `@weapp-core/logger@3.1.1`

## 5.1.0

### Minor Changes

- ✨ **新增截图命令，集成 miniprogram-automator** [`02dc3e8`](https://github.com/weapp-vite/weapp-vite/commit/02dc3e84674222e6769b975a96c8943dc33d4b52) by @sonofmagic
  - 新增 `weapp screenshot` 命令用于捕获小程序截图
  - 支持输出为 base64 或保存到文件
  - 支持截图前进行页面导航
  - 添加登录校验和 HTTP 端口错误处理
  - 添加 automator 和截图模块的单元测试

### Patch Changes

- 🐛 **重构 weapp-ide-cli 的命令解析与 automator 执行架构，统一参数解析、登录重试与会话生命周期处理；同时修复 automator 命令测试导入路径问题并补齐结构化分层实现，提升后续扩展和维护稳定性。** [`1a04e9f`](https://github.com/weapp-vite/weapp-vite/commit/1a04e9f3067bdc7815184d0488cf73c3d714ef38) by @sonofmagic

- 🐛 **在 `weapp-ide-cli` 中整理并导出了完整命令目录（官方 CLI、automator、config、minidev），新增 `isWeappIdeTopLevelCommand` 判断函数。`weapp-vite` 的 IDE 透传逻辑改为基于该目录判断，仅在命令未被 `weapp-vite` 自身注册且命中 `weapp-ide-cli` 命令目录时才透传执行。** [`83a3e18`](https://github.com/weapp-vite/weapp-vite/commit/83a3e18c07bf9780e1b012a106f217af51cd2123) by @sonofmagic

## 5.0.4

### Patch Changes

- 🐛 **feat(weapp-ide-cli)：新增 `--non-interactive`、`--login-retry` 与 `--login-retry-timeout`，并在 CI 或非 TTY 场景下对登录失效（code:10）快速失败，避免卡在按键重试交互。** [`f034ff2`](https://github.com/weapp-vite/weapp-vite/commit/f034ff2ae5f9f2db3fa74c18fd56cdd04a171d59) by @sonofmagic

## 5.0.3

### Patch Changes

- 🐛 **refactor: 提炼微信 IDE 登录失效重试逻辑，减少跨包重复实现。** [`ff78c39`](https://github.com/weapp-vite/weapp-vite/commit/ff78c394a29766497a7da57f46a2b394fbfc82d6) by @sonofmagic
  - `weapp-ide-cli` 对外导出登录失效识别与按键重试 helper。
  - `weapp-vite` 的 `open/dev -o` 逻辑改为复用 `weapp-ide-cli` helper，不再维护重复副本。
  - 清理 `weapp-vite` 本地重复重试模块，并更新单测 mock 到统一导出入口。

- 🐛 **fix: 登录失效场景优化错误展示，避免输出原始对象堆栈。** [`d73be83`](https://github.com/weapp-vite/weapp-vite/commit/d73be83cbb5bfe1dd6d529bb3a0ee5b1724133fa) by @sonofmagic
  - 执行微信 CLI 时关闭原始 `stderr` 直通输出，避免 `code/message` 对象和堆栈原样刷屏。
  - 登录失效提示改为结构化摘要（`code` / `message`），提升可读性。
  - 保持 `r` 重试交互，并补充对应单元测试。

- 🐛 **fix: 兼容微信 CLI 输出登录失效但未抛异常的场景。** [`cef276a`](https://github.com/weapp-vite/weapp-vite/commit/cef276ab3f3ab49d689231b653b65cd96e82cdad) by @sonofmagic
  - `execute` 成功返回后也会检查输出内容，命中 `code: 10` / `需要重新登录` 依旧触发友好提示与按键重试。
  - 保持原有异常分支的重试逻辑，统一进入同一套提示与交互流程。
  - 增加单测覆盖“输出命中登录失效”的重试路径。

- 🐛 **feat: 统一 CLI 终端染色入口到 logger colors。** [`f7f936f`](https://github.com/weapp-vite/weapp-vite/commit/f7f936f1884cf0e588764132bf7f280d5d22bf41) by @sonofmagic
  - `@weapp-core/logger` 新增 `colors` 导出（基于 `picocolors`），作为统一终端染色能力。
  - 对齐 `packages/*/src/logger.ts` 适配层，统一通过本地 `logger` 入口透传 `colors`。
  - 后续 CLI 代码可统一使用 `from '../logger'`（或 `@weapp-core/logger`）进行染色，避免分散依赖与手写 ANSI。
  - 本次发布包含 `weapp-vite`，同步 bump `create-weapp-vite` 以保持脚手架依赖一致性。

- 🐛 **chore: 统一 CLI 中优先级输出风格与终端染色。** [`51735d0`](https://github.com/weapp-vite/weapp-vite/commit/51735d05925951eb9dc99a5f88a555178f845021) by @sonofmagic
  - `weapp-ide-cli`：补齐 `colors` 相关测试 mock，确保配置解析与 `minidev` 安装提示在新增染色后行为稳定。
  - `weapp-vite`：对齐 `openIde` 重试提示日志级别（`error/warn/info`），并统一通过 `logger.colors` 做重点信息高亮。
  - `weapp-vite`：优化运行目标、构建完成、分析结果写入等高频输出，统一命令/路径/URL 的染色展示。
  - 包含 `weapp-vite` 变更，按仓库约定同步 bump `create-weapp-vite`。

- 🐛 **feat: 微信开发者工具登录失效场景增加友好提示与按键重试。** [`eb618e4`](https://github.com/weapp-vite/weapp-vite/commit/eb618e4c47ceb3ae1466ca03bfb1000f4d41ad88) by @sonofmagic
  - 当 CLI 返回 `code: 10` / `需要重新登录` 时，展示更明确的登录指引。
  - 失败后支持按 `r` 重试，按 `q`、`Esc` 或 `Ctrl+C` 退出。
  - 增加重试相关单元测试，覆盖重试成功与取消重试场景。

- 🐛 **style: 优化登录失效重试提示的终端染色层次。** [`b0fb993`](https://github.com/weapp-vite/weapp-vite/commit/b0fb9934761eb5514222f2cab8fc697a26559996) by @sonofmagic
  - 复用 `@weapp-core/logger`（consola）能力，将提示按 `error/warn/info/start` 分级输出。
  - 登录失效摘要与重试引导改为有层次的彩色输出，更易快速识别关键步骤。
  - 补充对应单元测试，覆盖新的日志方法调用。
- 📦 **Dependencies** [`f7f936f`](https://github.com/weapp-vite/weapp-vite/commit/f7f936f1884cf0e588764132bf7f280d5d22bf41)
  → `@weapp-core/logger@3.1.0`

## 5.0.2

### Patch Changes

- 🐛 **feat: 支持支付宝平台一键打开 IDE，并优化 lib-mode 测试产物稳定性。** [`f46e69c`](https://github.com/weapp-vite/weapp-vite/commit/f46e69cbb7c6aef720d1ace6aa58916e0d28dc1a) by @sonofmagic
  - `weapp-ide-cli` 新增 `open --platform alipay` 分流能力，自动转发到 `minidev ide`。
  - `weapp-vite` 新增 `open --platform <platform>`，且在 `dev/build --open -p alipay` 场景自动走支付宝 IDE 打开链路。
  - `weapp-vite` 的 `injectWeapi` 在 app 注入阶段新增原生平台 API 兜底探测，避免支付宝环境下 `wpi` 未绑定原生 `my` 导致 `setClipboardData:fail method not supported`。
  - `weapp-vite` 在多平台模式下针对支付宝平台优化 npm 输出目录推导：若未手动配置 `packNpmRelationList`，会基于 `mini.project.json` 的 `miniprogramRoot` 计算 npm 输出目录，避免 npm 产物错误写入项目根目录。
  - `weapp-vite` 的 `lib-mode` 测试改为写入临时输出目录，避免每次单测改写 fixture 内的 `.d.ts` 文件。

## 5.0.1

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic
- 📦 **Dependencies** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f)
  → `@weapp-core/logger@3.0.3`

## 5.0.0

### Major Changes

- 🚀 **改为纯 ESM 产物，移除 CJS 导出，并将 Node 引擎版本提升至 ^20.19.0 || >=22.12.0。** [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda) by @sonofmagic
  - `vite.config.ts` 等配置请统一使用 ESM 写法，避免 `__dirname`/`require` 这类 CJS 语法。
  - `loadConfigFromFile` 在遇到 CJS 写法导致加载失败时，应提示：`XXX` 为 CJS 格式，需要改为 ESM 写法（可参考 `import.meta.dirname` 等用法）。

### Patch Changes

- 📦 **Dependencies** [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda)
  → `@weapp-core/logger@3.0.0`

## 4.1.2

### Patch Changes

- [`a876ddb`](https://github.com/weapp-vite/weapp-vite/commit/a876ddb9f35757093f2d349c2a9c70648c278c44) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 4.1.1

### Patch Changes

- [`3e379e4`](https://github.com/weapp-vite/weapp-vite/commit/3e379e4cedc1e6ae4a63850da4231534b2928367) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 4.1.0

### Minor Changes

- [`6a289f3`](https://github.com/weapp-vite/weapp-vite/commit/6a289f3d4ebe3dbc874f3f2650cfab1f330b5626) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增基于 minidev 的支付宝小程序 CLI 入口：支持使用 `weapp alipay`/`weapp ali` 直接转发指令，若未安装 minidev 将提示用户安装。

## 4.0.0

### Major Changes

- [`eda9720`](https://github.com/weapp-vite/weapp-vite/commit/eda97203171f116783181483600cc82dd27ae102) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - refactor: 重构 CLI 架构，拆分解析与执行流程，引入跨平台默认路径探测、交互式路径配置与参数归一化工具，并补充对应单元测试覆盖。

## 4.0.0-alpha.0

### Major Changes

- [`eda9720`](https://github.com/weapp-vite/weapp-vite/commit/eda97203171f116783181483600cc82dd27ae102) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - refactor: 重构 CLI 架构，拆分解析与执行流程，引入跨平台默认路径探测、交互式路径配置与参数归一化工具，并补充对应单元测试覆盖。

## 3.1.1

### Patch Changes

- [`9733680`](https://github.com/weapp-vite/weapp-vite/commit/9733680cbdcc2a54a9c89f5f50b2b0f951202745) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 3.1.0

### Minor Changes

- [#165](https://github.com/weapp-vite/weapp-vite/pull/165) [`1d9952b`](https://github.com/weapp-vite/weapp-vite/commit/1d9952b8968dbd0c84b2d481383b6de8b3e701b5) Thanks [@sd44](https://github.com/sd44)! - feat(weapp-ide-cli): 添加 `Linux` 平台支持

## 3.0.0

### Major Changes

- [`32738e9`](https://github.com/weapp-vite/weapp-vite/commit/32738e92712d650cdc7651c63114464170d159a4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 更多详情见:

  https://vite.icebreaker.top/migration/v5.htm

### Patch Changes

- Updated dependencies [[`32738e9`](https://github.com/weapp-vite/weapp-vite/commit/32738e92712d650cdc7651c63114464170d159a4)]:
  - @weapp-core/logger@2.0.0

## 2.0.12

### Patch Changes

- [`007d5e9`](https://github.com/weapp-vite/weapp-vite/commit/007d5e961d751f8f3ab3966595fe9970876d7f8a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 2.0.12-alpha.0

### Patch Changes

- [`007d5e9`](https://github.com/weapp-vite/weapp-vite/commit/007d5e961d751f8f3ab3966595fe9970876d7f8a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 2.0.11

### Patch Changes

- Updated dependencies [[`e8d9e03`](https://github.com/weapp-vite/weapp-vite/commit/e8d9e03b9508eabde1a43245eecd3408a757413b)]:
  - @weapp-core/logger@1.0.4

## 2.0.10

### Patch Changes

- [`c70141a`](https://github.com/weapp-vite/weapp-vite/commit/c70141ab30b16b74e34055f2d6aff9f61332da81) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`c70141a`](https://github.com/weapp-vite/weapp-vite/commit/c70141ab30b16b74e34055f2d6aff9f61332da81)]:
  - @weapp-core/logger@1.0.3

## 2.0.9

### Patch Changes

- [`b32c939`](https://github.com/weapp-vite/weapp-vite/commit/b32c9395ba592a1ea176a553b693ac9c3bee89bf) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: update deps
  fix: [#87](https://github.com/weapp-vite/weapp-vite/issues/87)
  fix: [#86](https://github.com/weapp-vite/weapp-vite/issues/86)

## 2.0.8

### Patch Changes

- Updated dependencies [[`0af89c5`](https://github.com/weapp-vite/weapp-vite/commit/0af89c5837046dfca548d62427adba9b4afc2d6a)]:
  - @weapp-core/logger@1.0.2

## 2.0.7

### Patch Changes

- [`ea7be91`](https://github.com/weapp-vite/weapp-vite/commit/ea7be91e0d230b499691ae75239659c4586346af) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: support multi-platform software

## 2.0.6

### Patch Changes

- [`8fe26ae`](https://github.com/weapp-vite/weapp-vite/commit/8fe26ae86f1365f46a2242e616441c7cfd7c7926) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复 build 构建后不停止的问题

## 2.0.5

### Patch Changes

- [`c0146d3`](https://github.com/weapp-vite/weapp-vite/commit/c0146d31304f35db5b3a03aa9f9497ed46688730) Thanks [@sonofmagic](https://github.com/sonofmagic)! - improve init script and allow init project by `npx weapp init`

## 2.0.4

### Patch Changes

- [`598753c`](https://github.com/weapp-vite/weapp-vite/commit/598753ced4f0c40ec971b28a4e98e4a18b35525a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: deps upgrade

## 2.0.3

### Patch Changes

- [`b40bc77`](https://github.com/sonofmagic/weapp-tailwindcss/commit/b40bc7716861343bc63ca3a9fa8ade9388614ae8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Date: 2024-09-01
  - 重构 `vite` 上下文的实现
  - 优化自定义的路径的显示效果

## 2.0.2

### Patch Changes

- 6f469c3: fix: execa cjs import error

## 2.0.1

### Patch Changes

- Updated dependencies [f7a2d5d]
  - @weapp-core/logger@1.0.1

## 2.0.0

### Major Changes

- 80ce9ca: `@weapp-ide-cli` cjs -> esm ( `type: module` ) (BREAKING CHANGE!)

  `weapp-vite` use `@weapp-ide-cli`

  `vite.config.ts` support

  enhance `@weapp-core/init`

### Patch Changes

- f22c535: chore: compact for `weapp-vite`
- 36f5a7c: release major version
- Updated dependencies [f22c535]
- Updated dependencies [36f5a7c]
  - @weapp-core/logger@1.0.0

## 2.0.0-alpha.2

### Patch Changes

- 36f5a7c: release major version
- Updated dependencies [36f5a7c]
  - @weapp-core/logger@1.0.0-alpha.1

## 2.0.0-alpha.1

### Patch Changes

- 792f50c: chore: compact for `weapp-vite`
- Updated dependencies [792f50c]
  - @weapp-core/logger@0.0.1-alpha.0

## 2.0.0-alpha.0

### Major Changes

- ffa21da: `@weapp-ide-cli` cjs -> esm ( `type: module` ) (BREAKING CHANGE!)

  `weapp-vite` use `@weapp-ide-cli`

  `vite.config.ts` support

  enhance `@weapp-core/init`
