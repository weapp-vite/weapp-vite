# weapp-vite

## 7.17.0

### Minor Changes

- feat(react): 支持以 TSX 默认导出组件作为 App 和页面入口，并提供生命周期 hooks。

  - 页面 `index.tsx` 和 `app.tsx` 默认导出组件后，由编译器生成原生 `Page()` / `App()` 注册代码；已有的手写入口保持不变。使用时需要同时升级 `weapp-vite` 和 `@weapp-vite/react`。
  - `@weapp-vite/react` 新增 `useLaunch`、`useLoad`、`useReady`、`useShow`、`useHide`、`useUnload`、`usePullDownRefresh`、`useReachBottom` 和 `useRouter`。
  - 修复静态模板中文本在空与非空之间切换时不更新的问题；原生事件之外的更新改变静态结构时会报告错误，不再静默丢失。
  - 修复组件存在条件提前 `return` 时仍生成静态模板的问题：`renderMode: 'auto'` 现在改用动态模板，`static` 会报告错误。手写入口的视图如有提前 `return`，root 的渲染模式需要改为 `'tree'`。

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

- fix(weapp-vite): 修复微信开发者工具下状态保持热更新模块加载。

- perf(weapp-vite): 批量处理小程序依赖和监听登记，减少启动、配置与模块转换开销，保留分包和特殊文件的兼容路径

- perf(weapp-vite): 减少 Tailwind 样式入口查找，开发构建复用同一文件和类名集合下未被改写的脚本

- perf(hmr): 精简开发模块图与热更新补丁处理，复用未变化的布局和静态依赖信息，修复延迟核验覆盖 Wevu 页面异步交互的问题

- Updated dependencies:
  - @mpcore/test@1.4.4
  - @weapp-core/constants@0.6.9
  - @weapp-core/init@6.1.13
  - @weapp-core/logger@3.2.13
  - @weapp-core/schematics@6.3.13
  - @weapp-core/shared@3.6.5
  - @weapp-vite/acceptance@0.3.5
  - @weapp-vite/ast@7.17.0
  - @weapp-vite/eslint@0.3.13
  - @weapp-vite/hmr@0.3.13
  - @weapp-vite/i18n@0.3.14
  - @weapp-vite/language-service@0.1.15
  - @weapp-vite/mcp@2.2.14
  - @weapp-vite/miniprogram-automator@1.6.2
  - @weapp-vite/tailwindcss@1.1.13
  - @weapp-vite/upload@0.0.3
  - @weapp-vite/volar@2.2.13
  - @weapp-vite/web@2.4.3
  - @weapp-vite/wxml@0.0.11
  - @wevu/api@0.4.13
  - @wevu/web-apis@1.6.5
  - rolldown-require@2.1.14
  - vite-plugin-performance@2.1.13
  - weapp-ide-cli@6.4.13
  - wevu@7.17.0

## 7.16.2

### Patch Changes

- fix(weapp-vite): 修复 Bun CLI 宿主解析和 Windows 原生异步依赖路径匹配。

- fix(react): 静态模板按 `@weapp-vite/react` 导入来源识别宿主组件，非入口 TSX 不再输出 `.wxml`，React 项目的无扩展名 JSX/TSX 导入改由 Vite 解析。

- fix(rolldown-require): 修复加载配置时向 Rolldown 1.6 传递无效顶层 define 选项的警告

  加载小程序脚本 JSON 配置时，通过 `transform.define` 注入 `import.meta.env` 和文件路径变量，移除对全局 `console.warn` 的临时覆盖。统一使用顶层 `tsconfig`，显式指定的配置优先于旧的 `resolve.tsconfigFilename`。同步更新脚手架的依赖版本。

- Updated dependencies:
  - @mpcore/test@1.4.3
  - @weapp-vite/ast@7.16.2
  - @weapp-vite/language-service@0.1.14
  - @weapp-vite/web@2.4.2
  - rolldown-require@2.1.13
  - wevu@7.16.2

## 7.16.1

### Patch Changes

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, ai, diff, rolldown, stylelint, tailwind-variants, tsdown, vite, vite-plus, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@devframes/agentic, @devframes/hub, @devframes/hub-ui, @devframes/json-render, devframe, vue-router。命名 catalog 变更键：无。

- perf: 优化 WXML 解析、import.meta 转换和构建插件的运行时处理。

- fix(weapp-vite): 补齐原生异步分包入口的依赖追踪，保留主包和独立分包共同使用的静态资源。

  `wv analyze --json` 可分别查看原生异步目标与同步依赖。监听构建中，主包新增或撤销原路径引用时不再遗漏资源或保留多余副本。

  生产构建中，分包已使用本地运行时且主包不再引用时，移除多余的主包 Rolldown 运行时。

  普通分包入口独占的动态模块按需加载到分包。主包入口已依赖运行时辅助块时，普通分包可复用它，减少重复文件。

- perf(hmr): 没有使用 `@config` 的 Tailwind 样式保持原生扫描模式，避免首次保存时重建编译引擎。存在配置文件时仍复用经依赖校验的扫描规则。同一轮构建内复用共享模块的样式依赖读取，对没有外部样式的组件减少额外解析。开发时按文件和原始内容复用未修改组件的热更新签名，避免因组件属性 `required` 和虚拟模块路径里的空字符转义触发无关脚本分析。

- perf: 减少模板组件元数据清理时的 AST 遍历和 wevu 数据转换时的路径拼接，整理有状态热更新的会话处理。

- perf: 合并 WXML 表达式规范化和预加载扫描中的重复遍历，跳过无关脚本的处理。

- perf: 合并页面布局分析中的重复遍历，减少自动导入类型生成时的冗余计算，并整理样式构建逻辑。

- perf: 减少 wevu 类名和样式归一化的临时分配，优化组件导入与页面宏扫描，修复嵌套可选链转换。

- fix(weapp-vite): 修复 Vite+ 与工作区 Vite 使用不同版本的 Rolldown 时，`vp dev` 无法启动状态保持热更新的问题。

- Updated dependencies:
  - @mpcore/test@1.4.2
  - @weapp-core/constants@0.6.8
  - @weapp-core/init@6.1.12
  - @weapp-core/logger@3.2.12
  - @weapp-core/schematics@6.3.12
  - @weapp-core/shared@3.6.4
  - @weapp-vite/acceptance@0.3.4
  - @weapp-vite/ast@7.16.1
  - @weapp-vite/eslint@0.3.12
  - @weapp-vite/hmr@0.3.12
  - @weapp-vite/i18n@0.3.13
  - @weapp-vite/language-service@0.1.13
  - @weapp-vite/mcp@2.2.13
  - @weapp-vite/miniprogram-automator@1.6.1
  - @weapp-vite/tailwindcss@1.1.12
  - @weapp-vite/upload@0.0.2
  - @weapp-vite/volar@2.2.12
  - @weapp-vite/web@2.4.1
  - @weapp-vite/wxml@0.0.10
  - @wevu/api@0.4.12
  - @wevu/web-apis@1.6.4
  - rolldown-require@2.1.12
  - vite-plugin-performance@2.1.12
  - weapp-ide-cli@6.4.12
  - wevu@7.16.1

## 7.16.0

### Patch Changes

- fix(runtime): 资产监听会话关闭收敛后仍转发迟到的底层错误，避免静默吞错

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @wot-ui/ui, ai, axios, lru-cache, magic-string, oxc-parser, shiki, ts-morph。命名 catalog 变更键：无。

- chore(deps): 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast：dependencies.@oxc-project/types
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli
  - create-weapp-vite：dependencies.@inquirer/prompts、devDependencies.oxfmt
  - weapp-vite：dependencies.@vercel/detect-agent

- fix(hmr): 补齐 classic 交接超时的注册状态诊断

  交接超时时保留已认证注册次数和最近一次注册的构建、会话与载荷就绪摘要，帮助区分宿主未重载、旧客户端和首屏载荷未齐。诊断不记录令牌、会话标识、页面路径或完整载荷，不改变确认条件与等待预算。

- fix(watch): 修复轮询 watcher 启动后首次保存可能丢失的问题

  宿主 watcher 返回前等待轮询采样、事件节流和写入稳定窗口结束，避免高负载环境下紧随启动的首次保存被吞掉。

- fix(weapp-vite): 按最近安装包边界解析 wevu 运行时路径，避免把其他包误判为 wevu。

  同步提升 `create-weapp-vite` 补丁版本，使脚手架发行版本与此修复保持一致。

- fix(weapp-vite): 将 Volar.js 固定在 2.4，避免自动安装 API 不兼容的 2.5。

- fix(mcp): 补全工具注解、输出契约、截图图像块与资源错误协议

  - 为 `@weapp-vite/mcp` 与 `weapp-ide-cli` 注册的全部 MCP 工具补全 `annotations`（`readOnlyHint` / `destructiveHint` / `idempotentHint` / `openWorldHint`）与宽松 `outputSchema`
  - 任意 `wx`、页面及组件方法调用和项目验收命令声明外部访问能力，截图及对比工具声明覆盖已有输出文件的风险
  - `weapp_devtools_capture` 返回标准 `image` 内容块与元数据文本摘要，同时保留原有 `structuredContent.result` 兼容结构
  - `source-template` 资源模板读取失败时改为抛出标准 MCP 协议错误，不再返回普通错误文本
  - `wv mcp init claude-code` 命令型配置显式补齐 `type: "stdio"`
  - 修复 Stable 2.02.2612010 搭配基础库 3.18.3 时组件方法调用丢失实例上下文的问题

- fix(react): 静态 tap 按捕获和冒泡阶段分别转发

  静态 WXML 为 tap 捕获和冒泡绑定分别调用阶段转发入口，React root 只派发对应阶段，避免原生组件捕获回调和祖先冒泡回调各自重复分发完整路径。capture-only 与 direct bubble 事件继续分别可达。旧页面实例缺少阶段入口时由静态 root 自动补装，保留已有同名方法。

- chore(deps): 移除未使用的 `@volar/language-service` 依赖，减少安装体积。

- fix(weapp-vite): 修复分包异步分析边界、复制共享块路径重写与 componentPlaceholder 校验

  - `@weapp-vite/ast`：`getRequireAsyncLiteralToken` 忽略计算属性 `require[async]`，避免将其误改写为内部异步目标标记。
  - `@wevu/compiler`：编译 Vue SFC 配置时同步将 `componentPlaceholder` 键名及已声明自定义占位组件名对齐为 kebab-case，与规范化后的 `usingComponents` 保持一致。
  - `weapp-vite`：
    - 扩展 `requireAnalysis` 模块过滤至 `.vue` SFC 及 `.mts`/`.cts`/`.mjs`/`.cjs`/`.tsx`/`.jsx`（并跳过虚拟模块与非脚本子请求），防止跨分包异步代码在 `.vue`/`.mts` 中漏转或泄漏至主包；
    - 支持改写 `sharedStrategy: 'duplicate'` 复制/本地化生成的 `.js` `OutputAsset` 中的 `require.async` 目标标记并同步组合 `.map` 源码映射，同时让 classic HMR 局部发布保留此类异步目标依赖；
    - 在 `weapp` 平台输出最终 JSON 时新增非阻断 `componentPlaceholder` 静态校验警告，并收紧 `wv analyze` 的占位覆盖判定口径。

- Updated dependencies:
  - @mpcore/test@1.4.1
  - @weapp-core/constants@0.6.7
  - @weapp-core/init@6.1.11
  - @weapp-core/logger@3.2.11
  - @weapp-core/schematics@6.3.11
  - @weapp-core/shared@3.6.3
  - @weapp-vite/acceptance@0.3.3
  - @weapp-vite/ast@7.16.0
  - @weapp-vite/eslint@0.3.11
  - @weapp-vite/hmr@0.3.11
  - @weapp-vite/i18n@0.3.12
  - @weapp-vite/language-service@0.1.12
  - @weapp-vite/mcp@2.2.12
  - @weapp-vite/miniprogram-automator@1.6.0
  - @weapp-vite/tailwindcss@1.1.11
  - @weapp-vite/upload@0.0.1
  - @weapp-vite/volar@2.2.11
  - @weapp-vite/web@2.4.0
  - @weapp-vite/wxml@0.0.9
  - @wevu/api@0.4.11
  - @wevu/web-apis@1.6.3
  - rolldown-require@2.1.11
  - vite-plugin-performance@2.1.11
  - weapp-ide-cli@6.4.11
  - wevu@7.16.0

## 7.15.0

### Minor Changes

- feat(upload): 新增独立包 `@weapp-vite/upload`，可直接上传或预览已构建的小程序，无需安装 `weapp-vite` 编译器。

  `weapp-vite` 默认安装该包，仅在上传或预览时加载。已有项目可继续使用 `wv upload`、`wv preview` 和 `wv build --upload`，各平台官方 SDK 仍按需安装。

### Patch Changes

- perf(weapp-vite): 优化构建级真实路径解析、开发依赖图预热去重与分块前缀缓存

  构建时复用同一轮的路径解析和分包依赖分析，避免并行构建互相沿用软链目标，或循环引用导致分包归属随遍历顺序变化。开发时减少多页面共享依赖的重复预热。保留带注释的动态导入及转义写法的异步依赖改写。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/parser, @babel/traverse, @babel/types, @types/node, @vitejs/devtools, @vitejs/devtools-kit, @vue/language-core, ai, lru-cache, miniprogram-api-typings, postcss, rolldown, sass, sass-embedded, tdesign-miniprogram, tsdown, vite, vite-plus, vue-router, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)；tdesign-miniprogram-fixed(tdesign-miniprogram)。

- fix(weapp-vite): 保留用户声明的小程序构建 external 配置，并合并框架自动识别的 npm external。

  修复 Web 页面从包根入口具名导入 Wevu 组件时只显示空标签的问题，支持将组件重命名后用于模板。

- fix(hmr): 修复支持拉取补丁的宿主被误判为需要完整刷新，以及引擎启动失败后仍等待超时的问题。

  微信小程序的状态保持模式只使用宿主的 `renderPatch` 接口。仅支持旧版客户端注册接口的宿主会在启动时切换到 classic，保存后完整刷新页面。

  连续保存遇到旧补丁时会重新同步，补丁拉取期间不再冻结页面交互。无法安全转换的补丁会切换到 classic，普通业务错误仍会报告。

- fix(watch): 统一 Windows、macOS 与 Linux 的监听路径，并允许 Windows 替换仍被读取的 IDE 配置

  监听目标和文件事件使用同一套绝对路径。POSIX 绝对路径不再被绑到当前盘符，Windows 盘符路径只保留正斜杠，避免已登记输入和宿主事件对不上。目标配置仍被打开时，Windows 会拒绝直接改名覆盖；此时先移开原文件，再换上已经写完的临时文件，已打开的读取方继续看到替换前的内容。若替换期间进程中断，下次取得配置锁时会从匹配的临时文件和备份恢复原配置；租约 journal 保持原子改名。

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

- fix(chunks): duplicate 策略将动态引用计入共享模块消费方

  `sharedStrategy: 'duplicate'` 判断模块是否只被单个普通分包复用时，过去只统计静态 `import`。如果主包或其他普通分包还通过 `import()` 引用该模块，构建仍会把它下沉到该分包的 `common.js`，让主包生成指向分包的 `require`。现在与 `hoist` 一致，静态与动态引用方都参与判定，包括经过中间模块的引用；分包内的模块被其他分包动态引用时，与静态引用一样按跨包引用报错。该跨包约束同样作用于 `path` 与 `preserveModules` 保留的模块。

- fix(chunks): 修复 hoist 遗漏动态引用导致的跨分包加载错误

  使用 `sharedStrategy: 'hoist'` 时，主包或其他普通分包通过 `import()` 直接或间接使用的共享模块会保留在主包。仅在同一普通分包内复用且可安全下沉的模块仍输出到该分包。

- fix(chunks): 保持主包动态入口的共享 vendor 位于主包

  `hoist` 策略现在会沿模块图识别独立输出到主包的分包动态入口，并让其共享 vendor 留在主包。该行为覆盖嵌套动态导入及 `preserveModules` 保留的主包中间模块，避免主包产物反向引用分包文件。

- fix(chunks): hoist 策略将仅被单个普通分包复用的模块输出到该分包

  构建时，`sharedStrategy: 'hoist'` 过去会把位于主包目录、但只被同一个普通分包内多个模块引用的普通业务模块输出到根级 `common.js`。现在这类模块直接生成 `<分包根>/common.js`；主包或其他普通分包也消费该模块时仍按既有规则提升到主包。独立分包不参与这套共享分发。

- fix(chunks): hoist 策略按消费者落位分包独占 vendor

  `hoist` + `sharedMode: 'common'` 下，第三方依赖按消费者落位：同一普通分包内复用或需要动态成块的依赖输出到该分包的 `<分包根>/vendors.js`，主包内复用或跨包复用的依赖输出到根 `vendors.js`；仅被单个消费者静态引用的依赖（无论在主包还是分包）不单独抽块，直接内联。

- fix(chunks): 避免主包动态入口反向加载分包依赖

  使用 `sharedStrategy: 'hoist'` 时，输出到主包的动态入口和 `preserveModules` 保留在主包的模块，其共享依赖也留在主包。仅由同一普通分包内的产物使用的依赖仍可输出到该分包。

- perf(wevu-compiler): 缓存 nativeSlotContext 共享模块静态分析结果并早停冗余 AST 遍历

  开启原生插槽上下文后，共享模块减少重复解析。重新编译时仍检查实际依赖目标，避免并发保存或同名文件切换后沿用旧结果。保留带注释的动态导入及泛型、括号和转义写法的 `require` 依赖。

- fix(chunks): 修复 path 模式漏检动态跨包引用

  `sharedMode: 'path'` 现在会把静态与动态引用方共同用于判断模块是否被多个入口消费。分包内模块同时被本分包静态引用和其他包动态引用时，会按跨包约束报错，不再因静态引用方只有一个而跳过检查。

- fix(hmr): 修复微信开发者工具替换状态保持客户端后增量载荷未执行的问题

  客户端替换后，如果宿主已发布增量载荷但没有重新执行，状态保持 HMR 会切换到完整构建，恢复页面更新。

- fix(weapp-vite): 移除 usage 模式自定义 app prelude

  `appPrelude.mode: 'usage'` 不提供自定义 app prelude 语义：不再注入或执行自定义 app prelude，不再生成独立 vendor chunk，发现自定义 `app.prelude` 时会提示该项无效、可安全移除；这是对语义不成立的普通模块兼容行为的撤回，不是执行缺陷修复。`inline`、`entry`、`require` 模式的 `app.prelude.js` 行为不变。

- fix(hmr): 适配 Rolldown 1.5 的增量补丁拉取协议

  从实际 Vite 宿主解析匹配的引擎和 runtime，使用 Changed 通知与 renderPatch 查询替代已移除的 registerClient，修复 stateful-dev 启动失败。保留 Vite+ 旧协议兼容。

  按会话和构建代次串行发布真实补丁，等待执行及释放确认，并在替换、完整重建和关闭时取消过期请求。按需补全模块工厂，保持组件状态与增量更新语义。

- fix(hmr): Vite 配套 Rolldown 缺少客户端注册接口时回退 classic

  当前微信状态保持 HMR 依赖 Rolldown 的 push 客户端注册接口。若宿主引擎只提供 pull HMR，启动前切换到 classic 完整发布，避免开发服务器启动失败。

- perf(hmr): 降低有状态热更新校验多个大资源时的峰值内存占用

- fix(hmr): 修复微信开发者工具连续热更新与组件重建时丢失交互状态的问题

  从实际事件接收者保存当前状态，避免页面栈中的旧包装对象覆盖新状态。组件在补丁事务开始前卸载并重新挂载时，恢复同一 WebView 的交接快照，并为 Wevu 重建对应的响应式状态。

- fix(hmr): 将 Vite 宿主和新建项目的 Vite 版本固定到 8.4.4，配套 Rolldown 1.5 拉取式协议，避免新安装的项目无法启动有状态热更新。

  已自行指定 Vite 版本的项目请将宿主依赖同步到 8.4.4，确保编译器与插件使用同一份 Vite。启动前检查受支持的 HMR 协议，缺少能力时保留结构化错误和关闭清理。

- fix(runtime): 保留延迟重放生命周期的微信页面状态

  开发者工具可能在 HMR 事务的短暂保留窗口内外重放同一页面实例的 `onLoad`、`onShow` 或 `onReady`。此时恢复页面快照并跳过重复的用户生命周期回调。

- fix(runtime): 保留微信开发者工具热重载时的页面状态

  开发者工具在脚本补丁后可能复用同一 Page 对象并重放 `onLoad`。此时恢复热重载前的页面数据，避免实例状态被默认值覆盖。

- fix(wxs): 修复 ES5 降级生成的非法 WXS 标识符

- Updated dependencies:
  - @mpcore/test@1.4.0
  - @weapp-core/constants@0.6.6
  - @weapp-core/init@6.1.10
  - @weapp-core/logger@3.2.10
  - @weapp-core/schematics@6.3.10
  - @weapp-core/shared@3.6.2
  - @weapp-vite/acceptance@0.3.2
  - @weapp-vite/ast@7.15.0
  - @weapp-vite/eslint@0.3.10
  - @weapp-vite/hmr@0.3.10
  - @weapp-vite/i18n@0.3.11
  - @weapp-vite/language-service@0.1.11
  - @weapp-vite/mcp@2.2.11
  - @weapp-vite/miniprogram-automator@1.5.10
  - @weapp-vite/tailwindcss@1.1.10
  - @weapp-vite/volar@2.2.10
  - @weapp-vite/web@2.3.2
  - @weapp-vite/wxml@0.0.8
  - @wevu/api@0.4.10
  - @wevu/web-apis@1.6.2
  - rolldown-require@2.1.10
  - vite-plugin-performance@2.1.10
  - weapp-ide-cli@6.4.10
  - wevu@7.15.0

## 7.14.0

### Minor Changes

- perf(weapp-vite): classic 开发快照监听改由宿主 Vite watcher 接管，根内物理输入直接进入现有快照路由并由原生登记屏障确认就绪，根外目标按需补充；资产重扫会话、根外 WXML、自动导入组件发现、自动路由增删发现、classic 配置重载与 invalidateEntry 侧车也复用宿主 watcher 事件（配置窗口由指纹核对补齐），移除替换 Vite watcher 的适配器，并将测试产物监听改为内容指纹轮询；stateful 引擎在初始快照前准备宿主 watcher 与 nativeWatch 桥，插件侧车与资产重扫从首构起即走原生事件。classic 独立分包与 worker 的源码及资产在原生接管后仍同时投递 snapshot sidecar，避免子产物停留旧版本；新增/删除缺失的 env 文件仍会通过宿主 watcher 触发 Vite 重启；无宿主 watcher 的 plugin/兼容宿主改由内置轮询后端实现同一 `FileWatcher` 契约（目录身份传播、全局并发窗口与并行遍历降低回退路径扫描成本），删除 Chokidar 自有适配器、Parcel/Chokidar 实验脚本、工作区 `chokidar@6` 补丁及其 vendor 契约，以及 `weapp-vite` 的直接 `chokidar` 依赖；Vite/Rolldown 宿主自身的 Chokidar 补丁与 vendor 契约保持不变。

### Patch Changes

- fix(weapp-vite): 修复自动路由重复构建读取已删除的页面入口

  开发模式下，目录新增和删除由同一个监听器负责。文件变更已发布同一份路由后，排队中的重复目录通知不会触发新构建。

- fix(weapp-vite): 修复宿主 watcher 下自动路由新增目录的 HMR 发现

  自动路由在开发监听由 Vite 宿主接管时，会继续接收新增目录和文件事件。新建或移动页面时若文件尚未写完，服务会短暂重读配置并刷新候选，避免中间态扫描变成构建错误。

- fix(weapp-vite): 修复自动路由扫描期间删除页面 JSON 被误报为文件损坏

  开发时删除页面配置后，自动路由会按剩余源文件重新发现页面；仍存在但语法错误的配置会继续报错。

- fix(weapp-vite): 补齐 `bundle` 配置加载器对无 `type` 项目的支持。

  `bundle` 加载器会把未声明模块类型的项目按 CJS 处理，ESM-only 依赖随之被降级为 `require` 而加载失败；这类配置仍先按 Vite 原有语义加载，只有确实遇到 ESM-only 依赖失败时才通过临时 `.mts` 入口重试。重试的支持契约仅覆盖配置入口使用标准 ESM（`import` / `export default`）的情况；配置入口若使用隐式 `require`、`require.resolve`、`module.exports` 或 `exports`，会给出迁移提示。辅助模块中的隐式 CommonJS 用法不属于自动检测或兼容范围，需要时应使用 ESM；若需 `require` 语义，可显式绑定 `import { createRequire } from 'node:module'` 与 `const require = createRequire(import.meta.url)`。未触发重试的配置以及显式 CommonJS 配置（`.cjs`、`.cts`、`"type": "commonjs"`）保持 Vite 原有行为。临时入口优先写入配置目录内自带空 `node_modules` 的隔离入口目录；配置目录无法创建或不可写时，回退到最近的 `node_modules/.vite-temp`。诊断和依赖列表映射回原始配置路径，临时文件加载后删除，重试成功后不输出首次失败日志。判断模块类型时会先移除 `package.json` 的 UTF-8 BOM；无法读取或解析的清单会被跳过并继续向上查找。`bundle` 加载期间也不输出 Vite 未来 `native` 默认的兼容性提示。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @vitejs/plugin-vue, @wot-ui/ui, ai, stylelint, tailwind-merge, tsdown, vite, vue-eslint-parser, vue-router, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/openai, @babel/core, @babel/generator, @babel/parser, @babel/preset-env, @babel/preset-typescript, @babel/traverse, @babel/types, @vue/compiler-core, @vue/compiler-dom, @vue/reactivity, @vue/runtime-core, @vue/shared, ai, axios, vite-plus, vue。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @modelcontextprotocol/client, @modelcontextprotocol/server, @swc/core, @tanstack/vue-query, @typescript-eslint/parser, ai, get-tsconfig, oxc-parser, postcss, shiki, tinyexec, tsdown, vue-tsc。命名 catalog 变更键：无。

- fix(weapp-vite): 分包重定位时保留业务字符串

  移动或复制公共代码块时，只更新指向这些代码块的导入路径，不再更改内容相同的业务字符串或注释，并保留源码映射。

- fix(weapp-vite): 延长真实微信开发者工具进行 classic HMR 交接时的 AppService 首屏确认等待时间，避免高负载 DevTools 在确认旧产物前误判交接失败。

- fix(weapp-vite): 修复 classic HMR 页面脚本重载

  开发服务器在 classic HMR 构建完成后原子重发本轮更新的页面脚本，确保微信开发者工具重新加载新产物。

- fix(weapp-vite): 避免分包内共享 chunk 吞并跨分包模块并修正复制诊断

  只被同一分包多个页面引用的模块会得到 `<分包>/common` 名称；Rolldown 分组默认收集依赖，会把它依赖的跨分包共享模块一并收进该分包 chunk，覆盖其已解析的共享名称，其他分包随后只能整块复制这个分包 chunk。现在由更高优先级的分组先认领不属于单个分包的共享名称，分包内分组不再抢走它们。

  分包 chunk 被其他分包引用并复制时，诊断不再误报「同时被主包引用，因此仍保留在主包 common.js」，改为说明来源分包与复制目标。

  分析报告中的 runtime 字节估算受物理文件大小约束，避免浮点舍入导致估算略超出实际产物。

- fix(weapp-vite): macOS 开发监听默认使用轮询保障目录变更通知。

  macOS 下 Vite 与 Chokidar 默认使用 100ms 轮询，显式 watcher 后端及 `CHOKIDAR_*` 配置仍可覆盖该默认值。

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

- fix(weapp-vite): 修复分包根目录名含路径分隔符或特殊字符时，不同分包组合的共享模块可能合并为同一块、导致重复打包的问题。

- fix(weapp-vite): 修复纯样式更新重复发布页面脚本

  纯 CSS 更新只刷新样式产物，不再触碰未变化的页面脚本时间戳。

- fix(weapp-vite): 修复外置 envDir 的监听覆盖与重启

  外置 envDir 不存在时持续观察其目录创建，并在 env 文件新增或删除后重启开发服务；修正宿主 watcher 对递归根祖先索引的覆盖判断。同步 create-weapp-vite 的模板依赖版本，确保新项目使用该修复。

- fix(weapp-vite): 修复 WXS 编译产物保留 `Number(...)` 导致微信解析失败。

- fix(weapp-vite): 修复 Windows 上枚举后被删除的 JSON 页面配置被误判为损坏、导致页面从自动路由中丢失的问题。

- fix(weapp-vite): 修复严格 peer 安装时 `@vue/language-core` 与 `rolldown-plugin-dts@0.30.4` 的依赖冲突，固定到兼容的 `3.3.14`。

- fix(weapp-vite): 修复 npm 严格 peer 安装时 `vue-tsc` 与 `rolldown-plugin-dts@0.30.4` 的依赖冲突，固定到兼容的 `3.3.14`。

- fix(weapp-vite): 默认使用原生配置加载器并修复 Bun 与路径别名兼容性

  开发和 CLI 配置读取默认使用 Vite 的 native loader，Bun 使用可重复求值的 bundle loader，保留显式 loader 配置和 native 加载失败时的兼容回退。修复 TypeScript 路径别名匹配器保留通配符时的发布构建失败。

- fix(wevu): 为自动 setData.pick 降级补充绑定清单原因诊断。

- fix(react): 在通用动态模板中标记无法显示的内容

  通用动态模板会在不支持的宿主标签、超出渲染深度的子节点和 `input` 子节点所在位置显示提示。隐藏节点不显示提示；其他可渲染内容、自定义 WXML、静态模板及原生 DOM 不受影响。

- fix(react): 修复页面模板可能误用同一 TSX 模块内其他组件的问题。将私有行组件写在页面前面，不再让整页只剩下行组件的 WXML。

  静态模板的视图模块应导出唯一可识别的页面函数。模块可包含私有辅助组件、类型导出和指向同一函数的导出别名；无法确定根时，`auto` 对无原生 bridge 的视图使用动态模板，`static` 则给出诊断。

- fix(react): 修复嵌套节点的一次点击重复触发祖先处理函数的问题。子节点调用 `stopPropagation()` 后，即使随即移除自身，也不会再触发 React 祖先的点击处理函数。

  静态原生组件同时声明 `onTap` 和 `onTapCapture` 时仍保留两个原生绑定，以接收只捕获或只冒泡的自定义 `tap`；同时经过两个阶段的点击在该组件上仍可能重复触发。

- fix(runtime): 修复删除 Vue 入口时旧快照刷新失败

  完整入口扫描期间，已从当前入口图退休且源文件已删除的 Vue 入口继续复用旧代编译缓存，等待后续构建代次完成产物裁剪。

- fix(weapp-vite): 微信开发者工具在状态保持热更新后重建同一原生或 Wevu 页面时，将计数和输入等状态交接给新的页面实例。

- fix(weapp-vite): 兼容新版 get-tsconfig 的通配符路径映射

  使用 TypeScript 路径映射时，通过占位路径解析别名根目录，避免新版 get-tsconfig 返回字面量通配符导致消费者构建失败。

- fix(weapp-vite): 修复 Windows 下原生 tsconfig 路径映射

  显式启用原生 tsconfig 路径解析时，同时注入已解析的静态别名，避免 Windows 将扩展配置中的通配符作为字面路径处理。

- fix(wevu): 修复 Vue 模板中未指定处理函数的 `@click.stop` 等事件绑定被忽略，导致点击仍向父节点冒泡的问题。

  无 `<script>` 的 Vue 页面和组件也会注册拦截所需的方法，不再生成指向缺失方法的事件绑定。

  修复继承配置中的 TypeScript 通配路径在消费者构建中无法解析的问题。

- fix(deps): 将 Vue language core 限定在声明生成插件支持的 3.3 系列，修复新项目严格安装时的 peer 依赖冲突。

- fix(weapp-vite): 加固开发监听注册、输出过滤、资产侧车与关闭链路

  修复开发模式下多处文件监听、输出回流与资源生命周期问题：

  - `server.watch: null` 不再被宿主配置静默覆盖或在零监听时误报就绪，改为返回 `disabled` 并输出明确中文告警；
  - `stateful-experimental`（`bundledDev`）下根内非 `publicDir` 静态复制资产改由独立侧车监听，并在 `copy.filter` 按完整候选集合选出资产后应用宿主的忽略规则；
  - 输出清理会拒绝指向项目根目录或其祖先的路径，包括经符号链接指向这些位置的输出目录；开发监听排除 `.weapp-vite`（含配置基准目录）、插件输出与独立的多平台同步目录，避免自写自听；
  - `BUNDLE_END` 与 `ERROR` 事件共享首次关闭 `event.result` 的结果，隔离插件等待异步 `closeBundle` 完成；
  - 移除无效的 `build.watch.watcher` 自动合成，并对 `build.watch.chokidar` 非轮询字段发出告警；
  - 重构 `nativeWatch` 共享增量目标登记与 `unlinkDir` 清理、消除 `getWatched` 全仓同步 `statSync`、修复跨平台 `raw` 路径解析、按 owner 安全 `unwatch` 并收口宿主直连 `watcher.add`；
  - 交接已释放的监听目录时，按宿主实际登记的输入和当前根的 `server.watch.depth` 投递变更，避免 bundledDev 重新登记旧目录时向新会话投递兄弟路径；
  - 多平台配置同步目录与源码、启用复制的 `publicDir` 或环境文件重叠时，保留这些输入的监听，按发布计划过滤生成资产，清理只处理已确认写出的路径；
  - 微信 classic 热更新仅刷新本轮实际写出的脚本，避免模板或 WXS 变更刷新未变动的公共脚本；
  - 资产监听租约补齐 `schemaVersion`/`pid` 崩溃陈旧恢复，并与 classic 路径共用短锁与原子写；
  - 修复控制器与上传清理的未处理拒绝，限制未订阅事件缓冲上限为 256。

- Updated dependencies:
  - @mpcore/test@1.3.0
  - @weapp-core/constants@0.6.5
  - @weapp-core/init@6.1.9
  - @weapp-core/logger@3.2.9
  - @weapp-core/schematics@6.3.9
  - @weapp-core/shared@3.6.1
  - @weapp-vite/acceptance@0.3.1
  - @weapp-vite/ast@7.14.0
  - @weapp-vite/eslint@0.3.9
  - @weapp-vite/hmr@0.3.9
  - @weapp-vite/i18n@0.3.10
  - @weapp-vite/language-service@0.1.10
  - @weapp-vite/mcp@2.2.10
  - @weapp-vite/miniprogram-automator@1.5.9
  - @weapp-vite/tailwindcss@1.1.9
  - @weapp-vite/volar@2.2.9
  - @weapp-vite/web@2.3.1
  - @weapp-vite/wxml@0.0.7
  - @wevu/api@0.4.9
  - @wevu/web-apis@1.6.1
  - rolldown-require@2.1.9
  - vite-plugin-performance@2.1.9
  - weapp-ide-cli@6.4.9
  - wevu@7.14.0

## 7.13.0

### Minor Changes

- feat(mpcore): 按职责分开 headless 测试与 IDE E2E 入口，模板改用 Vitest 原生 API。

- feat(weapp-vite): 新增 `weapp.appPrelude.mode: 'usage'`，显式选择后以 Rolldown 原生 `transform.inject` 为 Web Runtime 建立模块级精确绑定。自由标识符与普通 `globalThis.<target>` 等全局对象点号访问只导入真实使用的实现，不写入全局对象（按需导入、可 tree-shake）；可选链点号，以及读取形式的 `globalThis['<target>']`、全局解构与别名按目标生成幂等桥接（目标缺失或带安装器占位标记时写入，真实宿主实现保留），写入/自增/删除全局目标不触发安装；`globalTargets` 同时接受依赖展开目标（`URL`、`URLSearchParams`、`Blob`、`File`、`FormData`），用于精确补充无法静态推断的隐藏访问，独立于 `targets` 绑定资格（收窄 `targets` 不裁剪声明目标），安装声明目标及其必要依赖闭包，由根入口（含各分包根）静态依赖桥接在启动期安装。自定义 App Prelude 同样参与自由标识符与点号全局访问精确绑定，且根入口先求值 `globalTargets` 桥接、再运行 prelude，保证动态全局读取在启动时已就绪。usage 行为固定为精确最优解，不再读取依赖包名、不提供策略开关、不生成 installer/eager 状态，也不包含 axios 专用环境模块或 bundle patch；用户只用 `targets` 选择作用域、`globalTargets` 精确补充隐藏访问，不全量安装未用实现。绑定、桥接与实现的分包交给打包器自然分组；自定义 App Prelude 作为普通静态模块执行，仅保留一条把它拆成独立 vendor（`weapp-vendors/web-runtime-app-prelude.js`）的分组规则。新增纯 runtime 入口 `@wevu/web-apis/runtime` 与 `weapp-vite/web-apis/runtime`，旧 installers 子路径继续服务既有整体安装 API。原有 `inline`、`entry`、`require` 模式及其默认 `require` 行为保持不变。

  usage 桥接改用受保护的 `globalThis[key]` 读写，不依赖 `Reflect.get/set`；完整宿主实现优先保留，缺失、占位或上一轮 usage 安装的值可替换，已知不完整能力按目标修补并保留构造器身份。写入后回读确认并用 `__wvRGN__` 标记 usage 所有权，HMR 可替换自身旧实例而不覆盖真实宿主值。新增轻量入口 `@wevu/web-apis/runtime-global`、`runtime-ensure` 及对应 `weapp-vite/web-apis/*` 转发，按目标加载共享判定或能力修补，避免单目标桥接带入无关 Web API；`@weapp-core/shared/platforms/runtime/global-keys` 提供轻量平台全局键列表，完整平台描述符从同一组常量派生。更深的内置子路径单独登记别名并排在父入口之前，不再被 `.../platforms/runtime` 之类父入口的字符串别名截获；内置别名保持字符串形状，用户自定义别名的前缀语义不变。

- feat(skills): 为 `@wevu/json-render` 与 `@wevu/a2ui` 增加随 npm 包分发的实践 skills，分别覆盖 json-render 会话、SpecStream 与预编译组件接入，以及 A2UI 1.0 surface、投影交互与递归宿主。全部六个包专属消费 skill 改为直接维护在 owner 包内并随同一目录发布，删除根分发清单、构建与 prepack 同步、生成目录和专属 Turbo 恢复任务；校验、本地链接、发布归属、触发回归与文档改为发现包内唯一源。`@wevu/json-render-components` 的使用指南归入 json-render 技能而不重复分发。

### Patch Changes

- fix(weapp-vite): App shell 注册拓扑变化时刷新微信 IDE 的 AppService。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：vite-plus, vitest。命名 catalog 变更键：tilde(vitest)。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, rolldown, tailwind-variants, vite, vue-router。命名 catalog 变更键：无。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@ai-sdk/anthropic, @ai-sdk/openai, @ai-sdk/openai-compatible, @babel/core, @babel/generator, @babel/preset-env, @babel/traverse, @icebreakers/eslint-config, @icebreakers/stylelint-config, @wot-ui/ui, ai, autoprefixer, eslint, oxc-parser, sharp, vue-router。命名 catalog 变更键：无。

- fix(weapp-vite): App 模板拓扑变化时重载微信开发者工具 AppService。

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

- fix(weapp-vite): 修复状态保持 HMR 切换 classic 时过早到达的 IDE 重载确认丢失问题。

- perf(weapp-vite): 将常见 import.meta.env 访问交给 Rolldown 原生 define，减少源码及 Vue 脚本的重复解析，并保留小程序 env 对象共享、显式成员覆盖与路径兼容处理。

- fix(weapp-vite): 修复 Vite 8.4 下小程序插件开发构建监听配置变更时的入口加载错误，保留组件和页面元数据的更新。

- fix(weapp-vite): 修复小程序插件开发构建的依赖监听、拓扑重启和旧产物清理，确保插件输出与宿主应用同步更新。

- fix(weapp-vite): 保留开发宿主的统一 watcher 后端配置。

- fix(weapp-vite): 让 dev 模式一致应用 build.watch.include/exclude，并保留 pnpm 软链源码、配置依赖和环境文件的监听与重载。

- fix(weapp-vite): 修复自动模式下未使用 WebSocket 仍被注入的问题。`app.prelude` 与框架 request globals 运行时块只提前安装依赖命中的目标集合，并且不再把框架 polyfill 自身文本当作业务使用线索；普通请求依赖仍按产物实际使用情况按需注入，`targets` 候选集合保持全量以维持其他 Web 全局对象的识别能力。

- fix(weapp-vite): 补全自动模式请求全局对象的启动期识别，覆盖用户 app prelude 与业务 chunk 的实际使用，并同步默认依赖文档。

- fix(weapp-vite): 兼容 Rolldown buildStart 不支持入口加载的限制。

- perf: 复用 Rust 批量 AST 遍历收集页面特性并减少脚本重复分析。

- fix(weapp-vite): 等待新客户端加载首屏脚本后再结束 classic HMR 交接。

- fix(weapp-vite): 确保状态保持 HMR 首轮就绪和增量更新发布

  首轮控制文件会在初始产物登记完成后标记就绪。增量脚本补丁在确认发布前会原子重发布 update.js，确保开发者工具收到文件变化并加载最新补丁。

- fix(weapp-vite): 修复开发模式错误套用构建监听过滤导致外部 Vue 源码 HMR 不更新的问题。

- Updated dependencies:
  - @mpcore/test@1.2.9
  - @weapp-core/constants@0.6.4
  - @weapp-core/init@6.1.8
  - @weapp-core/logger@3.2.8
  - @weapp-core/schematics@6.3.8
  - @weapp-core/shared@3.6.0
  - @weapp-vite/acceptance@0.3.0
  - @weapp-vite/ast@7.13.0
  - @weapp-vite/eslint@0.3.8
  - @weapp-vite/hmr@0.3.8
  - @weapp-vite/i18n@0.3.9
  - @weapp-vite/language-service@0.1.9
  - @weapp-vite/mcp@2.2.9
  - @weapp-vite/miniprogram-automator@1.5.8
  - @weapp-vite/tailwindcss@1.1.8
  - @weapp-vite/volar@2.2.8
  - @weapp-vite/web@2.3.0
  - @weapp-vite/wxml@0.0.6
  - @wevu/api@0.4.8
  - @wevu/web-apis@1.6.0
  - rolldown-require@2.1.8
  - vite-plugin-performance@2.1.8
  - weapp-ide-cli@6.4.8
  - wevu@7.13.0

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

- fix(weapp-vite): 修复 npm 裁剪遗漏跨包依赖。

- fix(weapp-vite): 修复独立分包引用依赖包资源时的输出路径。

  推荐显式设置 `build.assetsDir: '[subpackage]/assets'`，按实际使用范围组织资源。主包与普通分包继续支持不含占位符的 `assetsDir: 'assets'`，其路径相对 `outDir`。

  使用 `[subpackage]` 命名时，独立分包构建会将资源输出到包内，主包同时使用同一资源时仍有自己的可访问产物。

  同一张图片被 JS 导入与 WXML 静态引用时，若不再输出原始路径，WXML 会指向构建后的图片文件。

  识别 bundler 以相对路径记录的资源来源，避免 WXSS 图片同时输出命名文件和额外的源码路径副本。

  主包和普通分包仅在 WXML 静态引用的本地图片也遵循 `build.assetsDir` 与 `build.rolldownOptions.output.assetFileNames`，不再额外复制到源码相对路径。

  正式构建中，仅由主包或普通分包 WXML 静态引用的本地图片按消费包命名；跨包共享时提升至主包，只发射一次。

  独立分包的 WXML 静态图片也遵循包内资源命名。不同路径的图片在子构建中合并后，主构建会跳过已重写来源的原路径副本；多个独立分包仍各保留所需的包内图片。

  只有独立分包 WXML 引用的公共源码目录图片也不再复制到主包，避免为包内不可见的资源占用主包体积。

  独立分包显式配置普通 `assetsDir` 或 `assetFileNames` 时，资源仍输出到包内的指定目录；已包含分包根目录的模板不重复添加前缀。

  正式构建使用 `[subpackage]` 时，仅由一个普通分包的 JS 或 WXSS 引用的依赖图片输出到该分包；多个包共用时只在主包输出一份。

  原生 WXML 也能通过明确的文件路径引用项目 `node_modules` 中的图片：单包使用时输出到所在包，与其他普通包共用时提升至主包。

  本地图片同样按 JS、WXSS 与原生 WXML 的实际消费者落位。主包与普通分包共用，或两个普通分包共用时，生成一份主包图片，所有引用指向该产物。

  显式资源命名即使没有 `[subpackage]`，也会检查生成的引用能否跨包访问。校验沿脚本入口追踪实际消费者，诊断会指出不可访问的目标和引用文件。

  经典开发服务器使用 `[subpackage]`（包括可能返回占位符的命名函数）时，会根据完整的消费者图刷新产物。新增或移除共享引用后，图片和各页面引用一并迁移，旧文件在成功写出后清理。

  实验性状态保持开发模式由完整快照负责静态复制；原生增量输出不再重复复制已按归属命名的图片。

  通过别名或软链接间接引入的图片也按使用它的页面落位；保留 Vite 的软链接解析设置，同时避免额外复制同一物理文件。

  `build --watch` 会在消费者增删或图片修改后重新确定位置和引用，移除失效的命名产物。

  不同路径的同内容图片也会在命名前合并 WXML 与样式的消费者，并跳过构建已经消费的源码副本。

  进入小程序入口图的 Vue 页面和组件模板，也会参与图片归属计算。

- Updated dependencies:
  - @weapp-core/constants@0.6.3
  - @weapp-core/init@6.1.7
  - @weapp-core/logger@3.2.7
  - @weapp-core/schematics@6.3.7
  - @weapp-core/shared@3.5.3
  - @weapp-vite/acceptance@0.2.7
  - @weapp-vite/ast@7.12.2
  - @weapp-vite/eslint@0.3.7
  - @weapp-vite/hmr@0.3.7
  - @weapp-vite/i18n@0.3.8
  - @weapp-vite/language-service@0.1.8
  - @weapp-vite/mcp@2.2.8
  - @weapp-vite/miniprogram-automator@1.5.7
  - @weapp-vite/tailwindcss@1.1.7
  - @weapp-vite/volar@2.2.7
  - @weapp-vite/web@2.2.8
  - @weapp-vite/wxml@0.0.5
  - @wevu/api@0.4.7
  - @wevu/web-apis@1.5.4
  - rolldown-require@2.1.7
  - vite-plugin-performance@2.1.7
  - weapp-ide-cli@6.4.7
  - wevu@7.12.2

## 7.12.1

### Patch Changes

- fix(weapp-vite): 修复自动路由误识别测试文件，并保留 npm 包根入口声明的跨包运行时依赖。

- Updated dependencies:
  - @weapp-vite/ast@7.12.1
  - @weapp-vite/language-service@0.1.7
  - @weapp-vite/web@2.2.7
  - wevu@7.12.1

## 7.12.0

### Minor Changes

- feat(weapp-vite): 支持按引用裁剪小程序 npm 产物

  支持通过 `weapp.npm.pruneUnusedFiles` 按最终产物引用闭包裁剪小程序 npm 包内未使用的文件，并覆盖主包、分包、独立分包和插件输出。

- feat(wevu): 新增 `weapp.wevu.setupInitialRenderBarrier` 总开关，可退回 setup 首帧按静态初值直接渲染。

### Patch Changes

- fix(weapp-vite): 修复微信开发者工具从状态保持 HMR 回退到 classic 时的资产监听交接。

  在 stateful 交接到 classic 时停用 IDE 局部脚本热载，并等待因配置变更重启的 AppService 确认已加载旧 App 和当前页面。首轮 classic 写出并清理旧产物后再恢复资产监听，避免 IDE 加载混合产物。

- chore(deps): 刷新兼容的工作区与 Rust 原生依赖，并同步脚手架依赖目录。
  - @mpcore/vitest：devDependencies.@vitest/browser
  - @weapp-vite/web：dependencies.@csstools/css-tokenizer
  - @weapp-vite/ast-native：devDependencies.vitest
  - create-weapp-vite：dependencies.@npmcli/config
  - @weapp-vite/language-service：dependencies.ignore

- fix(weapp-vite): 修复独立输出目录的 npm 落位与构建钩子时序，并提前诊断 automator 项目配置。

  生产应用的 npm 文件随 bundler 一同输出，支持在 writeBundle 与 closeBundle 中观察最终文件，避免并行拷贝覆盖后处理。原输出树内的相对 npm 映射跟随 outDir，外部映射保持固定。automator 与 acceptance 在缺少或损坏 project.config.json 时提供可操作的项目根配置指引。

- fix(weapp-vite): 处理 WXML 扫描中的文件删除竞争

  修复开发监听中 WXML 文件在检查后、读取前被删除时导致构建进程退出的问题。清理该文件的扫描缓存和依赖，恢复文件后继续编译。

- Updated dependencies:
  - @weapp-core/constants@0.6.2
  - @weapp-core/init@6.1.6
  - @weapp-core/logger@3.2.6
  - @weapp-core/schematics@6.3.6
  - @weapp-core/shared@3.5.2
  - @weapp-vite/acceptance@0.2.6
  - @weapp-vite/ast@7.12.0
  - @weapp-vite/eslint@0.3.6
  - @weapp-vite/hmr@0.3.6
  - @weapp-vite/i18n@0.3.7
  - @weapp-vite/language-service@0.1.6
  - @weapp-vite/mcp@2.2.7
  - @weapp-vite/miniprogram-automator@1.5.6
  - @weapp-vite/tailwindcss@1.1.6
  - @weapp-vite/volar@2.2.6
  - @weapp-vite/web@2.2.6
  - @weapp-vite/wxml@0.0.4
  - @wevu/api@0.4.6
  - @wevu/web-apis@1.5.3
  - rolldown-require@2.1.6
  - vite-plugin-performance@2.1.6
  - weapp-ide-cli@6.4.6
  - wevu@7.12.0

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

- fix(weapp-vite): 状态保持 HMR 只保留模板和样式产物的内容指纹，避免缓存完整编译产物导致首次 HMR 内存占用异常增长。

- fix(weapp-vite): 移除 WXSS 产物顶部微信 iOS 不兼容的 charset 声明。

- fix(weapp-vite): 压缩 ES5 最终产物时在同一次 SWC 降级中启用标识符重命名，避免压缩后注入的 helper 与 ES5 重写产生的标识符以完整名称逐 chunk 保留，导致 `weapp.es5` 产物明显膨胀。

- fix: Teleport 基础库版本提示改为按项目配置判断并只提示一次。

  编译器现在读取 `project.config.json` / `project.private.config.json` 的 `libVersion`（私有配置优先）：满足 `>= 2.26.1` 时不再输出 `WV1010`；低于门槛或 `latest` / `trial` 等无法静态判断的别名，同一次构建只提示一次。

- fix(weapp-vite): 修复微信小程序组件的 scoped 样式失效

  构建微信小程序时，模板和 WXSS 使用同一个作用域 class，避免生成微信组件不支持的属性选择器。

- Updated dependencies:
  - @weapp-core/constants@0.6.1
  - @weapp-core/init@6.1.5
  - @weapp-core/logger@3.2.5
  - @weapp-core/schematics@6.3.5
  - @weapp-core/shared@3.5.1
  - @weapp-vite/acceptance@0.2.5
  - @weapp-vite/ast@7.11.1
  - @weapp-vite/eslint@0.3.5
  - @weapp-vite/hmr@0.3.5
  - @weapp-vite/i18n@0.3.6
  - @weapp-vite/language-service@0.1.5
  - @weapp-vite/mcp@2.2.6
  - @weapp-vite/miniprogram-automator@1.5.5
  - @weapp-vite/tailwindcss@1.1.5
  - @weapp-vite/volar@2.2.5
  - @weapp-vite/web@2.2.5
  - @weapp-vite/wxml@0.0.3
  - @wevu/api@0.4.5
  - @wevu/web-apis@1.5.2
  - rolldown-require@2.1.5
  - vite-plugin-performance@2.1.5
  - weapp-ide-cli@6.4.5
  - wevu@7.11.1

## 7.11.0

### Minor Changes

- feat(react): 增加抖音 Render Mode V2 原生 DOM renderer 配置与后端，保留 legacy 默认行为。

  同步发布共享 constants 的公开直接依赖包，确保依赖范围随新增 renderer 常量一起更新。

- feat(weapp-vite): 为构建输出路径增加 [subpackage] 占位符，支持根据资源或代码所属分包自动生成分包目录，并让 build.assetsDir 与 chunkFileNames 参与该路径解析。

  同步更新 create-weapp-vite 的模板依赖，保持与 weapp-vite 发布版本一致。

  提前解析显式 assetFileNames 模板以保持 CSS 资源引用正确；遵循 preserveSymlinks 统一来源路径身份，并拒绝去重资源落入其他消费者无法访问的分包。

  按最终 JS/CSS 消费者校验同一物理资源的跨包引用，覆盖静态共享 chunk、聚合样式与独立分包访问边界；公共资源配置继续由 bundler 原生发射。

  同步补齐 headless 的 getImageInfo 包内资源读取，使同一运行场景与真实微信 IDE 一致。

- feat(wevu): 为 SFC 增加可选的抖音 Render Mode V2 原生 DOM 编译与渲染，默认保持 legacy。

  通过 `weapp.wevu.renderer` 选择 `legacy`、`auto` 或 `native-dom`。TT 的 auto 在首次 setup 前检测文档能力，缺失时使用原模板；原生路径使用 Wevu 响应式与调度器驱动节点更新，不调用 setData。React 与 Wevu 共享平台能力探针和原生组件创建契约。

  首版支持同步 setup 的 SFC、条件、列表、插槽、组件 props/emit/model、style 清理、事件与卸载；未适配的组合明确报错。真实 TT runtime 验收待补。

### Patch Changes

- chore(deps): 升级 AI SDK、Babel、Vue 插件、通信依赖及构建工具，并同步工作区 catalog 和 create-weapp-vite 内置模板数据。

  weapp-vite 使用 Babel 8.1.2 与 rolldown-plugin-dts 0.30.2；automator 使用 ws 8.23.0，VS Code 扩展同步 1.146.0 类型声明。迁移 plugin-vue 6.0.11 的 Oxc 上下文补丁，并刷新父依赖允许范围内的 @hono/node-server 至 2.1.8，消除两条新增安全通告。

  验证默认环境更新为 Node 26.13.1 与 Rust 1.100.0，保留公开 Node 支持下限；Node 支持矩阵补齐 latest-26 并修复 Node 24 selector 与默认版本的耦合。TypeScript、local-pkg 和 Vite/Rolldown/Vite+ 保留已验证组合，兼容性决策见本轮升级记录。

- fix(weapp-vite): 修复启用 `weapp.es5` 时，`appPrelude.webRuntime` 和用户 prelude 注入代码仍包含现代 JavaScript 语法的问题。

  将 ES5 降级统一放到最终产物处理阶段，覆盖 `require`、`entry` 和 `inline` 三种 prelude 模式，以及以 asset 发出的 `app.prelude.js`，避免可选链、箭头函数和块级变量声明遗漏转换。同时保留 sourcemap 和增量构建所需的标记注释。

- fix(weapp-vite): 补齐模板依赖分析直接使用的 @vue/compiler-core 运行时依赖，避免依赖提升缺失时 CLI 和下游构建无法启动。

- fix(weapp-vite): 修复 ES5 最终产物压缩及请求 runtime 初始化顺序

  修复启用 `weapp.es5` 时最终 SWC 降级重新展开压缩代码的问题，并保留小程序配置合并中的降级及用户插件；保留每个输出的紧凑打印配置，覆盖 prelude、JS asset、源码映射及多轮构建。

  修复独立分包将请求 runtime 与页面合并时 installer 提前执行的问题，复用源码安装时机同步局部绑定。

- fix: 修复嵌套文本格式化引入可见空白、setup 初值到达前创建子组件产生属性类型警告，以及外部 script setup 导入组件时路径解析错误的问题。覆盖普通 setup 和纯数据规则下的首帧交付，同步 headless 的宿主属性语义，并补充作者复现与审查边界的真实 DevTools、headless 回归验证。

- fix(hmr): 恢复微信 WebView 安全脚本的状态保持 HMR，隔离旧构建与旧客户端的交付确认，并保留编译失败后的已发布基线。模板或样式无法可靠应用时自动切换 classic，支持后续编辑、源码恢复及配置重启；同步完整 HMR 验收入口和公开指引。

  修复外部 Vue 模板与原生 XML 扫描的语法归属，保留合法 void 元素和组件依赖；将 Tailwind 新增内容文件的稳定扫描输入纳入发布身份，防止字节写出与来源确认脱节。

  IDE 尚未连接时，脚本保存及源码恢复仍发布完整开发产物，不再等待不存在的初始模块执行确认；连接后继续使用状态保持更新。

  在线降级先关闭 IDE 局部脚本热载，同时保留资产保护至完整发布，避免 ESM 模块交接期间读取旧导出；退出与取消仍恢复用户请求配置。

  原生 Vite 与 Vite+ 宿主在监听端口确定、最终控制文件发布后才报告开发产物就绪，避免首次连接或消费者读取与控制文件重写竞争。

- fix(weapp-vite): 修复合法 Vue void 标签导致自动组件登记中断的问题，保留原生模板依赖、脚本限制与外部模板路径定位；修复动态布局字符串默认值的属性转义，并补齐布局示例的首屏属性配置。

- fix: 同步发布 Teleport 配置支持及依赖 `@weapp-core/constants` 的公开包，确保发布后的依赖版本范围保持一致。

- Updated dependencies:
  - @weapp-core/constants@0.6.0
  - @weapp-core/init@6.1.4
  - @weapp-core/logger@3.2.4
  - @weapp-core/schematics@6.3.4
  - @weapp-core/shared@3.5.0
  - @weapp-vite/acceptance@0.2.4
  - @weapp-vite/ast@7.11.0
  - @weapp-vite/eslint@0.3.4
  - @weapp-vite/hmr@0.3.4
  - @weapp-vite/i18n@0.3.5
  - @weapp-vite/language-service@0.1.4
  - @weapp-vite/mcp@2.2.5
  - @weapp-vite/miniprogram-automator@1.5.4
  - @weapp-vite/tailwindcss@1.1.4
  - @weapp-vite/volar@2.2.4
  - @weapp-vite/web@2.2.4
  - @weapp-vite/wxml@0.0.2
  - @wevu/api@0.4.4
  - @wevu/web-apis@1.5.1
  - rolldown-require@2.1.4
  - vite-plugin-performance@2.1.4
  - weapp-ide-cli@6.4.4
  - wevu@7.11.0

## 7.10.0

### Minor Changes

- feat(skills): 按 npm 包职责分发消费项目 skills，保留仓库单一正文源并随包携带完整引用；支持 pnpm 原生按直接依赖发现、批准与受管链接生命周期。脚手架、兼容安装入口和文档改为按模板选择技能，不再默认全量安装，并校验技能归属、构建缓存及发布变更检测。

  补齐四个消费技能的精简任务入口、输入输出和缺依赖时的可达诊断；逐项区分自动验证、AI 评估、人工确认与未验证，保留执行失败及授权边界。维护侧新增受控候选案例、反馈与证据契约，接入既有检查，不向消费包发布维护用例或新增统一 CLI。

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

- fix(weapp-vite): 保留普通 WASM `?url` 的自定义资产命名规则，并校验主包初始化资源不能落入 Worker 目录。

- fix(weapp-vite): 消除 Worker 与主包共享 WASM 资产时的重复发布警告。

- fix(wevu): 修复模板内联事件错误读取 reactive 对象的 `.value`，恢复独立区域的展开和收起，并保留 ref 赋值与作用域插槽事件行为。

- fix(weapp-vite): 修复测试产物遇到解析器注册文件系统根目录监听时递归扫描整盘的问题，避免 Windows 受保护目录触发 EPERM，同时保留显式源码依赖的内容失效检测。

- fix(weapp-vite): 修复第三方依赖在模块初始化期调用 `atob` / `btoa` 时的 polyfill 注入时序问题。

  引入 `stream-markdown-parser` 等依赖后，其内联的 `entities` 会在模块顶层同步调用 `atob` 解码常量。此前这类纯函数要等 Web runtime installer 在 chunk 末尾执行后才可用，模块初始化期会抛出 `atob is not initialized`。现在 `atob` / `btoa` 在 chunk 顶部即落地真实 polyfill，行为与 `@wevu/web-apis` 的实现对齐，installer 不会覆盖已可用的实现。自动注入的依赖识别同时补充了 `stream-markdown-parser`，仅依赖该包也能启用 Web runtime globals。

- fix(weapp-vite): 补齐 ky 等依赖在模块初始化期的 Web runtime globals 注入与能力探测。

  ky 会在模块顶层缓存 `Request` / `ReadableStream` / `AbortController` 等能力探测结果，并通过 `globalThis.X` 读取构造器。此前自动识别白名单不包含 ky，成员访问形式的目标推导也会漏掉这些引用；installer 执行前的构造器还会抛出 `X is not initialized`，使顶层能力探测被异常中断并缓存结果。现在仅依赖 ky 也会启用注入，`globalThis.X` 形式的引用可被正确识别；三个构造器在 chunk 顶部即可构造，探测正常完成且结论与真实 polyfill 能力一致。installer 之后绑定自动转发到真实实现，globalThis 上的兜底值由 installer 替换。

- fix: 更新微信内置组件识别清单。更新组件库自动导入清单，并同步脚手架依赖版本。

- Updated dependencies:
  - @weapp-core/constants@0.5.4
  - @weapp-core/init@6.1.3
  - @weapp-core/logger@3.2.3
  - @weapp-core/schematics@6.3.3
  - @weapp-core/shared@3.4.3
  - @weapp-vite/acceptance@0.2.3
  - @weapp-vite/ast@7.10.0
  - @weapp-vite/eslint@0.3.3
  - @weapp-vite/hmr@0.3.3
  - @weapp-vite/i18n@0.3.4
  - @weapp-vite/language-service@0.1.3
  - @weapp-vite/mcp@2.2.4
  - @weapp-vite/miniprogram-automator@1.5.3
  - @weapp-vite/tailwindcss@1.1.3
  - @weapp-vite/volar@2.2.3
  - @weapp-vite/web@2.2.3
  - @weapp-vite/wxml@0.0.1
  - @wevu/api@0.4.3
  - @wevu/web-apis@1.5.0
  - rolldown-require@2.1.3
  - vite-plugin-performance@2.1.3
  - weapp-ide-cli@6.4.3
  - wevu@7.10.0

## 7.9.0

### Minor Changes

- feat(weapp-vite): 支持微信小程序通过 `?init` 初始化 WASM 模块。

### Patch Changes

- fix(weapp-vite): 修复微信小程序 WASM `?init` 插件的 host 插件槽绑定。

- Updated dependencies:
  - @weapp-core/constants@0.5.3
  - @weapp-vite/ast@7.9.0
  - @weapp-vite/i18n@0.3.3
  - @weapp-vite/language-service@0.1.2
  - @weapp-vite/mcp@2.2.3
  - @weapp-vite/web@2.2.2
  - @wevu/web-apis@1.4.3
  - wevu@7.9.0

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

- fix(weapp-vite): 修复 classic HMR 交接期间原生样式保存事件未传递到主构建的问题，保留辅助模块图的文件更新观察并隔离第三方插件生命周期。

- chore(deps): 升级小程序样式引擎、SWC 和浏览器测试依赖，同步脚手架生成的依赖版本。Tailwind compiler 升级到 5.7.1，采用上游动态透明度修复，并同步普通及固定版本配置。

  独立 Sass 升级到 1.108.0；sass-embedded 暂保留 1.107.1 并限制低于 1.108.0，避免官方 Windows 发行包缺少编译器文件导致构建失败。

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

- fix: 修复 classic dev 辅助模块图重复执行第三方插件生命周期，以及增量重建丢失 `require.async` 分包目标和传递依赖的问题。补充分包 SQLite 的真实查询、稳定重建与删除恢复回归。

- fix(weapp-vite): 修复启用原生插槽上下文时，应用外壳和无脚本 Vue 布局的模板事件缺少对应组件处理方法的问题，并补齐 owner 所需运行时能力及构建重建支持。

  移除 API 映射中结果相同的冗余名单查询，让诊断专用数据可从运行时裁剪，保留原有跨平台映射、adapter 和诊断行为。

  修复 watch 扫描平台配置目录时子文件被删除导致构建报错的竞态，保留根目录和其他文件系统错误。同步流适配器的 4.5.1 版本契约及状态布局回归。

- fix(weapp-vite): 修复原生组件 npm 包引用普通依赖子路径时漏发入口的问题，按包合并所需入口并一次构建；补全缓存校验，并在构建失败时等待同批任务结束。

- feat(wxml): 新增可在 Node 和浏览器运行的多平台模板解析与序列化包

  支持保留原文的受控编辑、完整源码范围、裸属性和脚本边界。统一构建、语言工具、Web 和 simulator 的模板解析基础，并提供与 htmlparser2、dom-serializer 对照的可复现性能基准。

- fix(compiler): 统一 uni-app 条件编译在普通转换、组件元数据和开发资产刷新的输入，按声明的块类型处理外部 SFC 模板、脚本和样式，避免被平台裁剪的组件残留引用导致发布产物缺件。补充 Vue 资产阶段和代码重写的 HMR 观察数据，复用会话内的纯内容分析，减少未变化组件的重复工作。

  区分组件导入分析的成功空结果与解析失败，并为 JSON 宏提供明确的静态分析标记；开发构建仅复用已证明静态的配置事实，动态配置继续逐轮求值。

  原生组件资产按当前逻辑入口图发布，避免普通脚本导入残留孤立模板和 JSON；组件路径映射与构建代次的入口发射分开管理，静态与动态入口共享本代去重账本，完整重扫后仍保留所需的共享组件产物。无脚本布局依据当前父入口、布局依赖和实际 JS 资产确认归属，保留模板、JSON 和样式的完整发布。

  完整入口扫描与局部扫描分别记录本代发射统计，避免异步新事件污染上一代的观察值。uni-app 的纯兼容转换结果使用会话内有界缓存，实际源码仍逐代读取；本地组件候选路径的存在性检查在单代合并，下一代、注册变化和失败继续重新观察，不跳过与内置标签同名的本地组件。

  普通脚本的归属检查与同步输入通知共享本次真实路径解析，发布阶段沿用通知捕获的输入身份，避免冻结输入因符号链接随后改指而错配。路径事实不跨操作或异步边界保留。

  外部组件的输出路径规划在同一同步作用域内复用成功的目标、父目录及配置根解析，保留缺失路径的重新探测、相对路径 override 和作用域结束后的符号链接、配置更新。

- fix(weapp-vite): 在轻量插件上下文缺少告警方法时继续执行 Tailwind 构建。

- fix(wxml): 修复带引号属性相邻时的解析与受控编辑，按微信、支付宝官方编译器的词法结果在 legacy 与 xml 方言中保留这一合法写法，保留属性顺序、重复项和源码范围。方言选择继续区分宿主转义与实体行为，不作为严格 XML 合规开关。

  语言服务的分析与模板格式化接入实际平台的方言和原文标签配置，支持通过 syntax 显式覆盖，保留公开无平台词法接口的 XML 兼容行为；格式化保留 legacy 属性转义与脚本原文，诊断继续映射到原始源码。

  京东与 QQ 分别默认识别 jds、qs 脚本正文及对应语言服务文件扩展名，避免脚本中的伪标签进入模板树，同时保留其他平台同名自定义组件的普通节点语义。补充全平台离线语料、固定种子组合、严格覆盖率及宿主与 simulator 回归入口，明确冻结范围与尚待验收的门槛。

  修复京东原生模板的 JDS 依赖遗漏：按平台登记原生模块，保留 `.jds` 文件、递归依赖及模块正文，模板清理、编辑、引用检查和 scoped style 使用同一边界；其他平台的同名组件继续按普通节点处理。京东通用脚本编译仍使用既有 WXS 配置。

  优化普通成员路径绑定、脚本字符串和 XML 属性解码，实体引号查询限制在已声明的长度窗口内，减少重复扫描与不必要的词法状态分配；保留复杂表达式回退、原始范围和错误诊断。

- feat(wxml): 新增平台无关模板核心与声明式方言预设，保留编辑上下文并统一模板消费配置；提供冻结主线性能对照，去重相同测量任务并增加快速诊断与组合验收入口。

- Updated dependencies:
  - @weapp-core/constants@0.5.2
  - @weapp-core/init@6.1.2
  - @weapp-core/logger@3.2.2
  - @weapp-core/schematics@6.3.2
  - @weapp-core/shared@3.4.2
  - @weapp-vite/acceptance@0.2.2
  - @weapp-vite/ast@7.8.1
  - @weapp-vite/eslint@0.3.2
  - @weapp-vite/hmr@0.3.2
  - @weapp-vite/i18n@0.3.2
  - @weapp-vite/language-service@0.1.1
  - @weapp-vite/mcp@2.2.2
  - @weapp-vite/miniprogram-automator@1.5.2
  - @weapp-vite/tailwindcss@1.1.2
  - @weapp-vite/volar@2.2.2
  - @weapp-vite/web@2.2.1
  - @wevu/api@0.4.2
  - @wevu/web-apis@1.4.2
  - rolldown-require@2.1.2
  - vite-plugin-performance@2.1.2
  - weapp-ide-cli@6.4.2
  - wevu@7.8.1

## 7.8.0

### Minor Changes

- feat(create-weapp-vite): 为多平台模板、样式与脚本模块提供统一的语言诊断、格式化和编辑器能力。

  新增共享语言内核，统一九种模板语言、原生样式和 WXS/SJS/KS/filter 的平台归属、作用域及模块引用。项目通过 `weapp.language` 配置按文件覆盖；CLI 与 VSCode 复用同一份离线平台资料和分析结果，提供语法与平台限制诊断、补全、悬浮、跳转、引用和重命名，不新增完整模板类型检查器。

  格式化保留模板文本、属性值、实体、引号、顺序与显式闭合形式，原生脚本采用方言校验与 AST 等价保护；全部候选文件通过检查后才写入，源码变化或非法输入会拒绝覆盖。保留 `formatWxml` 入口，新增通用格式化与组合 lint 命令。生成项目同步多平台文件关联、唯一格式化提供者和检查脚本，Wevu 保留专项 ESLint，Stylelint 扩大原生样式范围。

  项目文件扫描统一 Windows 路径表示，并将忽略规则查找限制在所属项目内，避免混合路径分隔符导致格式化命令无法结束。

  构建的脚本模块格式与标签属性按平台描述统一处理，修正抖音 SJS 的 CommonJS 输出和百度 import-sjs 的 src/module 属性。支持范围以公开矩阵与静态、CLI、VSCode host、构建回归为准，不代表已完成真实小程序 IDE runtime 验收。

### Patch Changes

- fix(compiler): 关闭编译会话时先排空其上下文中的开发控制器与监听器，再释放共享资源，避免 classic HMR 交接后的监听器继续访问已删除的项目目录；保留并去重清理错误。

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

- fix(vite): 统一 classic 开发宿主与编译会话的根目录，避免 Windows 短路径或目录别名导致文件监听登记使用不同的路径身份，同时保留 `preserveSymlinks` 配置。

- fix(types): 修复双格式入口的类型声明映射，为 CommonJS 提供匹配的声明，并保持 Volar 默认插件在 import 与 require 下的类型一致。

  补齐 Volar 公开声明所需的 Vue 编译器和 TypeScript 依赖，确保隔离消费者可解析完整的插件上下文和 SFC 类型。

  i18n 显式引用共享的平台类型，保持原生 Page、Behavior 与标识符的类型身份，使公开入口可在严格 Node 和 DOM 环境中使用。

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

- feat(create-weapp-vite): 精简默认模板选择，并提供内置小程序规则与格式预设的 Vite+ 工程。

  默认展示原生、Wevu、Wevu + TDesign、TailwindCSS、TDesign、Vant 六个模板；React、多平台、插件和组件库移入更多模板，原模板名、显式创建命令与 API 保持兼容。模板选择后独立选择工具链，默认继续使用 wv。

  Vite+ 项目接入新发布的 `@weapp-vite/oxlint` 与 `@weapp-vite/oxfmt`，提供 lint、format、check 脚本与对应编辑器配置；Wevu 保留 Vue 模板专项 ESLint，React 预设补充 hooks 规则，样式继续由 Stylelint 检查。小程序 runtime 与 Wevu API 规则可在普通 Oxlint 项目复用，Oxfmt 预设可单独使用。

  标准 Oxfmt 预设保留 WXSS 的 CSS 关联并忽略 WXML。`weapp-vite-format --write`、`--check`、`--check-all` 将 Vite+ 与安全 WXML 适配器组合，按实际项目 `fmt` 配置及文件 overrides 处理标签空白，保留文本、插值、属性值、内联 WXS 和自闭合语义。生成项目的 format/check 脚本均包含适配器，单独的 `vp fmt` 不代表 WXML 已检查。

  工具链固定配对升级为 Vite+ 1.2.0 与 Vitest 5.0.4，并同步 core alias、严格 peer 和 workspace 约束。已有工作区保留根配置所有权，综合检查与 WXML 适配器遵循根 lint/fmt 策略。模板在发布前准备完整格式化副本，创建时核验内容摘要，保留用户自定义 AGENTS.md；创建和安装时不会隐式运行格式修复。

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
  - @weapp-core/init@6.1.1
  - @weapp-core/logger@3.2.1
  - @weapp-core/schematics@6.3.1
  - @weapp-core/shared@3.4.1
  - @weapp-vite/acceptance@0.2.1
  - @weapp-vite/ast@7.8.0
  - @weapp-vite/eslint@0.3.1
  - @weapp-vite/hmr@0.3.1
  - @weapp-vite/i18n@0.3.1
  - @weapp-vite/language-service@0.1.0
  - @weapp-vite/mcp@2.2.1
  - @weapp-vite/miniprogram-automator@1.5.1
  - @weapp-vite/tailwindcss@1.1.1
  - @weapp-vite/volar@2.2.1
  - @weapp-vite/web@2.2.0
  - @wevu/api@0.4.1
  - @wevu/web-apis@1.4.1
  - rolldown-require@2.1.1
  - vite-plugin-performance@2.1.1
  - weapp-ide-cli@6.4.1
  - wevu@7.8.0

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

- feat: 支持在微信小程序中使用 Fetch 响应流和 EventSource。

  `@wevu/web-apis` 与 `wevu` 支持增量 UTF-8 解码、标准流消费和取消，以及 SSE 事件解析与重连，可复用 Web 的 Fetch 响应流和 `EventSource` 写法。

  `weapp-vite` 在第三方模块执行前注入所需构造器，避免依赖在初始化时找不到相关 API。

  宿主缺少早期真实 HTTP 状态码或分块 API 时，会明确报告能力限制；普通缓冲请求和现有 Wevu 入口继续可用。

### Patch Changes

- fix(dev): 修复开发命令关闭和 IDE 配置恢复问题。

  在 stateful HMR 降级到 classic 首次构建期间关闭开发命令，不再循环等待，监听器会完成释放并恢复 IDE 私有配置。

  配置重启期间也能正常关闭，清理失败和尚未恢复的启动错误继续报告；普通配置或编译错误仅在后续构建成功后解除。

  再次启动时恢复已确认退出进程遗留的 IDE 配置占用记录，并保留用户修改；活跃进程、旧版或损坏记录仍提供明确诊断与恢复指引。

  修复 Windows 配置锁竞争中的瞬态 `EPERM` 和删除冲突，在原有时间预算内重试；持续权限故障仍报告原始原因，也不会误删其他活跃进程的记录。

- fix(hmr): 修复开发重启、热更新和跨平台文件监听问题。

  classic 开发模式会等待启动期间收到的源码修改构建完成后再报告就绪；配置重启和共享脚本更新后的发布诊断正确关联已保存源码，符号链接下也能识别来源。

  Vue 源码、共享样式和编译辅助文件的延迟通知不再重复发布产物；修复 macOS 目录监听就绪后遗漏辅助文件首次写入的问题，并减少启动扫描的监听资源占用。

  修复 stateful HMR 的 CommonJS 分块中动态 `import` 加载失败，保留异步加载、模块缓存、共享状态和异常拒绝语义；classic 完整重扫期间修改应用配置后，已移除页面不再残留产物，独立分包、插件和首次构建仍保持各自的入口边界。

  修复 Windows 首次轮询将未修改文件误报为变更的问题，保留 UNC 路径身份，并限制逻辑模块实现 chunk 的文件名长度。生产监听继续使用 Chokidar；Parcel 仅供仓库开发对照，不提供公开切换配置。

  监听初始化或关闭失败时保留真实错误，WXML 处理失败后仍回收已创建的资源；生产 watch 的诊断使用最终输出的脚本内容，并在关闭时释放相关内存。

- fix(css): 修复热更新中的样式恢复、删除和产物保留问题。

  App 与页面样式恢复为原始源码后，生成相同的样式产物；内容未变化时不再重复写入。

  完整构建保留未变化页面仍在使用的 WXSS，增量更新仅处理本轮涉及的样式。

  仅修改脚本并移除最后一个 CSS 导入时，当前入口的原生样式正确接管 WXSS，并清除已移除的导入规则；无关入口及仍有 CSS 导入的入口保留完整样式。

  组件删除先于引用更新被监听到时，不再输出已经缺失的可选样式；同路径样式恢复后重新编译，其他读取错误仍正常报错。

  构建诊断分别展示增量失效数量和 classic 模式的实际编译数量，避免混淆两者的构建成本。

- fix(tooling): 改善构建诊断和脚手架依赖配置。

  开发、生产构建及保留模块的拆包分组提供可读计时标签，消除 Rolldown 关于缺少 `debugName` 的告警。

  修复诊断脚本在严格 TypeScript 检查下的类型错误，并明确 simulator 浏览器工具链使用的配置，避免无关应用的配置尚未准备时导致 Vue 转换失败。

  同步脚手架模板的 `@vue/shared` 依赖映射，让模板依赖清单与工作区配置保持一致。

- fix(compiler): 减少无属性冲突时生成的冗余计算状态。

  确认不会与 props 冲突的模板变量直接绑定，减少冗余 `computed`；同名 setup 状态保持隔离，无法确定是否安全的声明或导入仍保守处理。

  props 声明修改、恢复或重导出变化后，引用组件会重新编译。

- fix(web): 修复连续快速保存时恢复内容未触发 HMR 的问题。

  Web 开发模式默认使用 Vite 的写入稳定机制，避免内置监听器丢弃紧随上次更新的恢复事件。显式关闭监听、`awaitWriteFinish` 配置及其他监听选项保持有效，不修改调用方持有的配置对象。

- fix(web): 保留 data-* 完整表达式的原始值类型。

  编译模板与旧字符串模板的事件、组件事件、选择器和交叉观察器保留数字、布尔值、对象及数组，修复这些值被字符串化的问题；DOM 属性仍可按字符串查询，更新、移除和重新连接时读取保持正确。

  HTML 属性名按 DOM 的 ASCII 大小写规则归一，避免 `data-itemName` 与 `data-item-name` 串值；SVG/XML 保留大小写敏感语义。

  模拟器的交叉观察器回调同样保留 dataset 原始值类型，与事件和选择器读取保持一致。

- Updated dependencies:
  - @weapp-core/constants@0.5.0
  - @weapp-core/init@6.1.0
  - @weapp-core/logger@3.2.0
  - @weapp-core/schematics@6.3.0
  - @weapp-core/shared@3.4.0
  - @weapp-vite/acceptance@0.2.0
  - @weapp-vite/ast@7.7.0
  - @weapp-vite/eslint@0.3.0
  - @weapp-vite/hmr@0.3.0
  - @weapp-vite/i18n@0.3.0
  - @weapp-vite/mcp@2.2.0
  - @weapp-vite/miniprogram-automator@1.5.0
  - @weapp-vite/tailwindcss@1.1.0
  - @weapp-vite/volar@2.2.0
  - @weapp-vite/web@2.1.0
  - @wevu/api@0.4.0
  - @wevu/web-apis@1.4.0
  - rolldown-require@2.1.0
  - vite-plugin-performance@2.1.0
  - weapp-ide-cli@6.4.0
  - wevu@7.7.0

## 7.6.0

### Minor Changes

- feat(weapp-ide-cli): 支持微信开发者工具 Stable、RC 与 nightly 多安装发现、登记和统一选择，默认使用本机最新 Stable，并提供串行多版本 E2E 矩阵与实际运行版本报告。矩阵采用非交互模式，将登录失效记录为需要重新登录并继续其他版本，允许单账号按需切换和补测。

### Patch Changes

- fix(weapp-vite): 对齐 @vitejs/devtools-kit 的可选 peer 依赖范围与当前构建链版本，避免安装 0.8.x 时出现错误的类型契约校验，并同步 create-weapp-vite 模板依赖契约。

- fix(weapp-vite): 修复 analyze 在配置加载前未初始化生产环境，导致报告保留真实生产构建已经裁剪的 HMR 代码、产物字节和内容哈希不一致的问题。分析与 build 使用相同的生产环境语义，保留自定义 mode。

- fix: 修复开发模式增删 app.vue 应用壳模板时，未修改的页面复用旧编译缓存，导致页面包装和组件引用未同步更新的问题。

- fix(hmr): 统一 Tailwind 与状态化 HMR 的文件输入捕获及原子保存核验，避免晚到的删除通知或短暂读取缺失撤销较新的源码输入；保留真实读取错误，并在来源订阅释放后停止未完成的捕获与更新通知。

- fix(weapp-vite): 修复开发构建及 classic 回退在路由监听器初次扫描完成前发布产物的问题，避免首轮构建后立即恢复页面目录时新增路由被静默忽略。复用同一监听器的构建等待统一的就绪状态，初始化错误保留原始异常，关闭会解除等待并幂等释放监听器。

- feat(automator): 完整吸收官方 miniprogram-automator 0.13.0 的公开协议、CDP、触摸字段和诊断能力。新增 `MiniProgram.send()`、共享连接的 `CDP()` 及可取消事件订阅；`changedTouches` 优先于保留的弃用别名 `changeTouches`，启动失败附带脱敏、有界的 CLI 输出。

  `Transport.close()`、`Connection.dispose()`、`MiniProgram.disconnect()` 与共享会话释放方法的返回值改为 `Promise<void>`，调用方应使用 `await` 确认关闭完成。断开立即拒绝未决 RPC，避免上游清理回归；并发清理共享结果，超时或释放失败保留资源归属及重试机会，同时保留业务错误与清理错误。

  headless 同步触摸传递、异步断开和已有真实语义的五个公开协议，CDP 与其他协议明确报告 `HEADLESS_PROTOCOL_UNSUPPORTED`。同步 IDE CLI、MCP、日志、doctor 与重连的等待边界及迁移文档。

- perf(weapp-vite): 减少默认 npm 构建中的重复依赖元信息读取，保持小程序包识别、显式 include、分包依赖和构建错误行为一致。

- perf(weapp-vite): 将页面本地组件发现改为每批最多 8 页的独立解析与读取，减少多页面冷启动的串行文件等待。按原页面和 import 声明顺序归并结果，批次全部任务终结后再传播首错；保留入口选择、缺失和读取失败语义，每次构建重新读取源码，不跨 context 或构建缓存结果。

- fix(weapp-vite): 修复 Windows 原生输出发布观察的目录键不一致，读取和等待发布时统一解析目录路径，避免反斜杠路径无法匹配已写入的输出范围，同时保留其他目录和旧构建代际的隔离。

- fix(hmr): 在复用 Vue 编译缓存时向当前构建重新声明 scoped-slot 脚本入口，避免 classic 回退后的后续构建删除仍被页面引用的插槽组件。

- fix(hmr): 微信开发启动时使用可靠的 classic 更新模式。

  微信开发者工具尚未提供可确认的状态保持 HMR 到完整重载的交接能力时，在开发启动阶段统一选择 classic，避免先安装状态保持运行时后无法可靠退出。保留 `auto`、`classic` 和 `stateful-experimental` 配置名称，并记录用户请求模式、实际模式和能力降级原因。

- fix(weapp-vite): 修复导入 Tailwind 入口的普通 CSS 和 Vue 样式在状态化 HMR 中触发完整重载的问题，保留页面状态，并继续通过原生构建管线处理 scoped 样式、PostCSS 和资源 URL。快照输入、依赖或样式入口在编译期间变化时，仍会安全执行完整重同步。

- fix(hmr): 修复 classic 热更新在共享模块路径转换前裁剪发布图，导致后续样式或模板更新重新写出无效共享导入路径的问题。

- fix(weapp-vite): 修复 classic 开发模式在配置重启期间关闭 watcher 后仍创建新构建监听器的问题，关闭会等待并释放在途重启的资源。

- chore(deps): 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@vitejs/devtools, @vitejs/devtools-kit, eslint, happy-dom, sass, sass-embedded。命名 catalog 变更键：无。

- fix(hmr): 修复开发监听中空目录删除后未释放自身监听器的问题，确保目录自身读取确认不存在时及时清理旧目录和原生句柄，避免依赖后续父目录通知。

- fix(weapp-vite): 修复开发监听期间目录删除重建后丢失文件事件、旧文件订阅误删同路径新文件以及同步取消监听后残留资源的问题，并将修补后的文件监听依赖打包发布，使安装后的开发服务使用同一生命周期修复。

- fix(weapp-vite): 修复回退 classic 后连续修改工具类时全局编译样式未刷新的问题。watch 与 classic 快照共用编译内容依赖判断，并冻结本轮内容源码、App 样式输入及样式交付计划，避免快速连续保存使分类与实际编译使用不同版本；构建诊断不再覆盖编译器样式归属，失败交付会在下一次保存时重试，纯事件逻辑修改仍保留局部构建。

  完整快照在清空输出缓存并重发全部资源后，将同一完整发布事实传给 JSON、模板与产物归属管理，正确删除已经移除的共享模板；仅重发全部脚本或重试全局样式时仍保留增量产物。

  统一 classic 构建元数据与发布清单使用的输出完整性判断，避免工具类修改重发全部脚本时，未变化且未重新发射的原生 `app.json` 被误判为已移除。

  原生插件 watcher 在样式刷新及发布记录收尾完成后才结算当前更新计划，并等待收尾完成再启动下一轮构建；刷新失败保留编译器与样式依赖的重试事实，避免连续保存串用不同轮次的发布状态。

  Tailwind 已解析的内容扫描范围登记到同一配置代际，未被脚本导入、仅供 `@source` 扫描的文件在修改、删除与恢复时也进入现有 classic 快照队列。范围沿用上游正向及排除规则，输出目录与范围外文件不会触发构建；冻结生成复用保留同一份来源规则，旧入口释放不会清除新入口的归属。

  Tailwind 的 classic 与状态化更新共用 raw 编译器返回的实际来源计划，显式 `@source` 不再被默认根或新增文件的扩展名判断扩大。已声明 glob 内首次新增的文件继续更新，范围外及被排除的文件保持不参与扫描。

  App.vue 模板从有到无或从无到有时按应用壳注册拓扑变化执行完整原生快照，成功写入后由同一产物清单移除旧应用壳文件；模板文本、脚本、样式及配置的普通修改仍使用局部构建。

- fix(hmr): 修复 classic 配置重启期间关闭原开发构建句柄可能死锁的问题。替换代构建显式保留自己的 sidecar 资源，确保完整关闭已清空监听器登记时，仍能取消迟到的资产扫描并完成清理。

- fix(hmr): classic 回退仅为原生 CommonJS 入口添加旧会话缓存保护，保留 ESM 的顶层导入、导出及依赖加载语义，避免 ESM 项目在回退后生成无法解析的脚本。

- fix(hmr): 修复热更新回退 classic 期间再次保存导入样式可能丢失的问题。首次构建写盘后、依赖图尚未就绪时，由同一文件监听器接收并排队后续更新，待首构完成后核验归属并发布最新产物，同时避免合成刷新造成重复交付。

- fix(hmr): 统一 classic 首构的输入观察和侧车文件交付，避免已消费的启动通知、页面通知和样式删除重复触发完整发布。配置保存直接切换到新的构建代次，持续观察加载期间的再次保存，避免先按旧配置发布后再重载。状态保持热更新回退时先释放旧监听，再建立 classic 的输入观察；关闭和重启失败时完整释放本会话资源并保留原始错误，继续支持后续页面、源码和外部依赖更新。

  SFC 外部模板、脚本及原生样式读取复用统一输入版本及会话归属校验，拒绝迟到的旧内容覆盖较新的监听输入，同时保留快照、原始读取异常和真实输入漂移的完整重同步行为。编译器原样传出自定义 SFC 读取器的异常，保留重试及重新同步所需的错误身份；默认文件读取失败继续提供中文文件上下文，并保留原始原因。

- fix(hmr): 配置重启后的新代监听器尚未完成初始扫描时，开发会话关闭会先取消本代就绪等待，继续通过原有流程释放资源，避免控制器与监听器相互等待直至超时。扫描完成或失败后解除短期归属，并保留原始扫描错误与完整资源关闭顺序。

- fix(weapp-vite): 修复 classic 开发会话在配置重载后关闭时，错误复用上一代清理结果而遗留独立分包依赖和订阅的问题。新一代只包含依赖元数据时仍执行完整清理，同时保留原始关闭错误、重复关闭语义和项目间资源隔离。

- fix(hmr): 修复热更新回退 classic 后在配置重载期间退出可能遗漏开发会话的问题。完整关闭始终等待当前会话及其在途重启，防止退出后重新创建文件监听器。

- fix(hmr): 修复 classic 模式启动或配置重载后立即关闭开发命令时，新一代文件监听器尚未就绪导致关闭等待超时的问题。关闭仅终结当前代的就绪观察，不再登记已关闭的构建代或回放历史事件；同时保留原始监听错误、清理错误与原有超时限制。

- fix(hmr): 修复自动回退 classic 后编译器仍沿用状态保持选项、独立分包配置保存未触发更新，以及 App 模板移除后恢复时遗漏组件产物的问题。忽略构建生成的类型支持文件，避免初次构建完成后触发多余的全量重建。WXML 转换和验证的 JSON 依赖按其已登记的用途更新，验证错误保留原始失败并支持修正后恢复。

  修复 Vite 与独立构建共享文件轮询时，关闭其中一个 watcher 会误删其他订阅的问题；频率切换失败时保留已有订阅，避免回退交接后丢失后续文件更新。

  Vite 和 Vite+ 在重建宿主前等待旧 watcher 完全关闭。独立分包发布按本轮实际发射集合登记归属，避免连续保存时丢失文件记录，导致移除引用后仍残留旧组件产物。

- perf(weapp-vite): 按实际命令执行加载构建、上传、IDE、MCP 与分析实现，使命令注册及对应帮助和参数校验阶段避免提前初始化这些功能依赖。

- fix: 修复原生 Less、Sass 样式在构建输出阶段重新启动已关闭的预处理池，导致开发命令退出后仍残留线程的问题。样式输入和依赖在每轮构建图阶段完成预处理并冻结，多个输出共享本轮结果，连续修改与 classic 回退后的构建继续独立更新；输出阶段发现新的未编译样式时明确报错，避免隐式启动无人管理的资源。

  保留源码插件输入、Sass additionalData 和嵌套导入的准确依赖归属，避免跨轮复用过期编译内容，并继续正确处理 public URL。预处理或样式清单收集失败时，先让 Vite 完成资源关闭，再保留原始错误。

  修复同份样式同时引用 public 图片和普通图片时，普通 URL 未指向原生资产的问题；保留 Vite 已生成的内联图片和资产引用，只恢复能够精确对应的 public URL，再依据当前输出的明确源码归属重定位独立资产，保留 query、fragment 及外部资源。

- fix(weapp-vite): 修复编译依赖、路径别名和路由变更导致的热更新失败

  共享 JSX 更新后再次修改页面时，编译器读取的组件解析、外部脚本和原生插槽元数据仍参与源码失效传播，但不再重复成为逻辑入口包装模块的脚本侧车导入，避免出现没有接受方的入口更新。

  原生组件摘要的热更新边界使用一致的真实路径核对源码、根目录和已登记入口，修复临时目录及符号链接项目中的误拒绝，同时继续拒绝根目录外或未登记组件。

  宿主组件解析依赖与编译器外部块依赖分别保存，修复仅更新 JSON 后丢失 barrel 失效边的问题；transform 与 bundle 通过同一入口替换 script、style、JSX 依赖及样式绑定。外部模板和样式切换或移除后，旧输入从模块图和样式图退出；模板、脚本不再错误登记为样式依赖。

  Web 自动路由由当前监听器统一发布页面增删和重命名结果，并依据已发布的路由签名决定是否刷新，避免重复文件事件重置刚完成的导航。自定义 `include` 扩大监听目录时，非路由模块仍保留 Vite 的删除通知与重新创建后的错误恢复。

  Web 服务启动时即注册路由监听，无需导入虚拟路由模块；页面增删由 sidecar 独占扫描与通知，避免 Vite 提前登记新增目录导致文件事件丢失。

- fix(hmr): 修复状态保持 HMR 在 DevEngine 返回 Noop 时丢失编译器已捕获的原生 Vue 样式与模板更新的问题，使用同一批次的冻结输入完成编译和恢复，并继续校验模板注册能力，避免仅因 JavaScript 没有补丁而遗漏视觉资源发布。

  完整输出写出期间源码再次变化时保守回退 classic，避免将新源码误记为旧产物的已发布基线而遗漏快速保存。

- fix: classic 更新在 tree-shaking 前编译当前有效注册图，避免局部共享 runtime 丢失仍被页面、组件或布局使用的导出。完整图不受代表入口或元数据优化裁剪，最终产物仍按字节去重并由构建器写出。

- fix(weapp-vite): 修复目录形式的全局组件声明在解析到 index 入口后，脚本产物仍沿用目录别名的问题；组件脚本与模板、配置、样式使用同一物理输出路径，并合并指向相同入口的目录与显式 index 声明。

- fix(types): 为网络默认选项和 wevu 构建配置提供不加载小程序宿主全局声明的类型入口，保留现有运行时 API 和完整宿主类型别名。weapp-vite 配置使用可序列化的默认值类型，提前拒绝编译产物无法保留的回调、正则和其他非 JSON 值，避免污染 Node/Vite 配置的 DOM 与全局类型。补齐公开声明的依赖闭包，并通过原生声明打包消除路径选项中不符合 NodeNext 的上游导入。

- fix(weapp-vite): 修正 Dashboard 报告公开类型经实现入口和类型聚合入口引入编译器配置、多平台全局声明与无关构建依赖的问题，保留现有报告字段和预算契约，让独立 NodeNext 严格类型消费者无需补装可选仪表盘宿主即可检查声明。

- fix(dashboard): 将仪表盘的 Hub 和 MCP 传输依赖交由可选 Dashboard 包安装，并从实际选中的 Dashboard 安装位置按需加载，保持现有仪表盘入口、认证及资源生命周期行为。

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

- fix(weapp-vite): 修复仅声明在 `devDependencies` 中的小程序组件包被误判为本地组件的问题。组件入口与 npm 构建复用同一候选规则，正确识别小程序包和显式配置的依赖，并保留普通开发工具、本地组件及 `legacy` 策略的分类边界。

- fix: 修复状态保持 HMR 回退 classic 或配置重启时与退出操作相互等待的问题。将单代资源释放与开发会话整体关闭分离，确保直接关闭公共 watcher 也会等待全部监听器和关联服务退出，并保留清理失败，避免退出卡住或微信 IDE 配置未恢复。

- fix(hmr): 修复原生 Vue 模板文本或注释更新在确定需要 classic 回退后仍先执行完整状态保持快照的问题，依据现有编译器块签名和模板语法树提前交接；比较基线仅随成功发布推进，表达式、结构、解析失败及混合编辑继续由正式编译保留原始错误。

- fix(weapp-vite): 在 Web HMR 扫描前刷新共享路由并失效应用配置缓存，确保删除后恢复的页面在重载前完成入口注册。

- fix(hmr): 保持 Tailwind 热更新与首次构建的扫描范围一致，避免纯脚本保存时扫描配置范围外的文件、额外生成样式并误触发 classic 回退。

- fix(hmr): 外部样式的 CSS 变量绑定发生替换、删除或恢复时，按注册能力边界直接切换到 classic，避免原生增量为空时遗漏脚本注册更新。保持绑定不变的普通样式更新继续使用现有热更新能力。

- fix(weapp-vite): 修复使用 Bun 运行 `wv dev` 时因误判 IPC 已断开而静默退出的问题，保留真实父进程断开后的资源清理行为。

- fix(weapp-vite): 修复 classic 开发模式增删 App.vue 模板及外部模板内容切换时页面脚本未随应用壳一起重编译的问题，保证页面运行时能力、模板和组件配置在同一快照发布，并在发布失败后保留原有基线以便正确恢复。

- fix(weapp-vite): 修复 CLI 构建本地分包 npm 时未向 `npm.buildOptions` 传入分包最终输出目标的问题，使自定义输出目录和跳过构建配置生效，同时保留未配置回调时的共享产物复制与缓存行为。

- fix(weapp-vite): 修复 classic 开发模式首次构建期间保存 `app.vue` 时，应用壳和页面包装使用不同源码版本的问题。首次构建固定 App 及外部块输入，中途修改按顺序进入下一轮构建，无需再次保存即可同步页面模板、组件配置和运行时渲染。

- fix(weapp-vite): 修复状态化 HMR 刷新时页面样式被旧编译资产覆盖并导致缺失依赖文件的问题，同时处理宿主并发替换样式文件的恢复竞态。

- fix(weapp-vite): 修复 Vue 组件与同名 TypeScript 模块共存时，导入的普通脚本被误识别为入口并生成多余根目录 chunk 的问题，统一入口解析与实际源码身份。

- fix(weapp-vite): 修复编译器拥有的样式侧车更新未沿页面快照路径传播，导致 stateful HMR 逻辑入口补丁无法应用的问题。

- fix(weapp-vite): 修复开发构建重复登记监听目录时吞掉页面新增、删除后恢复事件的问题。路由监听以源目录作为持久锚点，仅登记尚未覆盖的外部目录，页面根目录整体恢复后也能触发构建发布。

  WXML 根内依赖继续交由 Vite 监听，不再重复发起异步目录登记，避免 Windows 清理临时项目时出现未处理的文件权限异常。外部模板依赖保留独立监听与清理。

- fix(hmr): 保留 HMR 编译准备和交付资源的释放错误，独立尝试并等待所有清理操作；编译与清理同时失败时保留编译首错，交付释放失败后阻止后续交付，并让重复关闭共享完整的错误结果。

- fix(weapp-vite): 修复状态保持 HMR 资产刷新使用旧输入和重复生成样式的问题，保持原始源码、模块加载结果及资产加载器各自的所有权。刷新完成、拓扑交接和关闭均等待编译 preparation 释放，并保留构建与清理失败，避免未释放资源被记录为成功。

  已观察的 raw 资产按冻结时的读取归属，在 Vite 加载前后核对字节摘要与文件版本，并核验已登记的别名绑定。二进制资产、别名及 Vite 的 raw/url query 遵循同一批次输入；变化或删除时转入完整重同步，未消费的普通资产保持延迟准入，避免混合提交不同版本的样式和资产。

- fix(weapp-ide-cli): 修复非交互开发命令关闭日志转发后仍保留空闲自动化连接的问题，使开发进程能正常退出，同时保留其他会话正在使用的连接。

- fix: 为 app.vue 模板建立独立的 HMR 依赖边界，修改或移除 App shell 时发布完整原生构建，修复微信 IDE 保留旧 shell 内容的问题。

- fix(weapp-vite): 修复 Tailwind HMR 来源匹配在同一文件判断中反复解析相同目录并重复编译 glob 的开销。每个文件重新读取条目字段和真实路径，仅在本次判断内复用目录解析，并在批次内延迟复用纯 glob 编译结果；保留上游候选范围、隐藏文件、错误短路和回调后符号链接变化的行为。

- fix(hmr): 修复开发模式中源码已删除但 watcher 尚未撤销存在性缓存时，逻辑入口仍生成失效脚本导入的问题。删除防护优先遵循当前构建快照的源码及删除标记，未被快照持有的入口检查真实文件状态，避免旧缓存阻碍组件退休，同时保留已冻结构建输入的所有权。

- fix(web): 修复 Web 开发模式增删或恢复页面时入口缓存与路由扫描不同步的问题，确保浏览器重载后使用完整的新页面表，避免命名路由已更新却仍提示页面不存在。结构事件共用串行扫描与完整来源记录，避免重命名期间发布中间拓扑或遗漏同批小程序页面变更。原生 HMR 与路由 watcher 依据路由签名及源码指纹共享发布回执，避免同一次页面恢复重复重载，同时保留源码变化、发送失败及宿主替换后的正常通知。

- fix(hmr): 修复状态保持热更新完整重建或回退 classic 时旧样式编译池未释放的问题，在创建下一代编译池和关闭引擎前等待原生清理，避免开发命令退出时残留 Sass 子进程。

- fix(weapp-vite): 修复 stateful HMR 独立快照把内部原生侧车请求误判为外部 raw 资产的问题，侧车与原生入口共用冻结源码读取，避免同批次晚保存脚本造成构建失败。在资产提交时记录重叠保存的真实原生输入，收到延迟通知后通过完整构建持久化脚本，保留后续独立编辑的补丁更新。同时保留普通 raw/url 资产的字节与路径准入，并恢复同一快照 owner 的多个准入拒绝。

- fix(weapp-vite): 明确状态保持 HMR 的支持边界，将不支持的配置、入口及运行时变更交回 classic 更新，并通过原始 Wevu 注册契约区分框架包装器与不可替换的用户闭包；由编译器提供冻结输入对应的模板注册签名，模板及外部模板的注册变化转交 classic，保留纯脚本与样式更新；新增独立 HMR 构建、headless 和真实微信 IDE 验收入口，并按同一提交核对完整场景与资源收尾。

  修复 classic 外部模板修改和恢复时脚本依赖未同步失效的问题，避免新模板调用旧事件处理器；转换后的首次 classic 发布失败时停止开发会话并保留错误。

  修复原生开发命令回退 classic 后的配置重载，保留对外事件通道并分别释放每代构建资源，让后续保存、恢复与关闭继续生效。

  修复 Vite+ 在原生 TypeScript 转换前执行异步依赖分析时的解析错误，按宿主模块语言保留异步加载及分包路径改写。

- fix(weapp-vite): 状态保持 HMR 在发布脚本补丁前完成对应批次的样式提交，避免样式写入失败后仍发布补丁或通知已交付，并保持后续完整重同步恢复能力。

- fix(weapp-vite): 按照最终编译样式的实际字节变化统一判断热更新能力；样式新增、修改或删除时自动切换并保持 classic，避免状态保持模式已写出样式但微信 IDE 未更新计算样式。保留样式未变化的脚本补丁与模板、静态资源更新，并停止旧会话继续交付。

  删除可选相邻样式时同步清理样式归属，避免后续 classic 构建继续读取已删除的文件。

  Vite 宿主在同一开发命令中切换或重启时，保留上次成功发布的产物直到下一代原生写出完成；串行处理构建结束事件，避免首构回放及异步收尾覆盖后续更新的来源记录。

  交接或关闭期间的原生写出失败会保留原错误并阻止 classic 切换，避免将失败的资源释放误报为回退成功。

  关闭开发命令时避免构建控制器与共享 watcher 互相等待；并发关闭仍等待全部资源完成，并保留关闭失败。

  classic 会话临时关闭当前项目的 IDE 局部脚本热重载，避免依赖拓扑变化时与完整重载竞争；配置重启继续接管，开发命令正常关闭并成功释放资源后恢复原请求值，保留用户其他设置与开发者登录状态。

- fix(build): 修复独立分包构建误收集主包 Vue 页面附属资源的问题，避免 classic 回退后发布没有脚本和组件依赖的孤立页面；保留主包普通分包页面，并修正 Vue、TSX、JSX 后备页面发现时重复截断文件名的问题。

- perf: 完整入口重建时由 buildStart 统一准备独立分包输出，移除 options 阶段的重复子构建，并保留入口解析后最新源码、分包拓扑和失败发布语义。

- fix(weapp-vite): 修复 Vue SFC 自动导入组件时污染源码配置缓存的问题，避免共享模板热更新后保留已失效的组件绑定。

- fix: 修复 JSX/TSX 模板热更新绕过注册能力检查、导致页面数据与实际渲染不一致的问题。共享模板、内联事件、计算绑定和动态岛注册语义变化时切换为完整重载，纯方法脚本更新继续保留状态；跨文件静态展开同时沿用当前构建的冻结源码，避免读取后续保存的内容。模拟器增加显式编译模板注册与提交能力，避免仅修改磁盘文件就被误判为宿主模板已更新。

  修复 Wevu、Tailwind CSS 与 TDesign 模板的 npm 文件筛选，保留组件入口实际引用的 `type.js`、配置状态管理和语言包等完整传递依赖，避免 classic 完整发布存在悬空模块依赖；零售模板与示例使用显式媒体组件入口，并检查产物路径完整；脚手架同步提供修正后的模板。

  React 静态模板和 dynamic 模板更新目前均缺少经真实微信宿主验证的状态保留能力，统一按编译结果明确切换为 classic；解析错误与编译错误继续报告。请求的 HMR 模式配置保持原值，后续修改沿用本次开发会话的 classic 决策。

  React 自动渲染选择仅对编译器明确声明不支持的合法结构退回 dynamic；语法、内部编译和原生 bridge 错误保持失败并保留上一份完整模板，不再被包装成成功回退。

  原生 Vue 的 Patch 与 Noop 交付统一根据冻结源码判断模板和样式变化，避免 Tailwind 内容通知覆盖样式分类后继续发布旧 CSS；纯脚本修改仍保留无需视觉快照编译的路径。

  classic 开发发布以完整产物内容更新 App 入口，让微信开发者工具自动完整重载，避免后续 TSX 混合模板和脚本保存出现新事件逻辑配旧模板；保持用户原有热重载开关，stateful 支持的更新继续保留状态。

- fix(weapp-vite): 修复共享原生布局的逻辑入口误用父页面 JSON、模板及组件声明的问题，按实际布局源码身份读取侧车配置，保持重复构建的依赖归属稳定。

- perf(weapp-vite): 减少普通构建的启动加载：首次实际转换 WXS 时再加载 Babel 预设，首次读取及展开上传凭据时再加载环境变量处理依赖。保留 WXS 同步转换接口、各平台输出和上传环境变量的覆盖规则。

- perf(cli): 按实际命令延迟加载初始化、代码生成与可选仪表盘依赖，减少普通构建启动时的额外加载。

- perf(weapp-vite): 按需加载 lib 声明编译器，减少普通构建提前初始化声明生成依赖的开销，并保留 lib 模式的依赖监听、错误传播和宿主产物生成顺序。

- perf(weapp-vite): 仅在存在可读取的 WXS 依赖或实际生成 stateful HMR 宿主模块时加载对应 Babel 转换依赖，减少未使用转换功能时的初始化开销。

- perf(weapp-vite): 修复多页面构建中 fallback 页面逐个扫描全部已发布入口导致的平方级路径处理开销。每轮同步建立输出路径索引，并在生成逻辑入口及登记各角色依赖时复用同一同步操作的真实路径解析；下一轮重新读取输出映射和符号链接目标，保留增量与完整构建的一致性。

  移除 sidecar 协议中同一 owner/source 的重复路径解析，以及虚拟入口解析后的重复规范化。插件仅判断请求类型时复用协议校验，不查询文件系统；图登记仍重新解析文件身份，保持符号链接改向与外部依赖隔离。自动检测到 Tailwind 但尚未发现 CSS 入口时，避免为每个普通模块查询真实路径，保留首次样式导入后的正常激活。

  仅在微信原生动态导入实际需要转换时解析分包归属，避免普通模块与其他平台执行无效路径查询。

  登记入口和转换依赖时，仅在单次同步操作内复用重复源码身份的真实路径解析；下一次登记重新读取符号链接目标，输入集合抛错后也及时释放复用范围。没有转换依赖时直接返回空集合，避免每个普通模块执行无效的真实路径查询。

  完整和局部输出图刷新在单次同步遍历内复用逻辑入口的真实路径解析，避免 facade 和 moduleIds 重复查询同一文件；下一轮和异常恢复均重新解析，不跨构建保留缓存。

- fix(weapp-vite): 在逻辑入口 resolver 返回后的单次同步登记中复用成功的真实路径解析，减少生成入口身份、登记 HMR 根节点和计算输出路径时对同一文件的重复查询。作用域在进入下一入口或发生异常前释放，后续构建仍重新读取符号链接目标和输出映射。

- fix(weapp-vite): 合并同一状态化 HMR 事务中的入口资产与 Tailwind 内容失效原因，确保 CSS Modules 样式与最新脚本一起提交。

- fix: 使用已解析入口识别原生目录组件，保留固定源码快照中的嵌套组件与伴随资产，避免模板或样式更新误触发完整重载。

- fix(weapp-vite): 修复原生页面和组件热更新后，通过宿主页面包装对象首次调用方法时将已有状态重置为新默认值的问题。默认值仅在实例创建生命周期中初始化，普通方法调用不再重复登记实例或污染后续更新快照，同时保留新页面使用最新默认值与卸载清理行为。

- fix(hmr): 修复原生页面或组件 JSON 配置同时被 Tailwind 扫描时未及时回退 classic 的问题，按真实配置变更原因停止旧状态保持交付，同时保留普通模板转换 JSON 依赖的快照更新与错误恢复。

- fix(weapp-vite): 为原生输出发布提供按目录与构建代次隔离的只读完成视图，复用已提交字节识别内容未变的增量构建。热更新验收可准确区分真实写出与无须重复写出的发布，并继续独立检查磁盘内容、正式构建完成和输出归属。

- fix(wevu): 将原生插槽上下文协议改为默认关闭的显式选项

  新增 `weapp.vue.template.nativeSlotContext`，默认 `false`，与保留原生插槽的 `scopedSlotsRequireProps` 独立。未开启时不再生成原生上下文标记、声明属性及插槽事件，也不向普通组件注册对应方法、observer 或清理回调，避免未使用该能力的组件承担协议开销。

  需要继续使用 7.5.0 引入的微信原生插槽最近 Provider 上下文能力时，同时设置 `nativeSlotContext: true` 和 `scopedSlotsRequireProps: true`。开启后仅为可能参与上下文传递的组件保留协议，纯展示、仅使用 `ref` 的组件及其纯容器不再注入；保留 Provider、Consumer、组合函数、插槽转发及必要的中间组件链，并在相关源码变化后重新计算。普通 `provide/inject`、增强插槽及其他平台行为保持不变。

  完善开启后的静态分析：保留可能通过 getter、属性解构或不透明调用读取上下文的组件；正确识别 Options API、双脚本作用域、普通响应式辅助函数和 HTML 标签映射中的纯用法。符号链接目标删除、重建以及 barrel 重导出改指后，重新计算引用方，编译冻结快照与实时解析不会混用。

  对跨模块及普通脚本中跨实例共享的可变值保持保守，避免通过其他模块或公开组件实例安装 getter 后丢失最近 Provider。循环解构按完整默认值和计算键分析，异步函数和生成器不再被误当作普通同步返回值。每实例新建的纯值继续裁剪；复用同轮已完成的数据证明，避免共享数据图导致重复展开。

  组件注册原子选择最终路径、类型和静态元数据，明确 `<script setup>` 优先于 Options API、显式注册优先于自动导入，不再因异步解析完成顺序改变原生/Wevu 身份。

  组件的协议参与状态在开发期间变化时，stateful HMR 会请求完整重建，避免新 `setup` 沿用缺少协议方法和属性的旧原生实例。

  修复 Options API `provide()` 和 watch 过早读取未安装的 setup 状态、方法或 inject 绑定，以及 setup 返回值重复安装导致 computed 对象和方法身份分离的问题。现在只安装一次绑定，再执行 `provide()` 和注册 watch；字符串 watch handler 可引用 setup 方法，首次回调读取完整状态。setup 与 Options API 提供同名 key 时以后者为准。该修复同时覆盖开关关闭、显式开启和增强插槽路径。

- fix(weapp-vite): 修复状态保持 HMR 快照在入口身份登记前读取页面脚本，导致原生伴随样式的导入未展开、样式更新失效的问题。入口解析后立即登记真实源码身份，并保留已有的解析元数据和目录组件资产。

- fix(weapp-vite): 修复原生 Vue 文件未声明为编译器附加依赖时绕过 HMR 能力检查的问题。模板注册变化在编译前直接交接 classic；脚本更新缺少已发布源码基线或注册能力证明时也安全回退，避免无效编译和后续更新超时。

- perf(weapp-vite): npm 本地化重写复用已解析的 AST，排除无匹配依赖的普通相对导入，减少无需改写的 chunk 上的 Babel 作用域构建。保留平台 API 收集、转义和正则依赖规则、Proxy 副作用及已本地化依赖的 interop 处理；带 getter、自定义迭代器或 matcher、稀疏项的依赖数组，以及框架模块加载后的数组原型方法变更、未知节点及候选检查失败仍走原重写流程。

- fix(weapp-vite): 修复开发模式样式增量构建后微信开发者工具未重新读取页面和组件 WXSS 的问题。

- fix(weapp-vite): 在自动路由尚未发布时保留迟到的结构变化通知，避免新页面已被扫描但尚未进入构建图时丢失构建和来源归因。

- fix(weapp-vite): 修复 app.vue 逻辑入口重建时丢失自身模板依赖的问题，使应用 shell 模板修改、移除或新增后发布新的原生构建代际，避免模板资产已更新而 App 脚本仍属于旧构建。

- fix: 修复直接使用 Vite 或 Vite+ 开发时，classic 回退尚未完成宿主交接就退出，导致微信 IDE 私有配置未恢复的问题。退出现在等待整条宿主链完成资源清理与配置恢复，初始化失败仍可局部清理，并保留同时发生的重启错误。

- fix(css): 修复 classic 连续增量更新时未变更原生组件样式被原始 sidecar 覆盖的问题。样式更新计划让每个受影响入口进入真实的 CSS 编译依赖图，避免共享主题仅刷新代表入口而丢失其他组件样式；元数据刷新保留已有脚本入口的加载归属，脚本移除最后一个 CSS 导入后继续发布剩余原生样式。

- fix(weapp-vite): 修复 Vue SFC 引用共享原生模板时的 JSON 冷暖不一致，等待模板依赖扫描、登记传递失效关系，并由 Vue 编译器统一发布当前组件与布局配置，避免热更新丢失布局或保留已移除的自动组件。

  外部模板中的原生 import/include/WXS 保持相对真实模板源文件定位，编译器生成的样式辅助 WXS 保留其输出目录归属。

- fix(weapp-vite): 补齐构建插件所属包的 Babel core 与 MCP server 宿主依赖，修复关闭自动 peer 安装和依赖提升时的严格消费者安装失败，并以真实发布包验证 TypeScript/CommonJS、Vue JSX 转换及 MCP Node adapter 加载。

- perf(weapp-vite): 减少普通业务模块入口识别与空闲 Tailwind 管线中的真实路径查询，保持页面、组件、插件入口及动态样式注册语义。

- fix: 为不收集平台 API 事实的本地 npm 重写增加保守的负向检查，避免无关相对依赖和大型 runtime chunk 重复进入 Babel 遍历。转义、正则依赖、已本地化 interop 与默认平台事实收集仍保留原重写路径和输出语义。

- fix(ast): 修复 Babel 8 后端按需导入与同步 AST 分析并发时的模块加载竞争，保持同步分析接口和未使用后端的按需加载行为。

- fix(hmr): 区分 classic 完整注册图与本次热更新入口，保留共享依赖的完整构建，同时避免单页或组件注册变化被误记为全项目更新。

- perf(weapp-vite): 减少 stateful HMR 快照加载 Vue 和 app 入口时不必要的入口归属与真实路径查询，并在同一次内置别名解析中复用包根目录，避免各子入口重复读取包元数据。保持固定源码、原生入口、逐入口文件检查和资产校验语义；包根目录不跨解析调用保留。

- fix(weapp-vite): 修复 Tailwind 导入样式更新时重复准备导致的热更新失败。

- fix(hmr): 修复开发热更新的原始输入归属：拒绝覆盖较新输入或跨会话返回的异步旧读取，并让原子保存的删除通知与入口失效共用磁盘复查，避免已恢复的文件被误记为删除而触发额外重建。

- fix(weapp-vite): 修复 Vue 模板仅增删组件标签时自动导入聚合缓存未失效的问题，确保开发模式及时更新当前页面及引用链中的组件声明。

- fix: 为两种 Vue SFC 声明生成模式接入统一的 Volar 适配器，保留小程序原生模板 ref 的精确类型，并正确解析用户配置的相对插件路径和插件选项。

  修复 vue-tsc 临时配置中的 TypeScript 枚举序列化，将 API 使用的数值选项转换为合法 JSON 配置，同时保留用户覆盖值和库类型设置。

- fix(hmr): 在同一开发会话内复用未变化的 Tailwind 内容扫描规则，避免普通脚本和模板更新反复执行配置及图标插件；配置、样式及其依赖变化仍重新解析，候选与最终样式每次按当前源码生成。

- fix: 修复状态保持 HMR 在连续不兼容更新期间并发重启导致构建交接失败和旧产物残留的问题。

- fix(weapp-vite): 修复根外 WXML 依赖后登记同目录现存文件时首次保存可能漏报的问题。浅层监听提前覆盖直接子文件，重建仍只接收引用账本中有效的精确依赖，并保留增量登记前已有的监听归属。

- perf(weapp-vite): 同一次入口加载共享原生 layout 伴随文件的发现结果，减少重复文件查询；后续重建仍重新发现文件，并保持源码快照及依赖登记边界。

- fix(weapp-vite): 修复 classic 开发模式下共享样式原子保存后未重新构建的问题。共享样式输出及其预处理依赖现在持有明确的失效归属，并在配置或依赖移除后释放旧归属。构建期间再次保存源码时，后续更新按实际依赖及结构变化确定发布范围，避免纯事件处理器修改触发全局样式重发。

- fix(weapp-vite): 修复 Chokidar 5 不支持 glob 导致原生侧车文件未被独立监听的问题。改为监听源码目录并过滤侧车类型，保留生成目录与依赖目录排除，持续发现新建文件；已登记目录仅消费 Chokidar 的稳定文件事件，避免 raw rename 回退提前或重复失效。

- perf(weapp-vite): Stateful HMR 快照复用已采集的目录清单验证缺失侧车文件，减少重复文件探测，同时保留显式外部依赖、跳过目录内依赖和构建前后输入一致性校验。

- fix(weapp-vite): 开发模式的一次性编译快照不再创建常驻侧车监听，目录监听只由持续开发宿主或监听构建持有，同时保留原生配置和模板的构建依赖声明。

- fix(weapp-vite): 修复原生 HMR 的 Noop 批次同时包含编译器依赖和普通脚本时丢失编译器更新的问题，并隔离已丢弃脚本的变更原因，保留原生脚本恢复与后续补丁交付行为。

- fix(hmr): 修复 classic 连续增量构建丢失全局对象安装器归属的问题，按当前原生构建图保留应用入口及前置初始化脚本的传递依赖。发布依赖登记独立于共享块刷新和脚本发射标记，避免模板更新删除仍被根入口引用的安装器并写出空初始化脚本，同时保持普通分包和独立分包的初始化归属。

- fix(weapp-vite): 修复 stateful HMR 根逻辑入口首次构建与后续更新的自接收包装不一致，避免入口内容漂移和热更新失效。

- fix(weapp-vite): 修正状态保持 HMR 在关闭 sourcemap 时仍为每个脚本补丁生成高精度映射的问题，减少随后被丢弃的映射分配，保留补丁执行、外部导入转换与启用映射时的源码定位。

- fix(weapp-vite): 在 Vite 重启后核验替换宿主已经完成代际交接，避免初始化失败被 Vite 吞掉后误报成功；未交接时关闭本次重启已登记的新宿主，释放其会话与未消费的 HMR 快照，并保留初始化和资源清理错误。

- fix(hmr): 修复微信开发者工具重新执行原生页面入口时，热更新运行时能力缺失会先触发异常、无法回退 classic 的问题。在执行入口依赖和注册逻辑前检查运行时契约，并复用热更新客户端发起一次 classic 回退；保留正常业务异常的原有行为。

  回退请求在完整同步期间仍会被处理；能力缺失或注册不兼容触发回退后，旧客户端停止交付与轮询，回退请求失败时保留首个错误并停止，避免继续执行 stateful 更新。

  已有 stateful 产物时，将 IDE 配置交接延后到完整 classic 构建生成结束、原生写出之前，避免构建准备期间提前重载。交接保留用户配置变更，取消或生成失败时保留原产物和配置恢复责任。

  classic 入口在仍保留旧 stateful 客户端的运行环境中等待完整重载，避免新入口读取旧模块缓存中的不兼容导出；重新加载后的 classic 行为和业务异常保持原有语义。

  减少 npm 与平台 API 重写之间对无关依赖代码的重复解析；动态依赖配置仍按原有匹配顺序读取，保留更新后的执行行为与源码映射。

- fix(weapp-vite): 修复原生脚本监听通知晚于资产快照提交时的四文件批次，根据快照实际读取的脚本版本和已持久化版本，在真实通知到达后执行完整发布，保留资产稳定后独立脚本编辑的状态保持补丁。

- fix(weapp-vite): 修复 stateful HMR 新增附属 JSON 依赖在首次侧车加载前再次保存时，输入账本与已生成资产使用不同版本的问题。检测到真实读取差异后由当前会话的完整重建事务重新发射产物，并保留原生监听、模块加载和会话清理的归属。

- fix(weapp-vite): 修复 Stateful HMR 快照扫描根目录与显式依赖重叠时并发重复读取和散列同一文件的问题。仅在单次采集内共享访问与物理文件读取，下一轮重新读取，保留符号链接改向、目录变化、失败恢复与发布交接校验。

- fix(weapp-vite): 修正 Stateful HMR profile 在异步失效处理后重新生成源事件身份和时间的问题，贯穿保留原始接收事件，使失效处理耗时计入源通知到批次的阶段，并保持既有 JSONL schema 和未携带事件的内部通知兼容。

- fix(weapp-vite): 修复状态化 HMR 入口拓扑重启期间旧会话继续处理源文件变更的问题，避免 DevEngine 关闭竞态导致构建取消并遗留过期的小程序配置产物。

- fix(weapp-vite): 修复 Stateful HMR 交付快照重复生成 Tailwind 候选的问题，仅在同批封存源码、显式样式入口、配置及依赖均一致时交接生成结果。快照保留独立编译器、转换和映射组合；输入或入口归属变化时沿原流程完整重同步，普通构建及未满足准入条件的场景保持独立生成。

- fix(weapp-vite): Tailwind 开发更新复用完整内存候选输入的编译引擎，并在所有磁盘生成入口统一处理延迟失效，避免首次普通内容保存重复重建，同时保持完整重同步和依赖更新的缓存正确性。删除样式入口和关闭编译器时同步释放对应的 HMR root 与待失效状态。

- fix(weapp-vite): 修复 Tailwind CSS 入口及配置依赖更新时，Windows 路径分隔符或目录别名导致编译缓存未失效、生成结果保留旧样式的问题。

  将生成阶段发现的 Tailwind 配置和插件依赖同步到长期模块图，确保首次构建后新引入的模块修改也能触发 HMR 重建。

- fix(weapp-vite): 关闭 Tailwind 额外候选缓存的异步预热，由编译会话统一复用增量状态，避免生成返回后继续读取配置或插件文件，在文件更新过程中缓存空模块并导致后续构建失败。

- fix(weapp-vite): 修复 Tailwind 快照在多个根入口间漏检一次性迭代输入的问题，并在最终校验中按原始绝对路径去重，避免重复匹配同一源码；保留已删除的编译输入、扫描新增文件与 CSS 依赖的封存校验。

- perf(weapp-vite): 一次性构建不再预初始化用不到的 Tailwind 增量候选缓存，减少样式生成耗时；watch 和开发服务继续保留增量编译复用。

- fix(weapp-vite): 修复 Tailwind CSS 状态化 HMR 在源码新增或删除、以及仅配置独立 CSS 入口时未触发内容失效的问题，确保新增工具类生效并移除已删除的工具类。

- fix(weapp-vite): 修复 Tailwind HMR 将自动扫描范围扩大到项目根目录的问题。初始来源登记、新增文件发现与内存批次编译统一沿用编译器解析出的样式来源范围，避免依赖目录使用符号链接时扫描大量无关文件，并保留显式来源配置。

- fix: Tailwind HMR 的样式准备阶段只渲染最终会提交的样式资产，移除随后被丢弃的重复模板变换；模板继续由固定批次在实际快照上转换，保留输入隔离、类名转换与样式交付顺序。

- fix(weapp-vite): 合并连续且语义等价的 Tailwind 来源负规则，减少首次 HMR 准备中重复的目录解析，保留上游匹配、复杂模式、输入封存和依赖验证。

- fix: 修复测试产物发布摘要期间再次修改源码时，旧输出被误判为最新而遗漏后续重建的问题。

- fix(hmr): 修复 Windows 短路径与真实路径不一致导致模板更新误触 classic 回退的问题，并避免同源脚本侧车提前交付不包含执行逻辑的热更新，确保更新版本与实际事件逻辑一致。有效的原生 Vue 模板结构变化提前进入 classic，减少无效快照准备；预检按脚本语言识别模板表达式，语法错误继续走正式编译错误路径。

- fix(weapp-vite): 修复受管微信开发者工具项目打开后，控制台日志转发重复启动项目的问题。日志转发复用首次打开建立的自动化会话，连接失败时保留原窗口。

- fix(hmr): 统一热更新内存编译与首次构建的 Tailwind 候选处理，避免纯脚本修改导致 rpx 字号规则换序并误触发 classic 回退；编译器产生的实际样式变化统一参与回退判断，不再依赖 watcher 回调顺序。

- fix(demo): 移除原生演示应用中没有对应页面源码的历史路由及首页入口，避免 classic 完整发布后微信 IDE 因页面文件缺失而无法加载。

- fix(weapp-vite): 修复连续保存 App.vue 时入口配置混用较新磁盘源码的问题。配置提取与当前编译快照使用同一代输入，并隔离固定源码与磁盘缓存，避免页面注册配置提前变化或已删除输入被旧缓存恢复。

  快照读取通过轻量登记入口共享已有编译器代际，普通 JSON 配置的冷读和缓存命中继续保持宏编译器懒加载。

- fix(weapp-vite): 修复 Vue SFC 最终 JSON 合成时重新加入 PascalCase 组件注册的问题，保持编译器生成的标签名称和配置合并策略生效。

- fix(weapp-vite): 修复带相邻样式文件的 Vue 入口在首次编译与样式重建之间绑定源码位置漂移的问题，保持样式原生发布并避免纯样式更新改写页面脚本。

- fix(weapp-vite): 修复纯 Web 构建预生成支持文件时误将项目根目录作为输出排除范围，导致本地组件类型和编辑器提示被清空的问题；组件扫描改用实际 Web 输出目录，并继续排除输出目录中的生成文件。

- fix: 修复 Windows 下测试产物监听混用路径分隔符与设备路径别名时的目录边界判断，正确识别 `..cache` 等合法子目录，避免重复监听源码子文件或监听生成目录，并保留显式输入目录。

- fix(upload): 补充 Windows 本地上传进程清理失败时的阶段和耗时诊断，区分 PowerShell 启动与进程查询，并限制错误输出以避免回显原始命令和进程诊断。保留原有超时预算和子进程清理规则。

- Updated dependencies:
  - @weapp-core/constants@0.4.0
  - @weapp-core/init@6.0.26
  - @weapp-core/logger@3.1.10
  - @weapp-core/schematics@6.2.10
  - @weapp-core/shared@3.3.0
  - @weapp-vite/acceptance@0.1.1
  - @weapp-vite/ast@7.6.0
  - @weapp-vite/eslint@0.2.11
  - @weapp-vite/hmr@0.2.2
  - @weapp-vite/i18n@0.2.10
  - @weapp-vite/mcp@2.1.0
  - @weapp-vite/miniprogram-automator@1.4.0
  - @weapp-vite/tailwindcss@1.0.1
  - @weapp-vite/volar@2.1.14
  - @weapp-vite/web@2.0.1
  - @wevu/api@0.3.9
  - @wevu/web-apis@1.3.6
  - rolldown-require@2.0.36
  - vite-plugin-performance@2.0.9
  - weapp-ide-cli@6.3.0
  - wevu@7.6.0

## 7.5.0

### Minor Changes

- feat(acceptance): 补齐确定性验收、Doctor、构建产物与 HMR profile 的可追溯证据，未知或未完成测量不再被记录为成功或零耗时。

  - 复用现有 MCP/runtime 会话提供无模型检查、任务管理和当前代码证据；任务在项目锁释放后再发布完成状态，Windows 报告原子替换遇短暂占用时限时重试并保留持久化与清理错误。
  - 共享 Doctor CLI/API 分离默认只读静态检查、显式构建产物和已打开宿主页面探针，提供终端、JSON、SARIF 与完整性退出码；复用平台兼容及预算规则，修正 runtime ESLint 对自定义实例方法和数组/字符串同名方法的误报。
  - analyze 产物清单按实际模块所属包区分 runtime、业务及混合输出，保留分包复制来源，明确实际字节、模块分摊估算与未归因部分；新增 runtime 文件上界和单包预算，缺测拒绝报告通过，失败关联具体文件，JSON 构建/清理日志走 stderr。
  - profile 固定版本、会话、构建、多文件批次及实际生产者身份，记录源事件、准备、提交等待、提交和发布，区分 classic/stateful 边界；失败、缺失阶段、未知版本和未完成批次不计成功，嵌套阶段不重复累加，保留旧 JSONL 兼容和残差估算口径。

- fix(compiler): 完善入口、配置和外部依赖的识别与失效边界，减少重复分析并保持 Windows、符号链接和多平台构建的一致性。

  - 自动导入保留每轮组件源码来源、已解析的原生/Vue 入口与显式覆盖；文件时间戳未变化时仍刷新注册。将 `componentGenerics.default` 纳入入口和依赖图，区分声明侧车与编译后自动导入，避免逻辑入口漂移。
  - 修复受管 TypeScript 配置首次生成竞态、tsconfig 数组/包继承及子配置 paths 覆盖。高级路径适配使用 vite-tsconfig-paths 7.0.0-alpha.3；`parseNative` 保留类型兼容并标记弃用，不再据此加载 TypeScript 编译器。
  - 修复缺失可选依赖时的 npm 目录边界，保持当前工程优先与上级依赖回退；复用 npm 平台 API 分析，保留转义标识符、可选访问和局部绑定语义。
  - 保留 Vite 原生插件身份、原型、属性描述和冻结 hook；构建结束释放页面匹配、Vue 选项与提交回调，避免持有已结束上下文。绝对输出目录正确排除在源码监听之外。
  - 多平台微信构建无分包时不再输出空 `subPackages`；原生 watch 始终校验当前扫描与最终 app 配置，避免并发保存绕过 worker 校验。

- feat(dashboard): 整合 Dashboard 包体诊断、对象关联与证据检查，提供可选 `--ui-host hub` 工作台及受限 MCP 调查入口。

  - 包、产物、模块通过统一对象工作台关联，紧凑滚动列表保留完整搜索与当前对象定位；选择只滚动相关列，不补回过滤对象或反复打断手动浏览。页签、筛选及对象选择原子更新，保留无关查询参数。
  - 统一构建摘要和诊断工作台，提供问题索引、同尺度体积对照、模块来源与复验条件；评分及完整指标按需展开，保留全局侧栏与窄屏导航。区分预算、风险、增长/重复线索及缺测，不把最大文件自动当问题或估算当保证收益。
  - 历史大面板收敛为对照基线选择，移除趋势预测，手动跟进清单移至高级评审；保留随证据变化失效的只读处理计划。
  - 只读 AI 上下文与处理计划绑定报告 revision，刷新、重连、基线或选中对象变化即失效；显式源码/产物下钻不受旧预算筛选干扰，复制失败保留手动路径，交接自身不启动 Agent 或授权执行。
  - standalone 自动开放同端口本机只读 DevFrame MCP，无需配置令牌，与页面共用 RPC、分页快照和 revision，核验真实 loopback 对端与规范 Origin，随监听/重启/关闭维护实例记录；保留浏览器 OTP、已有 MCP/REST 及 IDE 入口。
  - 调查提交、外部 Agent 领取/提案、浏览器精确授权、回执及更新报告复验共用受限 Dashboard MCP，不提供任意写文件或执行命令。Hub 复用既有报告与连接，保留默认独立模式，不开放聚合 MCP 或实例发现。
  - MCP、页面与 Markdown 共用摘要预算、包/产物/模块检索、重复分析、构建比较、事件筛选及受限文件片段读取；复用实际文件去重、runtime 上界、分包覆盖和缺测判定，保留零限额、估算、独立分包隔离与事件窗口丢弃语义。
  - 对象关系支持沿包到模块的选中流动指示，尊重减少动态效果设置；统一微信绿品牌、亮暗主题文字对比度、焦点、工具栏提示与触屏入口。长路径、窄屏表格和键盘滚动保留可读性，官方图标内联加载，隔离打包不依赖外部图标服务。

- feat(engines)!: 将框架及编译依赖链的 Node.js 支持范围对齐为 `^22.18.0 || ^24.11.0 || >=26.0.0`，不再承诺 Node 20、23、25 或低于最低补丁版本的环境。CLI 在加载构建依赖前读取发布包声明并明确拒绝不支持的运行时；发布消费检查覆盖三系统最低版本和当前支持的 LTS 补丁版本。已有项目请先升级 Node.js；脚手架自身仍要求 Node 22.22.2、24.15.0 或 26 及以上版本，不降低其依赖所需版本。

- feat(compiler): 为 JSON 自定义合并回调提供静态路由声明与完整页面元信息。

  - JSON 自定义合并回调可读取静态路由声明及完整页面元信息，覆盖编译、产物合并和 JSON-only HMR。

- feat(routes): 新增 autoRoutes.extensions 页面入口过滤，统一路由声明、主包和独立分包的源码选择。

  - 新增 `autoRoutes.extensions` 页面入口过滤，使路由声明、主包和独立分包使用同一组选中源码，保留配套资源与显式业务导入；路由增删按已生成入口版本清除加载器缓存，避免漏更新。

- feat(upload): 新增独立 upload 命令的结构化结果、六平台汇总和本地执行期限。

  - 独立 `upload` 新增 `--json`、遇错停止的六平台汇总和 `--timeout` 本地期限，统一官方结果、微信任务进度、小红书百分比与支付宝公开事件；保留预览及旧微信 IDE 上传边界。

- feat(upload)!: 升级上传、预览和验收命令的配置、环境变量及超时契约；MCP 升级为 major，验收包与 MCP 最低 Node.js 版本调整为 22.12.0。

  - 验收迁移至 Execa 10，取消或超时同时清理本次后代进程，超时后即使子命令返回零退出码也记录失败。
  - 上传/预览迁移至 dotenv-expand 1000，环境文件支持命令替换，以及提供 `DOTENV_PRIVATE_KEY` 时解密 `encrypted:` 值；区分空值和未设置变量，解析及跨文件覆盖遵循有效声明顺序，引用复用命令输出和解密结果。
  - 已有进程变量（包括空字符串）优先，不执行被覆盖的文件值且不修改全局环境。迁移时请先声明基础变量；需要原样传入包含命令文本的凭据时使用 CI Secrets 或进程变量，不经文件二次引用。

- feat(vite): 提供 `weapp-vite/vite` 标准插件，使独立 `wv`、普通 Vite 和 Vite+ 共用小程序编译能力与宿主生命周期。

  - 支持微信原生、Wevu Vue 与 React 构建，开放实验性 classic 和微信 stateful 开发模式；纯 Web 目标复用宿主原生流程，不额外加载小程序引擎或第二份配置。
  - 对齐六平台单目标原生与 Vue 构建、classic 开发及生产 watch；支持微信独立分包、插件双产物、worker 和组件库。子构建复用已加载配置与用户插件；stateful 仍为微信实验能力，Web/小程序混合宿主不开放。
  - `vite build --watch` / `vp build --watch` 保留完整产物，支持页面与分包增删、依赖更新、错误恢复及写出后关闭。组件库支持原生/Vue 组件、入口重命名、内存构建和声明文件发布。
  - 独立 CLI 与标准插件共用隔离编译会话及路由宏上下文，stateful 快照复用本轮配置。关闭或构建失败会等待配置、编译、npm、worker 及替换会话结束并释放自有资源，保留原始错误。
  - mpcore worker 补齐消息通信、独立模块缓存和终止能力，保持 Node、浏览器及小程序场景一致。

### Patch Changes

- fix(acceptance): 修复 Doctor 会话清理、HMR profile 交接与测试产物缓存的归属和失效边界。

  - Doctor 分阶段保存宿主事实及脱敏清理证据，共享总预算；工具信息失败仍保留已连接事实，释放本次连接而不误删持久化会话。原生 CLI 登录查询仅显式启用，只采信布尔结果，超时或无效响应保持未知。
  - 拓扑替换独立移交原始计时与时钟，仅在完整产物发布后结算；保留重启失败、交接失效和关闭诊断。畸形枚举记录被跳过而不影响后续合法样本，异步写入使用已固定快照。
  - profile 监听只排除实际启用的输出文件，避免失败重建自触发；关闭 profile 时同名用户文件及相邻源码仍可触发更新。
  - 测试产物按进程、配置和 generation 隔离，基于源码、配置依赖和产物内容验证缓存，避免旧结果复用或覆盖在用产物；内容摘要去重重复通知，保留显式重建、构建中再编辑、合并更新、可等待关闭及过期缓存失败隔离。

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

- perf(compiler): 复用 Vue 分析、真实路径和配置周期内的包解析，减少重复文件系统查询与无关清单加载。

  - 合并 Vue 模板和 script setup 分析，保留外部 template src、脚本和新发现组件的失效与完整模板/JSON 发布；未使用 Wevu 页面能力的脚本跳过无关清单加载。
  - 单次同步操作内复用成功的真实路径查询，按配置生命周期复用包解析和 Oxc 支持；后续操作、配置重载和依赖变化仍重新核验。统一 Windows 分隔符、盘符、短路径与项目根身份，保留 `preserveSymlinks` 语义。

- perf(hmr): 减少没有语义变化的 Vue 通知和模块存在性查询带来的重复扫描与完整快照。

  - 内容签名忽略没有语义变化的 Vue 通知，模块存在性查询命中即停止；真实 sidecar、外部依赖、路由、样式及混合编辑仍按原语义更新。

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

- perf(runtime): 按实际启用能力延迟加载可选插件与 Node 运行时，降低普通 CLI 和小程序构建的启动开销。

  - 仅在实际启用时加载 Web、Tailwind、高级路径、Dashboard、MCP 与 automator 依赖；保留同步配置 API、公开导出和包含延迟初始化的总超时预算，MCP 默认配置统一到共享常量。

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

- fix(upload): 修复上传配置优先级、版本更新顺序与 SDK 执行和清理期限，保留远端状态未确认的证据。

  - `project.private.config.json` 按官方语义优先于基础配置，并深合并 `setting`，保留双方编译选项；`wv build --upload --bump` 在配置求值前更新版本，使配置和产物一致，纯 Web 选择恢复本地清单和 npm 锁文件。
  - 超时/中断清理本地上传进程并明确远端结果未确认，不自动重试、撤回、提审或发布；SDK worker 退出即停止执行计时，避免后续管道/清理误报超时，Windows 身份查询独立有界，清理失败仍保留错误。

- fix(vite): 修复 Vite 宿主的 npm 输出、干净项目受管类型生成、符号链接入口与引擎依赖兼容性。

  - npm 自定义构建回调与手工映射由宿主原生 emit/write 发布，按整轮输出归属清理旧文件，保留 sourcemap、返回 `false` 跳过依赖的公开类型和父包 Node 解析语义。修正各平台默认 npm 输出根及相对目录的重复解释。
  - 在真实构建开始后生成受管 TypeScript 文件，支持未运行 prepare 的干净项目；修复符号链接、自定义源码目录下的 React、插件与库入口识别。
  - 联动更新 Rolldown 适配包的 peer 约束及脚手架依赖，避免严格安装时仍解析到要求旧引擎的发布包。

- feat(wevu): 完善 Wevu 首次绑定、原生插槽上下文和热更新响应式契约，并补充可选 setData 阶段观察能力。

  - 微信目标在 `scopedSlotsRequireProps: true` 且 attached setup 时，普通原生插槽可同步注入最近 Wevu 承载者上下文，保留对象、响应式状态、方法身份与多实例隔离；不增加包装节点或改变原生 export。
  - 原生声明关系独立于插槽是否可见，支持初始关闭、具名/转发/嵌套插槽及有效唯一原生 key 的循环重排、隐藏创建和卸载重建；最近内部父链不受 export/expose 过滤影响，Options API 别名仍保留组件身份。
  - 默认增强模式下，普通节点包裹的 Wevu 子组件在嵌套插槽中同样保留最近普通模板父组件，避免错误继承外层 Provider；此项父链修复不局限于上述原生插槽增强选项。
  - 保留模板表达式、循环和解构别名的声明作用域及无法投影 key 的降级诊断。created setup、其他宿主和未参与编译组件保持明确支持边界；非微信产物裁剪未启用的原生声明协议，Web 沿用既有插槽语义。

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
  - @weapp-core/init@6.0.25
  - @weapp-core/logger@3.1.9
  - @weapp-core/schematics@6.2.9
  - @weapp-core/shared@3.2.8
  - @weapp-vite/acceptance@0.1.0
  - @weapp-vite/ast@7.5.0
  - @weapp-vite/eslint@0.2.10
  - @weapp-vite/hmr@0.2.1
  - @weapp-vite/i18n@0.2.9
  - @weapp-vite/mcp@2.0.0
  - @weapp-vite/miniprogram-automator@1.3.0
  - @weapp-vite/tailwindcss@1.0.0
  - @weapp-vite/volar@2.1.13
  - @weapp-vite/web@2.0.0
  - @wevu/api@0.3.8
  - @wevu/web-apis@1.3.5
  - rolldown-require@2.0.35
  - vite-plugin-performance@2.0.8
  - weapp-ide-cli@6.2.0
  - wevu@7.5.0

## 7.4.0

### Minor Changes

- 新增微信、支付宝、抖音、小红书、京东、百度统一构建上传与预览命令，支持按需安装官方工具、环境变量凭据、显式多目标串行执行和只构建的 dry-run。预览调用各平台官方 preview 接口并返回二维码图片或预览链接，不以普通上传代替预览；两种操作均不包含提审或正式发布。

  顶层 `wv upload` 默认提供六端 SDK 构建上传，同时保留原有微信 IDE 上传参数与行为：`wv upload --project ./dist --version 1.2.3 --desc "release"` 和 `wv upload -p ./dist -v 1.2.3 -d "release"` 均可原样执行。旧顶层语法每次只警告一次未来移除，为迁移预留时间；稳定的显式 `wv ide upload` 不弃用、不警告。顶层 `wv preview` 仍走 SDK，不在旧语法兼容范围内；IDE 预览继续使用 `wv ide preview`。

  旧上传按明确参数标记分流：`--version/-v`、`--project`、`--appid`、`--ext-appid`、`--info-output/-i`；`-p` 仅在有旧标记时表示 IDE 项目目录，否则表示原生平台，不猜测路径是否存在或值是否像平台名。`--desc` 共用，`-d` 仅在旧调用中表示说明，原生仍为 debug。参数支持分开与等号形式，必填值不是标记，仅在选项位置遇到 `--` 后停止分流扫描。混用旧标记与 SDK 的 `--platform`、`--uv`、`--bump`、`--git-desc`、`--dry-run`（含其 `--no-*` 形式）在 IDE、编译或版本修改前报错，不静默忽略 SDK 选项。

  迁移 SDK 时需从源码项目根安装 `miniprogram-ci`、配置 AppID、上传私钥与 IP 白名单，再执行 `wv build --upload -p weapp --uv 1.2.3 --desc "release"`；不复用 IDE 登录，不把旧 `--project` 产物目录作为 SDK root。只需保留 IDE 行为时增加 `ide` 命名空间即可。`wv upload --help` 保持 SDK 帮助；`wv help upload` 保留旧 IDE 帮助并警告未来弃用，`wv ide help upload` 不警告。同步脚手架使用指引。

  SDK 上传无需手工指定 `--project`，自动依据配置和本轮写出目录定位；旧示例中的 `./dist` 只是 IDE 工程路径，不是默认值，省略旧定位参数时仍保持透传、不补固定目录。

  支持通过 `weapp.upload.version` 与 `weapp.upload.desc` 配置 SDK 上传默认参数，命令行参数优先，不影响旧 IDE 上传。版本和说明保留字符串语义，避免纯数字、前导零或空白参数被错误转换。构建时只有显式指定 `wv build --upload` 才启用上传，复用本次构建结果，不会重复编译；本次全部目标构建及小程序产物校验成功后才上传。独立 SDK `wv upload` 仍可显式构建上传。普通构建、开发重建、预览及 SDK dry-run 不会触发上传；dry-run 不适用于 IDE 上传。

  新增仅由 CLI 显式启用的 `--bump patch|minor|major` 与 `--git-desc`，用于 SDK `wv upload` 和 `wv build --upload`，不适用于 IDE 上传。本地升版与最新 Git 提交标题在首次配置求值、编译前准备一次，批量六端共用结果；生成值覆盖上传配置默认值，分别与显式 `--uv`、`--desc` 互斥。普通构建、开发与预览不启用这些操作。

  CLI 根据解析后的命令身份限制预启动 MCP，避免 `--mode`、`--config` 等全局参数写在 `build` / `upload` 前时提前求值配置，保证自动元数据仍先于首次配置求值。

  升版仅处理命令根目录的业务 `package.json`，由 npm 标准版本更新同步适用的 npm 锁文件，不向父目录查找、不修改外层 workspace 根包；禁用生命周期钩子，不自动提交、打标签或推送。Git 读取失败、无效版本与参数冲突在文件变更前报错；升版完成后构建或上传失败不自动回滚，重试应去掉 `--bump` 并复用原版本。dry-run 只计算预计元数据，不执行 npm version、不修改版本或锁文件，构建代码导入 package.json 时仍读取原始版本。

  本地自动版本文档改用内置命令，不再要求额外辅助脚本或依赖；保留 CI 显式注入版本与说明、无需修改业务版本文件的工作流。

  新增 `weapp.multiPlatform.projectConfigs`：在一份 Vite 配置中用对象展开复用公共字段、按 `mode` 选择各端 AppID，无需维护六套原生项目 JSON。构建器原生生成项目配置到 `app.json` 所在目录，保留原生文件配置方式；缺少目标配置、混用配置来源或手动覆盖生成目录字段时明确报错。

  统一项目配置按平台提供原生字段和嵌套设置的 TypeScript 智能提示，同时允许未来新增的原生参数与字符串取值，避免扩展配置因字段尚未收录而报类型错误。公开 `MultiPlatformProjectConfigs` 支持独立映射的 `satisfies` 检查与扩展字段推导；单平台原生 JSON、各端独立目录和统一配置三种入口均保留。

  SDK 上传与预览仅接受本轮打包器实际写出的应用目录。统一配置模式会跟随 `--outDir` 和 Vite 插件最终写出目录；原生文件模式仍校验声明目录与实际产物一致，两种方式均拒绝禁用写盘后误用旧产物。

  补充六端 AppID、微信私钥路径、支付宝 JSON 身份密钥路径和各平台 Token 的本地环境文件与 CI Secrets 配置示例，说明环境优先级、路径基准和密钥防泄漏要求。

  修复日志包颜色工具导出声明泄漏 `picocolors/types` 内部路径的问题，NodeNext 类型检查使用正式包入口，无需额外配置依赖安装目录映射。

- 为微信状态保持 HMR 增加编译批次交付协议：样式提交成功后再发布对应补丁，并在客户端执行确认后通知 DevEngine。内置 Tailwind 集成使用固定源码视图和编译快照转换同批次的样式与 JavaScript，支持失败重试、未变化样式跳过写入及补丁 sourcemap 组合。第三方编译插件可通过可选的 prepareHmr 接口参与批次编译。

  未启用 Tailwind 样式入口时，状态保持 HMR 保持编译器休眠；后续启用样式入口仍按新批次编译，避免普通脚本更新因空样式快照中断。

  批次转换不再修改构建器的只读资产或共享快照，避免模板更新交付中断；样式未变化的脚本更新不再因缺少样式写出目标而触发完整重同步，实际样式变化仍检查写出归属。

  固定输入贯穿原生入口、JSON、模板和样式读取，并保留布局处理与配置发布；编译器同时扫描原生资产时，仍正确提交其更新。

  编译批次和普通资产快照共享删除与部分写入失败恢复基线，避免删除文件残留或失败后漏写原始字节。

- 提供可复用的 Dashboard Devframe 核心与 Vite DevTools 接入入口，独立工作台和共享宿主复用同一套面板、报告与只读文件能力；保留宿主各自的鉴权和生命周期边界，并支持挂载目录下的导航与视图链接。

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

- 修复微信状态保持开发中静态资源变更触发 IDE 整页重编译、丢失页面状态的问题。开发会话临时接管输出资源的监听，资源仍由原生构建写出并可在运行时读取最新内容，关闭会话及下次构建前恢复用户配置。JSON 声明的图标等资源仍保留在 IDE 原生索引中，避免 tabBar 启动校验误报文件缺失。自定义配置目录之外的独立构建仍正常运行，不写入越界监听规则。同时为 headless 模拟器补齐包内静态资源的实时读取，覆盖新增、编辑、删除和恢复场景。

- 修复 stateful HMR 中 Tailwind 样式归属丢失导致完整重同步的问题。模板热更新重建 Wevu 组件时恢复运行时和交互状态，并在脚本补丁确认执行后提交样式，避免新样式被原生组件重建覆盖。

  修复热更新抑制卸载生命周期时未停止旧 Wevu 实例的问题，清理其响应式任务及数据写入，避免已销毁的原生节点触发运行时错误。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 修复 Dashboard Vite 适配器在重启和替换前资源校验失败时误释放控制器的问题，保留有效宿主的报告更新与读取，并在最终关闭时释放资源。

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

- 修复开发模式 public 资源后续更新和新增未同步、复制资源删除后旧产物残留的问题。保留编译产物的覆盖优先级，并在资产写出失败或被后续编辑取代后正确恢复原始内容。

- 避免未使用 Tailwind CSS 的项目在首次文件更新时为失效空缓存而初始化编译器，保留已启用 Tailwind 的文件失效、样式脏标记及删除处理。

- 状态保持 HMR 的已编译增量文件直接通过 Rolldown 原生写出，避免每次发布重复解析 Vite 构建配置。首轮 public 复制、资产字节、删除归属和错误清理规则保持。

- 开发时由组件发现侧车独立维护自动导入的目录监听，避免无关临时文件进入原生 HMR 并触发额外重建；同时保留组件目录首次创建、删除恢复及根目录通配符的自动发现。复制资源独立复用构建扫描规则监听文件更新和新增，保留默认资源及 `copy.include/exclude/filter` 的处理，不再依赖自动导入的宽目录监听。

  为逻辑入口读取的宿主源码和独立子构建依赖建立精确的原生监听关系，保留 App 配置路径切换及独立模板更新；固定逻辑依赖输出顺序，避免纯脚本更新产生多余包装模块补丁。

  共享 JSX 的编译依赖由源码模块维护，避免后续页面脚本更新额外改变逻辑入口并被客户端拒绝。

  Vue 模板变更同时更新编译生成的脚本与模板资产，避免新增计算绑定或事件处理时只刷新 WXML、遗漏状态保持补丁。

- 将 DevTools 工作台的直接依赖 Devframe 从 1.0.0 升级至 1.1.0，并同步模板依赖目录。核对上游更新后保留现有 scoped RPC、OTP/Origin 鉴权和断线重连写法，继续关闭 bridge 的 MCP，不强制覆盖 `@vitejs/devtools-kit` 的传递 Devframe/Hub 0.8 依赖。

- 减少模块图遍历和共享代码分块时重复的真实路径解析开销。路径结果仅在单次同步操作内复用，后续热更新仍重新解析符号链接和新建文件，保持入口及侧车依赖的归属一致。

- 补充开发态 HMR JSON profile 的构建收尾分段，区分模板规范化、最终校验、独立包等待与产物发布成本；保留端到端耗时和原有发布流程。

- 修复微信 IDE 局部模板热更新留下空指令缓存后，重新进入旧页面或回填新默认值时触发渲染异常、阻断生命周期的问题。状态保持 runtime 在恢复实例及准备原生页面数据前清理空占位缓存，让宿主重新初始化原页面指令，同时保留正常缓存与原有生命周期时序。

- 提供实验性的 HMR 批次协作内核与 Tailwind 编译控制器，供小程序构建宿主复用。保留宿主自身的监听、模块图、原生写出和运行时确认协议；weapp-vite 的现有 HMR、tailwindcss 配置与 prepareHmr 类型保持兼容。

  模拟器销毁运行时后取消延迟 Promise 回调新提交的计时任务，避免 React/Taro 卸载期间产生跨会话异步异常；外部页面和节点句柄仍严格失效。

- 修复自动路由外部脚本元数据更新时可能调用已结束构建的解析器而导致热更新失败的问题。构建解析器仅参与当前刷新，后续文件监听使用服务持有的解析器，保留路由元数据与声明更新。

- 修复状态保持热更新读取固定源码快照时遗漏原生组件配置与模板的问题，避免编辑 Vue 模板后微信开发者工具因组件产物丢失而中断运行。

- 修复状态保持 HMR 模式遗漏 public 目录资源监听的问题，使资源连续编辑、删除和恢复后正确更新构建产物，同时保留页面状态。

- 修复状态保持 HMR 中同一次模板编辑被源事件和脚本补丁重复请求资产快照的问题，避免已开始或已写出的快照被相同编辑再次编译，同时保留后续真实编辑及失败恢复处理。

- 修复自动导入组件更新时重复触发引用方构建的问题，保持组件 HMR 的单次发布和状态恢复，同时保留组件新增、删除及未入图源码的发现能力。

- 新增 json-render 的 Wevu 小程序适配包，提供组件目录、状态绑定、动作调度、事务化流式更新和可通过泛型组件扩展的递归 SFC。修复 lib 模式递归引用 SFC 时的重复组件注册，以及 simulator 未继承父级泛型映射的问题，使自定义业务节点及事件转发与真实微信运行时一致。

- Updated dependencies:
  - @weapp-core/constants@0.3.0
  - @weapp-core/init@6.0.24
  - @weapp-core/logger@3.1.8
  - @weapp-core/schematics@6.2.8
  - @weapp-core/shared@3.2.7
  - @weapp-vite/ast@7.4.0
  - @weapp-vite/eslint@0.2.9
  - @weapp-vite/hmr@0.2.0
  - @weapp-vite/i18n@0.2.8
  - @weapp-vite/mcp@1.5.8
  - @weapp-vite/miniprogram-automator@1.2.23
  - @weapp-vite/tailwindcss@0.2.0
  - @weapp-vite/volar@2.1.12
  - @weapp-vite/web@1.6.0
  - @wevu/api@0.3.7
  - @wevu/web-apis@1.3.4
  - rolldown-require@2.0.34
  - vite-plugin-performance@2.0.7
  - weapp-ide-cli@6.1.9
  - wevu@7.4.0

## 7.3.0

### Minor Changes

- 新增可扩展的 `weapp.compilerPlugins` 底层编译插件协议，允许第三方编译器参与 CSS、WXML、JavaScript、bundle 与 HMR 生命周期；现有 `weapp.tailwindcss` 配置继续兼容。

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, magic-string, rolldown, sass, sass-embedded, tdesign-miniprogram。命名 catalog 变更键：tdesign-miniprogram-fixed(tdesign-miniprogram)。

- 自动补充依赖升级发布记录。
  涉及包：
  - @weapp-vite/ast-native：devDependencies.@napi-rs/cli

- 修复抖音小程序项目混用不同版本 `wevu` 时的运行时兼容问题，构建期间优先绑定 `weapp-vite` 配套的 `wevu` 副本，并增加版本不一致预检提示；同步更新脚手架版本联动。

- 修复 GlassEasel 增量分析残留旧诊断，保留未重分析文件的问题，并同步 classic、native 会话及 Dashboard 的修复、重命名和删除状态。

- 修复 Tailwind CSS 增量构建遗漏样式更新、作者样式或共享导入的问题。按实际样式归属补全生成内容，并在编译器完成后按最终内容去重，避免重复样式文件和无变化的样式写入；移除最后一个样式导入后清除旧内容。

- 复用单次模板组件标签分析，减少重复解析并保持标签识别与错误警告行为不变。

  将 classic HMR 的强制共享 chunk 刷新状态隔离到当前构建上下文，并完善模块图的构建作用域释放、监听会话清理及入口依赖所有权管理，避免并发构建和会话重启之间相互污染。

  开发模式保留请求运行时支持块的模块边界，避免首轮内联删除依赖后，局部 HMR 重新发射的运行时引用缺失模块；生产构建继续保留内联优化。

  状态保持 HMR 的 prelude 随原生可执行图发布，避免普通构建快照覆盖后，初始化代码与实际安装器导出不匹配；完整构建、增量输出与资产刷新统一遵守该所有权边界。

- 根据六类小程序与 Web 构建目标自动裁剪 Wevu 宿主适配，移除未使用的首航路由与 JSX island 实现，并避免 SFC 子组件注册重新引入完整兼容工厂。保留动态公开 API 和跨平台 adapter 行为，补充七端体积门禁与真实消费回归，同步脚手架随包指引。

- Updated dependencies:
  - @weapp-core/constants@0.2.7
  - @weapp-core/init@6.0.23
  - @weapp-core/logger@3.1.7
  - @weapp-core/schematics@6.2.7
  - @weapp-core/shared@3.2.6
  - @weapp-vite/ast@7.3.0
  - @weapp-vite/eslint@0.2.8
  - @weapp-vite/i18n@0.2.7
  - @weapp-vite/mcp@1.5.7
  - @weapp-vite/miniprogram-automator@1.2.22
  - @weapp-vite/volar@2.1.11
  - @weapp-vite/web@1.5.6
  - @wevu/api@0.3.6
  - @wevu/web-apis@1.3.3
  - rolldown-require@2.0.33
  - vite-plugin-performance@2.0.6
  - weapp-ide-cli@6.1.8
  - wevu@7.3.0

## 7.2.1

### Patch Changes

- 修复 Wevu 项目开发模式与 CSS 变量编译意外依赖项目直接安装 Vue 的问题，统一从 Wevu 运行时解析 CSS 变量辅助函数，使 pnpm 严格依赖隔离下的新建项目可正常启动，并保持增删 CSS 变量时的热更新稳定。

- Updated dependencies:
  - @weapp-vite/ast@7.2.1
  - wevu@7.2.1

## 7.2.0

### Minor Changes

- 新增职责独立的 `definePage({ name, meta })` 路由编译宏及 `wevu/router/auto-routes` 纯数据入口。路由声明要求应用内唯一的非空静态 `name`，可选 `meta` 必须是有限静态 JSON 对象；未声明该宏的页面保持未命名。该能力复用现有页面发现、分包、scope、缓存和更新链路生成稳定名称、最终路径及元信息，不恢复已移除的同名页面注册能力，也不解析 `PageMeta.route`；旧名 `definePageRoute` 不提供兼容别名。旧协议的持久化命名记录会随缓存 schema 自动失效并重新扫描，无需手动清理。

  生成声明按路由名称关联并结构化拓宽 `meta`，贯穿导航、守卫、当前路由和动态记录类型，同时保留未命名页面及无生成映射项目的兼容行为。支持小程序和现有 Web 构建目标；路由 `meta.title` 与 `meta.layout` 只是业务数据，不会改变宿主标题或页面 layout。页面元信息与布局继续由 `definePageMeta` 负责，宿主 JSON 由 `definePageJson` 负责，组件选项由 `defineOptions` 负责。

  支持全局无导入 `definePage`，以及从 `wevu/router` 导入（含别名）的宏调用，并正确处理绑定、遮蔽和支持路径中的源位置映射。宏在编译期移除，不提供运行时注册或兜底函数。自动导入声明为 Volar 和 vue-tsc 提供参数补全与类型诊断；公共路由声明类型独立于编译器 AST 依赖。外部 SFC 脚本、alias 和包导出继续保留相对模块引用。既有 `definePageMeta` 的 `layout`（包括 Vue SFC 的动态 `layout.props` 值）和其他字段保持原语义，不会进入路由 `meta`；模板表达式仍交给平台编译链路处理。仅修改路由元信息时同步更新原生增量产物与生成类型，并保留 JSON 元信息的自有键。

  自动路由关闭时清理过期声明与缓存，并串行发布并发刷新结果，避免旧产物覆盖新版本。Web 开发模式在路由元信息或页面拓扑变化时重新加载应用入口，确保活动 Router 使用新快照；Web 扫描完成后原子发布状态，刷新期间和失败后保留完整的上一份虚拟模块。页面新增和删除在 Vite 结构性 HMR 前完成扫描，并在快照发布时同步失效 Web 入口、路由模块及扫描拥有的脚本、模板和 SFC 合成样式，避免入口引用已删除页面、模板保留已删除布局、脚本遗漏新增模板和样式或 SFC 样式缓存滞留。修复 Web 页面未保留原生 `options` 查询参数导致重定向后活动页面状态丢失的问题。

- 将 `--ui` 调试链路迁移到 Devframe 分页只读 RPC 与服务端单向状态通知，显式启用 OTP 和 loopback Origin 门禁，支持断线重连、旧历史迁移以及按 revision 缓存并拒绝符号链接的受限文件读取；同时把 Dashboard 重构为面向构建、包体、运行事件和诊断的高密度 DevTools 工作台，新增基于 D3 的可缩放 Chunk 静态/动态依赖图，并修正 mixed vendor 稳定命名、增量模块身份归一化和 WXSS 中的 Vite 资源占位符替换，避免业务依赖被误归属到 `wevu-runtime` 产物、同一依赖因 workspace 与 pnpm 安装路径差异产生虚假增长，以及相对静态资源在最终产物中残留内部占位符。Dashboard 弹出式筛选器改用自有 listbox，统一悬停、选中和展开层视觉，让弹层按照真实视口自动选择上下方向、避让边缘并按选项内容扩展宽度，超长标签则完整换行显示。静态 analyze 模式优先提供已构建 Dashboard 产物，避免本地 dev root 的源码路由在导航时发生动态模块请求失败。

  认证失败时完整释放 Devframe 客户端与事件订阅，避免自动重连残留；模块增量比较统一使用规范化标识，Chunk 图节点预算也会为手动选择的节点预留位置。

  升级 Devframe 至 1.0.0，继续使用独立的 OTP/Origin 鉴权 bridge，保持 MCP 关闭并验证分页同步、断线恢复与未授权连接拒绝。合并新版构建链路时保留 Vite 定稿后的样式归属与 Tailwind HMR 行为，资源校验同时支持相对路径和小程序产物根路径。

  源码对比为每个分析 revision 保留生成同一报告时采集的有界产物文本快照：完整分析捕获对应构建输出，开发模式 fallback 捕获同次 `dist` 扫描读取的字节。后续读取不再猜测当前开发 `dist` 中的同名文件，也不为界面补写 bundle。拒绝旧 revision 和过期异步响应，同路径的新 revision 也会刷新；同时修复编辑器宿主与可拖动面板的高度传递，避免宽窄屏切换后代码区域塌陷为空白。

### Patch Changes

- 修复抖音原生多端模板中 PascalCase 组件标签与 usingComponents 注册名不一致导致组件不显示的问题，在平台描述中统一启用标签归一化，保持自闭合和嵌套标签一致。

- 修复开发模式下共享模板和 include 更新时重复写入未变化的页面、组件脚本，避免无关脚本文件变动干扰小程序 IDE 的模板刷新。脚本失效时仍保留入口重新执行所需的强制输出，新增或内容变化的组件脚本正常生成。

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

- 修复支付宝和抖音 Vue SFC scoped 样式在真实 IDE 中不生效的问题，将模板作用域标记与样式选择器同步转换为 class，保留动态 class、插槽作用域与样式热更新支持。

- 以 Pinia 4.0.3 为公开用法和主要行为参照，完善 Store 初始化、Setup 自动解包、深层 patch、重置、插件和生命周期。本次按 minor 发布，但包含需要旧 Store 消费者迁移的不兼容变化，推荐使用 `createPinia()` 创建管理器，`createStore()` 保留为同一个函数的兼容别名，继续保留 `StoreManager` 及已有公开 API 名称，升级前须按 [Store 迁移指南](https://vite.weapp.dev/wevu/store-migration) 检查消费者：显式安装 Store 管理器、将外部 `store.field.value` 改为 `store.field`、直接从 Store 解构 actions，并为 Setup Store 自行实现 `$reset`。默认订阅改为异步且随注册作用域解绑；`$dispose` 保留状态，在途 action 结果回调继续执行。同步自动导入、兼容诊断、示例与迁移文档。

  修正嵌套 `$patch` 在下一轮调度中重复发布直接修改通知的问题，保留普通同步 watcher 的逐次更新；Store 解包保留 `shallowRef` 与 `shallowReactive` 的引用和浅层响应式边界；插件初始化期间的同步订阅、默认异步订阅及显式 patch 通知对齐 Pinia。

  Store 继续使用面向小程序的 wevu 响应式核心和 setData 调度。减少 patch 中被抑制的订阅重复遍历，默认订阅跨同一轮多个 patch 合并收集；修复显式 batch 与 patch 组合时重复发布 direct 的问题，保留普通同步 watcher 语义，并增加真实小程序中的通知、渲染与依赖收集次数回归。

- Updated dependencies:
  - @weapp-core/constants@0.2.6
  - @weapp-core/init@6.0.22
  - @weapp-core/logger@3.1.6
  - @weapp-core/schematics@6.2.6
  - @weapp-core/shared@3.2.5
  - @weapp-vite/ast@7.2.0
  - @weapp-vite/eslint@0.2.7
  - @weapp-vite/i18n@0.2.6
  - @weapp-vite/mcp@1.5.6
  - @weapp-vite/miniprogram-automator@1.2.21
  - @weapp-vite/volar@2.1.10
  - @weapp-vite/web@1.5.5
  - @wevu/api@0.3.5
  - @wevu/web-apis@1.3.2
  - rolldown-require@2.0.32
  - vite-plugin-performance@2.0.5
  - weapp-ide-cli@6.1.7
  - wevu@7.2.0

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

- 修复受管 Tailwind CSS 入口同时通过共享样式和 SFC 导入时，原始指令进入 CSS 压缩阶段产生未知规则警告的问题；保留嵌套导入的源文件目录、普通 CSS 压缩及热更新。

- 使 `build.emptyOutDir: false` 同时约束框架启动清理、完整重建和独立插件构建，避免 IDE 持续打开时主包与插件产物被提前删除；保留默认清理行为及开发启动专用配置。

- 修复原生 Page 使用布局插槽时新增全局样式的状态保持热更新：增量快照保留页面样式依赖，并将样式刷新限定到继承全局样式的页面，避免无关布局组件刷新干扰插槽渲染。

- 修复 Tailwind 样式导入链扫描错误读取原生样式虚拟路径的问题，恢复含相对 WXSS、ACSS 和 TTSS 导入的项目构建。

- 修复连续 HMR 中 App 入口被普通编译脚本覆盖、外部 CSS 变量删除后恢复时模块图漂移，以及开发期复用失效解析上下文的问题，避免注册初始化丢失、页面白屏或后续重建中断。

- 修复开发模块图未继承文件轮询配置的问题，并缩短框架虚拟模块的输出文件名，避免深层项目目录导致构建失败。

- Updated dependencies:
  - @weapp-core/constants@0.2.5
  - @weapp-core/init@6.0.21
  - @weapp-core/logger@3.1.5
  - @weapp-core/schematics@6.2.5
  - @weapp-core/shared@3.2.4
  - @weapp-vite/ast@7.1.4
  - @weapp-vite/eslint@0.2.6
  - @weapp-vite/i18n@0.2.5
  - @weapp-vite/mcp@1.5.5
  - @weapp-vite/miniprogram-automator@1.2.20
  - @weapp-vite/volar@2.1.9
  - @weapp-vite/web@1.5.4
  - @wevu/api@0.3.4
  - @wevu/web-apis@1.3.1
  - rolldown-require@2.0.31
  - vite-plugin-performance@2.0.4
  - weapp-ide-cli@6.1.6
  - wevu@7.1.4

## 7.1.3

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @vue/compiler-core, @vue/compiler-dom, vue。命名 catalog 变更键：无。

- 自动补充依赖升级发布记录。
  `pnpm up:pkg` 改为按次追加 changeset，不再覆盖或删除既有自动生成文件。本文件为当前发布周期内全部可发布包补上 patch，覆盖仓库级依赖与 catalog 刷新。

- 修复 Vue SFC 外部样式中 CSS `v-bind()` 的变量注册、模板注入与外部文件热更新，使其与内联样式保持一致；切换 `style src` 后重新建立依赖基线，避免新样式文件的变量变化复用旧脚本。

- 修复 Vue SFC 模板内联事件中对象与数组解构赋值未写回组件状态的问题，支持别名、默认值、剩余元素、局部遮蔽和顶层 ref 目标，并保留 setup let 访问器的闭包写入语义。合并 setup 返回值时保持自有数据属性语义，避免原型同名键改变结果对象的原型或丢失绑定。

- 修复异步 setup 执行结束后上下文泄漏导致后续组件生命周期注册失败的问题。

- 修复同时使用 React 与 Wevu 的项目中 JSX 类型来源冲突，保留 Wevu SFC 的平台元素类型支持。

- 保留仅在增强插槽模板中使用的父组件数据依赖，避免自动 setData 裁剪导致插槽内组件首次挂载收到空值；动态依赖无法完整分析时保留完整快照。

- 保留 Wevu 稳定公开组件工厂及已有生命周期导出调用的原始形式，修复全量与增量构建的额外别名包装不一致，避免纯模板 HMR 改写无关脚本并导致微信开发者工具整页重载和状态丢失。

- 修复微信状态保持 HMR 更新 Tailwind 全局样式时页面计算样式未刷新的问题，确保页面 WXSS 随全局样式快照变化触发重新解析，同时不改变页面视觉语义。

- 新增可用于 `unplugin-auto-import` 的 `wevu` 与 `wevu-router` 预设。

- 修复 Tailwind CSS 入口与普通样式链路重复处理时的 CSS 压缩警告。

- 升级仓库及脚手架默认使用的 pnpm 至 12.4.1，统一 Corepack、smoke 测试、CI 与开发文档中的安装版本要求。

- Updated dependencies:
  - @weapp-core/constants@0.2.4
  - @weapp-core/init@6.0.20
  - @weapp-core/logger@3.1.4
  - @weapp-core/schematics@6.2.4
  - @weapp-core/shared@3.2.3
  - @weapp-vite/ast@7.1.3
  - @weapp-vite/eslint@0.2.5
  - @weapp-vite/i18n@0.2.4
  - @weapp-vite/mcp@1.5.4
  - @weapp-vite/miniprogram-automator@1.2.19
  - @weapp-vite/volar@2.1.8
  - @weapp-vite/web@1.5.3
  - @wevu/api@0.3.3
  - @wevu/web-apis@1.3.0
  - rolldown-require@2.0.30
  - vite-plugin-performance@2.0.3
  - weapp-ide-cli@6.1.5
  - wevu@7.1.3

## 7.1.2

### Patch Changes

- 修复启用压缩时跨分包 `require.async` 路径未还原的问题。

- Updated dependencies:
  - @weapp-vite/ast@7.1.2
  - @weapp-vite/web@1.5.2
  - wevu@7.1.2

## 7.1.1

### Patch Changes

- 修复受管 `.weapp-vite/tsconfig.app.json` 把 `wevu/weapp/jsx-runtime` 写入 `compilerOptions.types` 导致 TS2688 的问题。JSX 类型改由 `jsxImportSource` 解析。

- 统一可发布包的 npm SEO 元数据、公开发布配置与入口一致性检查，提升 npm 搜索与发布可靠性。

- 移除 Tailwind CSS 3 catalog，统一脚手架与工作区依赖到 Tailwind CSS 4，并减少 catalog 同步产生的无关文件变更。

- Updated dependencies:
  - @weapp-core/constants@0.2.3
  - @weapp-core/init@6.0.19
  - @weapp-core/logger@3.1.3
  - @weapp-core/schematics@6.2.3
  - @weapp-core/shared@3.2.2
  - @weapp-vite/ast@7.1.1
  - @weapp-vite/eslint@0.2.4
  - @weapp-vite/i18n@0.2.3
  - @weapp-vite/mcp@1.5.3
  - @weapp-vite/miniprogram-automator@1.2.18
  - @weapp-vite/volar@2.1.7
  - @weapp-vite/web@1.5.1
  - @wevu/api@0.3.2
  - @wevu/web-apis@1.2.42
  - rolldown-require@2.0.29
  - vite-plugin-performance@2.0.2
  - weapp-ide-cli@6.1.4
  - wevu@7.1.1

## 7.1.0

### Minor Changes

- 让 `@wevu/compiler` 在同一次模板编译中生成并消费版本化 Binding Manifest，移除 `weapp-vite` 对生成模板和脚本的 binding 二次解析；完整编译 IR 现在包含逐 dependency 更新策略和显式作用域关系，覆盖 CSS 变量样式状态、自定义指令、组件 `v-model` 修饰符及内建 template 属性等编译器生成的 mustache，且不完整清单不会启用自动 `setData.pick`。组件脚本仅注入运行时所需的精简 manifest，开发态再附加源码位置；跨文件 JSX binding 也会保留各自的源码归属和正确重映射位置。同时让 Wevu 的 `setData` 诊断按 binding id、输出路径和源码位置归因，并继续保留现有 snapshot/diff 正确性 fallback。`ScopedSlotComponentAsset` 现在直接提供必需的 `script` 与 `bindingManifest`，并移除旧的 `classStyleBindings`、`inlineExpressions`、`templateRefs` 侧通道；编译器消费者应直接 emit 新的完整资源。

  开发态 binding 源码位置保留原文件的 CRLF 源码偏移，不再使用编译中间态规范化后的换行重新计算所属源文件位置。

- 将 Wevu 的 JSX 原生元素类型改由微信、支付宝、抖音及三端公共子路径分别持有。中性入口不再默认暴露微信原生标签，旧的根入口平台类型、HTML 别名、原始宿主事件名和宽泛属性签名已移除；项目配置会按目标平台选择对应的类型入口，运行时渲染结果不变。

  自动导入的普通与泛型 Vue SFC 保留源文件必填属性、事件参数和 JSX 宿主属性，便携类型提取正确识别泛型、mapped 与 infer 的局部作用域；同时补齐 picker 数组类型、抖音 picker 的模式与日期时间属性，并同步 HTML 提示元数据及 TSX 类型回归覆盖。

  完整执行发布入口的 TypeScript 与 TSX 类型回归，补齐只读返回值、空 setup 组件实例、宿主查询类型导出及 Store action 订阅上下文的类型契约；自动导入声明通过真实 SFC/TSX 消费者验证，不再依赖生成器内部 helper 文本。

### Patch Changes

- 修复原生子组件脚本更新沿父页面组件依赖摘要触发完整重载的问题。仅当子组件已作为独立热更新入口且本次确实修改其脚本时，允许相应依赖摘要随补丁交付；配置、模板及未知组件继续保留严格重载边界。

- 修复多平台微信项目默认将小程序 npm 依赖写入项目根目录的问题，使依赖跟随实际构建输出目录，同时保留显式 npm 路径配置。

- 新增适用于静态 WXML 数据绑定的 `useAsyncDerivation()`，统一首次加载、保留旧值刷新、错误、竞态取消与作用域销毁状态，并让根入口导入稳定路由到独立响应式产物。

  终态观察者抛错时仍然结算所有 refresh 等待者，并把 Promise 的 then 访问与接管隔离在响应式依赖收集之外；带有自定义 then 访问器的原生 Promise 同样遵循异步错误契约。

  异步派生状态按每个 `status` 字面量独立建模，使条件分支和 `Extract` 等类型工具都能准确收窄状态对应的值。

- 统一组件注册和入口加载使用的真实源文件身份，避免 Windows 短文件名与长路径混用时重复发射组件入口，并确保开发快照和 HMR 入口元数据使用一致的规范路径，同时保留打包器解析出的模块 ID。

- 修复 classic HMR 中规范化后的样式资源绕过去重、导致仅修改模板时重复输出无关 WXSS 的问题。统一在内存中完成资源规范化和缓存比对，再由打包器输出，保留真实样式更新和清空目录后的完整重建。

- 修复开发模式的一次性 HMR 快照构建遗留监听器、导致组件引用方被重复失效的问题。根据 Vite 的实际监听生命周期与 classic 开发控制器的资源所有权保留常驻服务，在独立快照完成或编译失败后等待监听器回收。classic 控制器等待当前快照结束后统一关闭共享资源，避免快照关闭自身 watcher 产生自等待并中断后续更新。

- 为缺少显式配置的 React 页面生成默认 JSON 产物，保证动态与静态页面都能在微信开发者工具中注册并正常导航，同时保留已有页面及原生组件配置。

- 修复 CSS 归属处理早于 Vite 产物定稿的问题，并将增量模块图中的样式依赖与真实样式输出分离，避免内部构建标记泄漏、无关模板更新重复插入样式，以及保留的样式导入被图依赖再次内联；Tailwind 各生成阶段只处理真实样式入口，实际样式变更继续沿原有管线更新。

- 按实际构建生命周期释放 Tailwind 编译器，修复开发模式下一次性 HMR 快照未释放编译资源、重复更新导致堆内存持续增长直至耗尽的问题。长期 watch 与开发服务器继续复用编译器，快照失败和正常关闭均等待资源释放完成。

- 修复 classic HMR 在原生 layout 没有独立入口时遗漏共享模板输出的问题。增量构建根据页面登记的 layout 依赖选择模板，并继续展开嵌套 import/include，使共享模板修改后的扫描结果正确进入构建产物。

- 修复通过符号链接或 Windows junction 使用项目时，同一页面入口被重复输出的问题，保持主包与独立分包的页面产物归属一致。

- 修复启用 Web runtime prelude 时初始化器及其同步依赖反向加载 prelude 的循环依赖，并在 prelude 需要外部初始化模块时保留唯一模块实例，避免 app 再次内联执行初始化器。

  依赖分析按编译后的 JavaScript 语义解析 CommonJS 与 ESM，兼容 CommonJS 中合法的函数与 var 同名声明。

  所有 Web API 产物绑定注入均保留模块已有声明，避免覆盖 polyfill 函数或与解构绑定重复声明；明确指定空绑定集合时不再重新注入全部 API。

- 修复通过目录别名、junction 或 Windows 等价路径运行状态保持 HMR 时的源码归属判断，避免原生组件补丁被误拒绝，并确保分包 factory 的外置 npm 导入仍指向所属分包。

- 修复引用 TDesign 等原生 npm 组件的页面在状态保持热更新时生成非法模块导入的问题。更新载荷使用与首包一致的宿主路径和模块互操作，并隔离保留批次的局部绑定，避免连续更新互相覆盖。

- 修复 Vue 小程序项目在状态保持 HMR 初始构建和增量构建中解析 `@` alias 依赖的问题，确保 alias 模块进入 Rolldown 图并在依赖修改后正确更新。

- 修复 Windows 跨盘构建时逻辑入口的样式资产元数据被误当作绝对输出路径的问题，统一从图协议恢复真实页面或组件归属。共享与保留模块分块按真实路径识别逻辑入口源码，避免 junction 工作区中的组件生成与入口同名的第二个 chunk。

- 为未声明 JSON 配置的 Vue 页面生成空页面配置文件，保留已有 sidecar 配置，修复微信开发者工具拒绝导航到未注册页面的问题。

- 修复 Vue SFC 开发热更新中原始源码签名被转换结果覆盖、连续模板修改后恢复失效的问题，配置、签名与编译输入复用同一版本源码。脚本与模板或样式同时修改时同步安全脚本补丁和资源快照，保留页面交互状态；配置同时变化时仍执行必要的完整更新。

- 修复连续热更新时交互状态回退：每轮更新前捕获当前宿主状态，并在更新事务内保护快照，避免默认值变化或字段恢复默认值导致旧状态覆盖最新输入与计数。Wevu 保留宿主渲染差量基线，仅恢复响应式绑定，避免连续更新删除未变化的普通 setup 文本。

- 修复微信状态保持 HMR 输出队列吞掉写盘错误的问题：首轮输出失败时及时终止启动，增量和完整构建失败时保留待处理文件及完整构建优先级，供后续请求重试，避免错误确认更新成功或无限自动重试。原生 Vite/Rolldown 写盘成功后才更新快照与发布状态，并保留首次成功输出前的静态资源复制配置。

- 修复 Vue SFC 的 `defineOptions` 静态求值将 `i18n.behavior` 或命名空间成员错误序列化为构建占位对象的问题，保留真实运行时行为引用，避免微信开发者工具拒绝组件注册。

- 修复首次打开微信开发者工具项目前预建不完整信任记录的问题。仅更新 IDE 已完成导入的项目缓存，保留项目能力配置，避免缺失 `attr.setting` 导致编译失败和自动化连接超时。

- 托管 TypeScript 配置现在默认包含已配置的插件源码目录，并保留用户声明的 include 和 exclude。插件模板同步声明共享源码目录，避免插件编译错误加载父工作区中无关项目的 TypeScript 配置。

- 修复独立分包复用主包组件和页面布局时覆盖主包产物的问题。共享组件、布局及其静态资源现在生成到独立分包内部，并保持主包与独立分包各自的引用关系，避免页面启动时加载错误的分包运行时。

  同时修复通过符号链接目录构建时，真实源文件路径与项目路径不一致导致独立分包页面被识别为组件、丢失布局的问题。

  修复 stateful HMR 桥的页面与组件实例跟踪，覆盖未显式声明生命周期的原生页面和组件。热更新重载时恢复对应实例的交互状态并清理已卸载实例，普通导航的新实例保持独立初始状态，避免误用同模块旧快照；Wevu 重载时保留必要的内部跟踪与恢复步骤。

- 统一分包扫描与 app.json 生成时的独立分包配置，确保通过 weapp.subPackages 启用的独立分包在宿主中按相同方式加载，并保留 app.json 显式 independent 配置的优先级。

- 修复 JSX/TSX setup render 闭包中的 ref 在小程序数据解包后仍按 `value` 字段读取，导致计数、属性和循环内容为空的问题。模板与绑定清单统一使用解包后的路径，同时保留普通对象字段、循环局部变量及 JavaScript 事件闭包语义。

- 修复自动导入 Vue 组件的纯脚本更新被父页面依赖摘要误判为完整重载的问题。补齐初始 CJS 模块图，统一使用 Vite 最终 root 生成首包和补丁的模块 ID，并在替换工厂前依据已执行的旧依赖图查找接收边界，使组件更新传播到实际执行注册的逻辑入口，避免只替换配置对象而没有更新已有组件实例；更新前检查工厂完整性，保留热更新数据与旧回调，缺失工厂或接收边界时明确回退。JSX 入口源码由实际源码模块显式监听，避免页面脚本更新额外使 App 注册入口失效。父引用摘要保留模板、样式和 JSON 配置宏的变化，解析失败时保守追踪完整源码。

- 重构 Wevu 可选运行时能力的安装边界：编译产物会按模板元数据和应用选项显式安装所需能力，未使用 patch、模板 ref、内联事件、高频告警、作用域插槽或 layout 的小程序不再携带对应实现；公开 `wevu` 入口继续保留原有动态配置行为。

  能力分析沿用配置初始化表达式所属的词法作用域，不再被调用位置的同名局部变量误导；提取后的作用域插槽组件也会依据自身 layout host 元数据安装 layout 能力。

  按需 patch 与 diff 共用宿主提交跟踪，保证 setData 派发期间新增的 computed 变更不会丢失；清空模板 ref 绑定时会使旧异步查询失效，避免实例 `$nextTick` 读到已移除的引用。

- 将六个历史示例应用迁移到内置 Tailwind CSS 集成，保留单位转换与根选择器设置，补齐由 App 直接导入的纯 CSS 生成入口。原生应用继续保留业务样式和未启用 Tailwind preflight 的配置意图，多平台示例保留图标插件与原全局样式，避免外部插件被接管后丢失配置或引用不存在的生成入口。

  修复内置 Tailwind 生成入口未进入构建图仍静默成功的问题，并让完整样式使用公开 rawCss 经统一小程序转换与 finalization，保留作者 page/view 规则、单位转换和动态颜色兼容。

  保留 `@wv-keep-import` 后处理中的 Tailwind 待生成标记，避免原生 App 同时导入全局 Tailwind 与组件库样式时丢失生成产物。

- 统一在页面 JSON 输出层保留空配置，修复无显式配置的原生页及独立分包页无法在微信开发者工具中注册导航的问题，并让 React 页面复用同一输出规则。

- 普通 JSON 宏提取不再刷新无关的全局路由上下文，仅在脚本引用自动路由模块时准备路由快照，减少模板更新期间不必要的路由和支持文件操作。

- 修复微信状态保持 HMR 在组件脚本原子保存时，将父目录元数据更新与脚本更新合批后误判为完整重载的问题。父目录的普通更新不再重复触发资源快照或升级脚本补丁；真实目录新增、删除和新增页面、组件及样式文件仍保留原有拓扑更新流程。

- 修复状态保持热更新中原生完整构建被传统增量裁剪删除主入口、共享模块的问题，并区分完整、局部与追加资产输出。完整重建等待原生当前构建结束并确认完整输出持久化后才提交，避免样式或模板恢复时漏写快照；缺失输出与构建挂起会明确报错。

- 修复微信状态保持 HMR 的更新分类被无关侧车事件覆盖，以及缓存入口被误判为新增入口的问题。按源文件消费对应事件的分类，并以原生模块图确认已注册入口，避免组件样式与原生脚本更新触发多余的完整重建或阻塞补丁。

- 修复状态保持 HMR 中初次构建、完整重启和增量更新的组件配置归属问题。使用独立编译快照保留组件声明，并防止增量构建覆盖已转换静态资源，同时保留新生成的资源和脚本模块。

- 修复连续样式与脚本热更新时把脚本当作 CSS 编译的问题。样式发射使用当前构建依赖图中的实际 sidecar 文件清单，支持同批次多文件更新，并在后续构建清除过期清单，避免诊断信息变化影响构建行为。

- 修复 Tailwind 编译器读取磁盘原文而遗漏前置插件内存修改的问题。保留外链样式请求身份，将前置转换后的 CSS 交给 Core 编译器，并同步样式来源与热更新失效，避免 `@apply`、`@theme` 等构建指令泄漏到微信 WXSS。

  保留 Vue 外链样式的 scoped 与预处理流程，并隔离同源样式在不同组件中的转换结果，避免共享入口覆盖组件作用域。

- 修复已由 Vite 转换的页面样式被原生 sidecar 磁盘内容覆盖的问题。按当前模块图记录真实样式来源，保留 CSS 预转换结果，并在输出前合并尚未被消费的相邻原生样式，避免重复构建沿用过期的产物归属。

- 修复通过 TypeScript loader 启动源码 CLI 时，状态保持 HMR 引擎与 Vite 原生插件加载为不同模块实例的问题。统一使用 ESM 加载 Vite 配套的 Rolldown，确保 TypeScript 等原生转换在后置分析前执行，避免解析失败并保留原有异步依赖分析语义。

- 修复启用 Web runtime prelude 时，合并共享支持模块导致循环依赖、微信开发者工具启动出现基类未初始化错误的问题。合并会改变依赖初始化顺序时保留独立模块，由 Vite 正常输出，确保 AbortSignal 等继承链在启动时可用。

- 保留微信样式中的嵌套 CSS 变量回退与动态覆盖，修复 Tailwind 行高、渐变及 Wot 主题变量被错误替换为默认值的问题。

- 布局解析完成后一次性更新依赖和输出映射，避免 HMR 并发加载期间已有布局短暂丢失入口身份而触发不必要的完整重建。解析失败保留上一版依赖，输出阶段保留模板传递依赖，新增或移除布局仍正常更新入口图。

- 修复开发模式通过 automator 打开微信开发者工具后，控制台日志转发再次启动同一项目的问题。日志转发复用已打开的会话，连接失败时保留诊断，不再触发额外启动或重开，避免干扰小程序首屏加载。

- 修复微信状态保持 HMR 更新静态资源时，普通构建脚本覆盖 DevEngine 组件入口，导致 app.vue 更新后页面布局消失的问题。静态快照仅更新资源，保留脚本入口的 HMR 注册上下文。

- 修复页面、组件和 layout 局部样式更新被误判为全局刷新，导致微信开发者工具重载应用并丢失交互状态的问题。内置 Tailwind 样式由正常构建输出统一刷新，关闭额外全局刷新也不会停止 Tailwind 编译；显式开启时仅更新时间戳，不再补写缺失的空样式文件。

- 修复状态保持 HMR 的独立快照反复生成组件类型、编辑器提示和自动导入清单的问题。快照及其独立分包只负责渲染编译，支持文件由活动开发服务统一维护，减少组件较多时的热更新开销，并避免失败快照覆盖已有提示文件。

- 修复状态保持热更新重新加载组件引用方时重复注册入口 chunk，导致原生 DevEngine 报错的问题。既有组件复用完整扫描中已登记的入口，组件新增或移除时通过完整构建更新入口图和热更新边界，后续普通脚本更新仍能继续交付补丁。

- 修复通过相对项目目录启动 CLI 或加载配置时，Windows 包解析误将目录识别为网络路径的问题。配置加载入口统一使用绝对项目根目录，保持配置文件与输出目录相对于项目的解析规则。

- 修复 classic HMR 复用 Vite 插件时 Tailwind 编译器在首轮构建后被提前释放的问题。编译器由现有开发控制器租约持有，最后一个控制器关闭时等待其释放；无控制器的一次性开发快照仍在构建结束时及时释放，避免恢复快照内存累积。

- 修复 classic 开发模式下共享模板和嵌套 import/include 更新后仍输出旧内容的问题。增量构建会刷新整个变更批次的模板源与依赖图，隔离构建期间到达的后续事件，并在下一次请求时重放失败批次。删除后恢复模板时不再沿用旧扫描结果或已清空目录的输出缓存，全量重建也会保留未受影响页面的模板；同时正确区分名称前缀相似的分包。

- 在逻辑入口加载成功时登记编译器发现的组件，使首次构建与后续快照使用一致的入口集合，避免无关模板更新触发完整重载。

- 修复微信状态保持 HMR 下 Wevu Component 页面使用 `apply-shared` 时，全局样式更新后界面仍显示旧样式或透明背景的问题。根据页面注册选项及最终 JSON 配置生成页面自包含的全局样式快照，保留相对资源路径、页面局部样式优先级和交互状态，独立分包保持原有样式边界。

  状态保持 HMR 的增量资产写入不再重复复制 public 目录，避免静态资源覆盖本次编译产物。

- 修复微信状态保持热更新直接修改全局样式时触发完整重载的问题。通过稳定的 app.wxss 导入同目录样式资产，让全局样式变化保留页面和 App 实例；原有样式导入及资源相对路径保持不变，classic 构建行为不受影响。

- 修复状态保留热更新客户端停止后，旧请求的取消回调或迟到响应重新启动轮询的问题。停止时使旧请求失效，并拒绝停止客户端继续发送请求，同时允许新客户端正常注册和接收更新。

- 修复微信状态保持 HMR 在空输出目录启动时遗漏 public 静态资源，导致 tabBar 图标缺失并阻止模拟器启动的问题。首轮完整发布显式遵循 Vite 已解析的 publicDir 与 copyPublicDir 配置，由 Vite 原生写入阶段复制资源；后续增量发布不重复覆盖 public 文件，兼容自定义静态目录、输出路径及禁用配置。

- 修复状态保持热更新后，新打开的原生页面和新创建的组件仍使用首次注册默认数据的问题。新实例在生命周期开始前读取更新后的默认值，组件渲染同步延后到 attached，并按组件声明保留父级传入属性和活跃实例的交互状态，避免微信宿主将全部 data 镜像为实例 properties 时漏掉默认值更新。

- 将状态保持 HMR 的孤立模块加载入口登记到应用启动代码，避免共享 runtime 与重导出 chunk 形成循环依赖，保留按需初始化能力与应用启动时的单向模块依赖。

- 修复状态保持热更新时，共享 TSX 等已打包依赖一变更就重启服务并清空交互状态的问题。已进入依赖图的脚本由 Rolldown 判断补丁或完整刷新，模板与样式继续同步；未被依赖图跟踪的模块仍保留完整构建回退。

- 修复 JSX/TSX 页面热更新引用尚未执行的重导出模块时丢失模块工厂、触发完整重启的问题。状态保持 HMR 按需加载主包内的孤立依赖 chunk，保留当前页面和交互状态，并将客户端补丁失败原因传回开发服务日志。

- 修复内置 Tailwind CSS 在样式合并或重新发射后重复生成工具类的问题，确保最终样式只生成一次，并保留微信 WXSS 兼容处理和热更新后的最新样式。

- 修复 Tailwind 内容热更新时模板类名已更新而样式仍停留在旧版本的问题。CSS 输出层保留尚待生成的样式入口，由最终生成阶段更新工具类，同时继续跳过未变化的普通样式。

- 修复 Vue SFC 外部样式使用内置 Tailwind CSS 时因样式编译改变空白而丢失入口归属的问题。根据 `style src` 解析实际文件，确保预检样式和工具类统一由 Tailwind 生成器处理，避免原始编译期样式混入小程序产物，并保留别名解析与热更新依赖。

- 升级 weapp-tailwindcss 至 5.5.2，同步默认依赖与固定版本回归环境，纳入 CSS 导入解析、跨平台扫描路径及删除文件候选失效修复。保留现有 Core 编译器集成和单一 Tailwind CSS 生成入口。

  同步脚手架模板 catalog 与初始化依赖解析的离线回退版本；注册表不可用时继续保留已有项目声明的版本。

- 修复开发截图热键与后台日志桥启动之间的竞态：截图前等待正在建立的日志会话并暂停转发，恢复时复用启动状态，确保退出后不会重新激活日志桥。

- 修复 React 原生组件局部热更新时因页面 JSON 未重复输出而误报缺少配置的问题。bridge 校验优先使用当前构建产物，并在配置未变化时读取当前入口元数据；配置删除、注册移除和无效 JSON 仍会报错。

- 修复 Vue 与 JSX 热更新期间的编译状态混用问题。静态快照使用独立编译上下文，不再清空活动 DevEngine 的组件注册和模块依赖；JSX 源码 sidecar 通过兼容补丁更新，避免共享片段或页面事件修改触发组件 chunk 发射失败与完整重载。模块查询和失效分析统一使用 DevEngine 构建图，编译选项保持当前构建钩子的解析和发射上下文。

- Updated dependencies:
  - @weapp-core/constants@0.2.2
  - @weapp-core/init@6.0.18
  - @weapp-core/logger@3.1.2
  - @weapp-vite/ast@7.1.0
  - @weapp-vite/i18n@0.2.2
  - @weapp-vite/mcp@1.5.2
  - @weapp-vite/miniprogram-automator@1.2.17
  - @weapp-vite/web@1.5.0
  - @wevu/api@0.3.1
  - @wevu/web-apis@1.2.41
  - weapp-ide-cli@6.1.3
  - wevu@7.1.0

## 7.0.4

### Patch Changes

- 收敛小程序运行时兼容边界：React static bindings 不再依赖 `Object.fromEntries`，simulator 补齐 `toolInfo()`、隔离 headless evaluator 的 Node/浏览器宿主全局，并对齐微信开发者工具的 `switchTab` 成功回调与页面栈提交顺序，Wevu 页面路由状态可通过 setup instance bridge 正确识别当前原生页面；同时隔离 stateful HMR snapshot 的产物缓存，确保重复文件事件下样式更新仍由最新 snapshot 正确提交。

- Updated dependencies:
  - @weapp-vite/ast@7.0.4
  - @weapp-vite/web@1.4.21
  - wevu@7.0.4

## 7.0.3

### Patch Changes

- 修复 Wevu 首屏异步导航对宿主 `queueMicrotask` 和现代内建的隐式依赖，收紧 headless simulator 的 AppService 全局边界，并新增仅作用于小程序运行时代码的 ESLint API 门禁、模板配置与真实 DevTools 验证规范。

- Updated dependencies:
  - @weapp-core/init@6.0.17
  - @weapp-core/shared@3.2.1
  - @weapp-vite/ast@7.0.3
  - @weapp-vite/eslint@0.2.3
  - @weapp-vite/web@1.4.20
  - @wevu/web-apis@1.2.40
  - weapp-ide-cli@6.1.2
  - wevu@7.0.3

## 7.0.2

### Patch Changes

- Updated dependencies:
  - @weapp-vite/ast@7.0.2
  - @weapp-vite/web@1.4.19
  - rolldown-require@2.0.28
  - wevu@7.0.2

## 7.0.1

### Patch Changes

- 基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。
  默认 catalog 变更键：oxc-parser。命名 catalog 变更键：无。

- Updated dependencies:
  - @weapp-core/constants@0.2.1
  - @weapp-vite/ast@7.0.1
  - @weapp-vite/i18n@0.2.1
  - @weapp-vite/web@1.4.18
  - @wevu/web-apis@1.2.39
  - wevu@7.0.1

## 7.0.0

### Patch Changes

- 修复代码提升后 `require.async` 分包加载路径计算错误的问题，确保异步模块从最终输出 chunk 位置正确解析。

- Updated dependencies:
  - @weapp-core/schematics@6.2.2
  - @weapp-vite/ast@7.0.0
  - @weapp-vite/mcp@1.5.1
  - @weapp-vite/volar@2.1.6
  - @weapp-vite/web@1.4.17
  - weapp-ide-cli@6.1.1
  - wevu@7.0.0

## 6.25.1

### Patch Changes

- 修复内置 Tailwind CSS 集成对嵌套运行时配置、源码扫描规则和后置样式产物的处理，确保业务 utility 在最终 WXSS 中生成。

- Updated dependencies:
  - @weapp-vite/ast@6.25.1
  - @weapp-vite/web@1.4.16
  - wevu@6.25.1

## 6.25.0

### Patch Changes

- 新增可按需启用的内置 `weapp-tailwindcss` 集成。通过 `weapp.tailwindcss` 传入 `true` 或 core options，即可在不注册额外 Vite 插件的情况下生成 Tailwind 样式并完成小程序运行时兼容转换；默认保持关闭。

- 内置 Tailwind CSS 集成现在会在项目使用 Tailwind CSS v4 并实际引入 `@import "tailwindcss"` 时自动启用；同时自动禁用已注册的 `weapp-tailwindcss/vite` 外部插件并给出迁移提示，模板统一改用 `weapp.tailwindcss` 配置。

- 内置 Tailwind CSS 集成升级到 `weapp-tailwindcss@5.4.1` compiler API，由 core 统一完成 WXSS 最终化并按 `@source` glob 精确处理 HMR 失效；支持多入口快照复用、统一转换 WXSS、WXML、JavaScript，以及通过 `weapp.tailwindcss.compiler.maxRoots` 和 `onRootEvicted` 管理编译 root 缓存。

- 修复 Sass/Less 等预处理样式资产在 Vite 占位符阶段再次处理时的 URL 解析问题，并补充 dev、HMR 与 production 回归覆盖。

- 修复 dev 样式资产已经包含 Vite URL 占位符时再次进入 Sass 预处理导致无引号 `url(...)` 报未定义变量的问题；仅对占位符中间产物回读原始预处理源码，保持普通 CSS、production 和既有 HMR 输出路径不变。

- 修复多个 `<style src>` 合并为同一应用样式入口时，Tailwind 后置处理覆盖用户样式的问题，确保作者 CSS 与生成的 utility 一起写入最终 `app.wxss`。

- 修复状态保持 HMR 在更新原因摘要缺失时触发运行时错误的问题。

- 修复 stateful-experimental HMR 初始构建与 Vite Rolldown 版本不一致、样式 sidecar 虚拟路径无法加载以及构建失败后命令持续挂起的问题。

- 修复状态保持 HMR 后续完整重建输出省略公共运行时时被误判为初始构建的问题。

- 修复 Vue SFC 多样式入口与 weapp-tailwindcss 同时使用时，Tailwind 配置指令被重复补写到最终 `app.wxss` 的问题，确保最终小程序样式只包含已生成的合法 WXSS。

- 修复内置 `weapp-tailwindcss` 启用后 Vue 脚本变更被错误降级为全量 HMR 的问题，确保 JavaScript 增量补丁与 Tailwind 样式快照能够正确协同更新。

- 修复同一入口由多个 `<style src>` 产生多个 CSS asset 时分别写入同名 wxss、导致后写样式覆盖前写样式的问题；现在按最终 owner 样式文件稳定归组并合并片段，再统一注入共享样式和写出 `app.wxss`。

- 修复本地自动导入组件的文件名与模板标签分别使用 kebab-case 和 PascalCase 时无法解析的问题，统一按组件名的 kebab-case 语义匹配，同时保留原有注册名和生成路径。

- 将 SFC HMR 语义下沉到 `@wevu/compiler`，新增 script、template、style、config block 级签名与变更分类，并扩展可选 native 载荷保持同构回退。`weapp-vite` 仅保存编译器快照并继续通过 `ModuleGraphService` 传播失效；脚本文本候选分析统一由 `@weapp-vite/ast` 提供。

- Updated dependencies:
  - @weapp-vite/ast@6.25.0
  - @weapp-vite/web@1.4.15
  - @wevu/api@0.3.0
  - @wevu/web-apis@1.2.38
  - wevu@6.25.0

## 6.24.0

### Minor Changes

- 将 MCP 服务端升级至 TypeScript SDK v2 并显式支持 2026-07-28 协议；stdio 与 HTTP 保持旧客户端兼容，HTTP 增加 Host/Origin 防护，并新增 XPath 元素查询工具。

### Patch Changes

- 将包主页、随包文档、脚手架默认链接与小程序 JSON Schema 地址统一迁移到 `vite.weapp.dev`，确保新生成项目和公开元数据使用新的文档主域名。

- 修复小程序 npm 包中压缩形式的 ESM 导入与 `export *` 桶文件未转换为 CommonJS 的问题，避免新版微信开发者工具加载组件依赖时出现裸 `export` 语法错误。

- Updated dependencies:
  - @weapp-core/init@6.0.16
  - @weapp-core/schematics@6.2.1
  - @weapp-vite/ast@6.24.0
  - @weapp-vite/eslint@0.2.2
  - @weapp-vite/mcp@1.5.0
  - @weapp-vite/miniprogram-automator@1.2.16
  - @weapp-vite/volar@2.1.5
  - @weapp-vite/web@1.4.14
  - @wevu/api@0.2.18
  - @wevu/web-apis@1.2.37
  - rolldown-require@2.0.27
  - weapp-ide-cli@6.1.0
  - wevu@6.24.0

## 6.23.0

### Minor Changes

- 完善 glass-easel 全链路兼容：补齐宿主 JSON schema 与显式启用配置，统一 WXML 序列化和旧指令归一化，新增 `wv analyze --glass-easel-check` 稳定诊断，并扩展组件泛型、插件产物与 DevTools/headless 插件运行时回归。WebView glass-easel 保持为基础库 `3.8.12` 以上由用户主动开启的兼容方案，脚手架不默认启用。

### Patch Changes

- 修复 Wevu 模板中 `v-for` 使用嵌套或复杂 `:key` 表达式时被截断的问题。编译器现在会自动生成带内部基础类型 key 的列表投影，覆盖父子多层、兄弟、对象映射、解构循环和基础类型列表，并在用户数据占用 `__wv_key_*` / `__wv_value_*` 保留字段时输出明确诊断。mpcore 同步按循环作用域解析自定义组件事件的动态 dataset，保持 headless 与真实宿主语义一致。

- 修复新版微信开发者工具中 automator 启动重复打开项目和嵌套就绪探针放大总超时的问题，并支持按 npm 包配置复制文件范围，减少原生小程序组件库进入构建产物的无关文件和首次启动压力。

- 修复开发模式下内部 Vite 服务重复监听构建输出目录的问题，避免 Windows 中 Vant Weapp 等生成文件被占用时触发 `EBUSY` 并导致开发服务退出。

- 修复 `dev -o` 通过官方 CLI 打开项目后未启动项目稳定 automator 端口，以及 automator 启动耗尽超时预算后重复等待的问题，确保控制台转发、截图、MCP 与 IDE 自动化能够及时恢复并连接当前项目，同时保留打开前仅复用已有会话的行为。

- Updated dependencies:
  - @weapp-core/init@6.0.15
  - @weapp-core/schematics@6.2.0
  - @weapp-core/shared@3.2.0
  - @weapp-vite/ast@6.23.0
  - @weapp-vite/eslint@0.2.1
  - @weapp-vite/mcp@1.4.16
  - @weapp-vite/miniprogram-automator@1.2.15
  - @weapp-vite/volar@2.1.4
  - @weapp-vite/web@1.4.13
  - @wevu/api@0.2.17
  - @wevu/web-apis@1.2.36
  - weapp-ide-cli@6.0.8
  - wevu@6.23.0

## 6.22.0

### Minor Changes

- 新增可脱离 Vite 使用的 `@weapp-vite/i18n` 运行时、编译器、原生 catalog 命令和微信构建 npm 入口。运行时统一采用 `createI18n()` 工厂实例和 `i18n.global`，通过 `i18n.behavior` 接入组件、通过 `i18n.page()` 适配传统 Page，并移除未发布的旧 singleton 入口；weapp-vite 同时提供 locale JSON 扫描校验、简单占位符预编译、WXS 模板改写、HMR，以及主包、普通分包和独立分包的资产与实例边界。

- 新增 Wevu 兼容性清单与静态 API 防护，补齐 SFC scoped、CSS Modules 和 CSS `v-bind()` 的编译及运行时桥接，并同步模板、网站和迁移文档。

### Patch Changes

- 修复独立分包最终产物在主构建中被输出插件重复处理的问题。

- 修复 Vue 与 JSX 模板中的 JavaScript 数字字面量被原样输出到 WXML 的问题。编译时会将二进制、八进制、十六进制和带分隔符的 Number 转为十进制，并按小程序数据边界安全转换 BigInt，避免模板编译错误和精度丢失。

- 修复 `weapp.styles.include` 显式匹配 `app.vue` 时未向 `app.wxss` 注入共享样式的问题，同时保持默认配置不修改应用级样式入口。

- 升级 uview-plus 兼容基线至 3.8.112，更新小程序兼容补丁、组件矩阵和模板依赖目录。

- Updated dependencies:
  - @weapp-core/constants@0.2.0
  - @weapp-vite/ast@6.22.0
  - @weapp-vite/eslint@0.2.0
  - @weapp-vite/i18n@0.2.0
  - @weapp-vite/web@1.4.12
  - @wevu/web-apis@1.2.35
  - wevu@6.22.0

## 6.21.0

### Minor Changes

- 新增 `weapp.styles` 主包共享样式入口，可生成独立的目标平台样式文件，并按作用范围注入主包与普通分包页面或组件；支持通过 `inject: false` 仅生成文件，同时保持独立分包的资源隔离。

### Patch Changes

- 新增 `weapp.chunks.preserveModules` 配置，可按 `srcRoot` 相对路径保留匹配源码模块的独立产物路径，便于调试定位和构建产物审计。

- 修复 `pnpm deps:up` 无法进入显式工作区同步模式的问题，确保依赖升级后能正确恢复 `catalog:` 声明并通过 Rolldown 单版本校验。

- 修正分包预下载分析中的同名路由方法误报，支持独立分包到主包的 `__APP__` 建议，按触发页所属包汇总实际产物体积与共享的 2 MB 预下载额度，并确保只读分析完成后回收构建资源。

- 将工作区依赖声明同步从普通 `pnpm i` 中移出，避免安装后改写受 Git 跟踪的 manifest 和生成 catalog；新增 `pnpm deps:up` 作为显式升级入口，并提供 Git 索引锁诊断与安全清理命令。

- 修复 Sass Embedded 子进程在构建和分析命令结束后未被清理、导致 CLI 无法自然退出的问题，确保目标样式扩展为 CSS 时仍会注入共享样式入口，并兼容 Windows 上无盘符 POSIX file URL 的模块路径归一化。

- Updated dependencies:
  - @weapp-vite/ast@6.21.0
  - @weapp-vite/web@1.4.11
  - wevu@6.21.0

## 6.20.5

### Patch Changes

- 修复局部构建后 `preloadRule`、`tabBar` 与默认启动页仍引用未参与构建页面或分包的问题，确保生成的 `app.json` 与本次构建范围保持一致。

- 开发模式检测到 Skyline 渲染配置时，提示微信开发者工具的热重载限制，自动关闭项目私有配置中的热重载并降级为 classic，避免修改源码后预览无响应。

- 升级工作区非 TypeScript 依赖并同步公共包的发布意图，覆盖 SWC、Vue tooling、Tailwind CSS、dayjs 等版本；同时兼容 SWC 1.16 函数体 AST 结构和 weapp-tailwindcss 5.3 的 Skyline 样式入口。

- 将 uview-plus 兼容基线升级至 3.8.108，补充小说阅读器与增强 Tabs 的自动导入和全运行时测试矩阵，同步新版小程序兼容补丁，并确保 Options API 局部 SFC 组件入口在并发构建中稳定注册和解析。

- 新增微信分包预下载规则的显式配置合成与 `wv analyze --preload` 静态建议，帮助审计跨分包跳转并保持手写 `preloadRule` 优先。

- 修复 headless simulator 对入口页、ESM/CJS 模块、测试桥接事件与运行时状态的处理，并修复支付宝 SJS 顶层 CommonJS 导出转换，补充对应回归测试。

- 修复状态保持 HMR 未继承轮询 watcher 配置的问题，确保原子重命名保存源码时能够稳定检测变更并生成增量补丁。

- 升级除 TypeScript 外的工作区依赖，同步 Oxc、Rolldown、SWC、Sass、weapp-tailwindcss 与脚手架模板依赖基线，并保持构建产物使用一致版本。

- Updated dependencies:
  - @weapp-vite/ast@6.20.5
  - @weapp-vite/mcp@1.4.15
  - @weapp-vite/miniprogram-automator@1.2.14
  - @weapp-vite/web@1.4.10
  - rolldown-require@2.0.26
  - weapp-ide-cli@6.0.7
  - wevu@6.20.5

## 6.20.4

### Patch Changes

- 将包版本、预发布、恢复发布和公开 AI 发布指引统一迁移到 pnpm versioning 与 repoctl，并明确 `.changeset` 仅作为 pnpm change-intent 存储目录。

- 修复开发模式下原生组件模板等 sidecar 文件在原子保存时可能因模块图短暂缺失而漏掉增量构建的问题，确保已注册的入口依赖持续参与 HMR。

- 新增 React 小程序最佳实践 skill，更新全部公开 skills、官网 AI 入口与脚手架生成的协作指引，并加入公开 skill 防漂移校验。

- Updated dependencies:
  - @weapp-vite/ast@6.20.4
  - @weapp-vite/web@1.4.9
  - wevu@6.20.4

## 6.20.3

### Patch Changes

- 🐛 **修复入口注入、请求运行时兼容、shared chunk 路径调整和构建后代码重写未完整组合 sourcemap 的问题，统一提交外部、hidden 与 inline 最终映射，避免生成代码行号偏移或映射越过原始源码范围。** [#811](https://github.com/weapp-vite/weapp-vite/pull/811) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.20.3`, `wevu@6.20.3`, `@weapp-vite/web@1.4.8`

## 6.20.2

### Patch Changes

- 🐛 **修复插件模板在微信开发者工具自动化打开时被错误按小程序模式校验的问题，保留插件项目的 `compileType: "plugin"` 与 `version: "dev"` 开发配置；同时增强已打开 automator 会话的就绪检查、缺失 SDKVersion 兼容和 IDE E2E 分层入口，使 `e2e:ide:full` 默认执行核心高信号套件，完整逐文件回归保留在 `e2e:ide:full:exhaustive`。** [#802](https://github.com/weapp-vite/weapp-vite/pull/802) by @sonofmagic

- 🐛 **支持原生支付宝项目直接使用 `.axml` / `.acss` 接入 weapp-vite，并让页面、组件、分包、自动路由、watcher 与原生 layout 按目标平台稳定选择 sidecar；原生支付宝语法保持不变，便携 WXML 和 Vue SFC 仍会转换为支付宝产物，因此原生页面与 Vue 页面可以在同一项目渐进共存。同时修复 `import-sjs` 被错误降级以及独立 SJS 被转换为 `module.exports` 的问题，并补充原生组件、原生分包、wevu runtime、`antd-mini` 与官方 `minidev` 编译复验。** [#799](https://github.com/weapp-vite/weapp-vite/pull/799) by @sonofmagic

- 🐛 **统一 Rolldown 依赖的 workspace catalog 引用，避免 pnpm 更新后将 catalog 协议写回为固定版本；同时同步 magic-string、sass-embedded 及相关构建依赖版本，并更新脚手架模板 catalog。** [`b8e2739`](https://github.com/weapp-vite/weapp-vite/commit/b8e2739f3d72bcc939146d1e744ef2a341f25423) by @sonofmagic

- 🐛 **修复 Vue 模板中 optional chaining 嵌套在空值合并表达式时未被降级的问题，确保生成的 WXML 不再包含小程序不支持的 `?.`。** [#808](https://github.com/weapp-vite/weapp-vite/pull/808) by @sonofmagic

- 🐛 **修复开发模式启用 Web Runtime 后使用自定义组件时运行时共享模块导出缺失的问题，避免微信开发者工具加载组件时报 `resolveMiniProgramPlatform is not a function`。** [#810](https://github.com/weapp-vite/weapp-vite/pull/810) by @sonofmagic

- 🐛 **支持原生抖音项目直接使用 `.ttml` / `.ttss` 接入 weapp-vite，并让页面、组件、分包、自动路由、watcher、layout、WXS 与 npm 原生组件按目标平台稳定选择和输出资源；原生抖音语法保持不变，便携 WXML 与 Vue SFC 仍会转换为抖音产物，因此原生业务与 Vue/wevu 页面可以在同一项目渐进共存。** [#801](https://github.com/weapp-vite/weapp-vite/pull/801) by @sonofmagic

- 🐛 **修复 `wv prepare` 扫描不含脚本块的 Vue SFC 时误用 JSX 解析模板的问题，纯模板组件现在可以正常生成自动导入与类型支持文件，不再输出相邻 JSX 元素或 Vue 绑定语法解析错误。** [#803](https://github.com/weapp-vite/weapp-vite/pull/803) by @sonofmagic

- 🐛 **补齐抖音平台描述符在 `@weapp-core/shared` 中的发布记录，并同步脚手架模板 catalog 与运行时依赖版本：模板依赖更新到 `magic-string@^1.1.1`、`rolldown@1.2.4`，`weapp-vite` 同步 `@vercel/detect-agent@^1.2.5`，Web runtime 统一使用 workspace catalog 中的 Rolldown 版本。** [`5fab295`](https://github.com/weapp-vite/weapp-vite/commit/5fab295bf59c714e39ebae7c617040c93692650b) by @sonofmagic

- 🐛 **修复 wevu 页面在微信开发者工具 stateful HMR 中的原生注册与运行时刷新衔接问题，避免已装饰的生命周期定义被再次写回 HMR bridge 导致递归调用，并在保留 ref 状态的同时让普通 setup 返回值跟随新代码刷新；同时补强 app/layout/page/bootstrap alias HMR 的 IDE 回归覆盖。** [#802](https://github.com/weapp-vite/weapp-vite/pull/802) by @sonofmagic

- 🐛 **统一微信开发者工具的 CLI-first 打开流程，默认先打开项目再连接 automator，避免部分 DevTools 版本在自动化启动阶段反复回退。新增 `wv ide doctor` 诊断 CLI、服务端口、登录、项目会话和 DevTools 能力，并改进开发快捷键重复操作提示。** [#807](https://github.com/weapp-vite/weapp-vite/pull/807) by @sonofmagic

- 🐛 **默认将 Vue 模板中的 PascalCase 组件标签及其自动生成的 `usingComponents` 配置转换为 kebab-case，避免微信开发者工具因 WXML 标签含大写字母而无法识别。** [#809](https://github.com/weapp-vite/weapp-vite/pull/809) by @sonofmagic
- 📦 Updated 11 dependencies [`dcee1d2`](https://github.com/weapp-vite/weapp-vite/commit/dcee1d2c7efe5dca0ff3751c4c9d4f5ea83a4e89)
  <details><summary>Details</summary>

  `weapp-ide-cli@6.0.6`, `@weapp-vite/miniprogram-automator@1.2.13`, `wevu@6.20.2`, `rolldown-require@2.0.25`, `@weapp-core/shared@3.1.1`, `@weapp-vite/web@1.4.7`, `@weapp-core/init@6.0.14`, `@wevu/api@0.2.16`, `@weapp-vite/ast@6.20.2`, `@weapp-vite/mcp@1.4.14`, `@wevu/web-apis@1.2.34`

  </details>

## 6.20.1

### Patch Changes

- 🐛 **修复源码根目录包含构建输出目录时，stateful HMR 反复监听自身产物导致初次构建无法完成的问题；隔离独立分包与主包的 Vite 插件状态，避免 Tailwind CSS 初始产物偶发为空或归属错误；同时避免 `dev -o` 将已连接但暂时无法截图的微信开发者工具会话误判为未打开并重复启动。** [#797](https://github.com/weapp-vite/weapp-vite/pull/797) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.20.1`, `wevu@6.20.1`, `@weapp-vite/web@1.4.6`

## 6.20.0

### Minor Changes

- ✨ **新增 React 19 小程序运行时、React JSX 构建配置和 React 项目模板，支持可选的 SWC React Compiler，并支持 React、Wevu 与原生组件通过动态 props、自定义事件和默认插槽双向互操作。** [#718](https://github.com/weapp-vite/weapp-vite/pull/718) by @sonofmagic

### Patch Changes

- 🐛 **修复 CLI 构建模式与外部 `NODE_ENV` 冲突时环境变量错误的问题，确保 `process.env.NODE_ENV` 与 `import.meta.env.DEV`、`import.meta.env.PROD` 和命令模式保持一致。** [#795](https://github.com/weapp-vite/weapp-vite/pull/795) by @sonofmagic

- 🐛 **修复 `buildScope` 与自动路由分包识别冲突导致的分包页面被错误加入主包并参与构建的问题。** [#794](https://github.com/weapp-vite/weapp-vite/pull/794) by @sonofmagic

- 🐛 **修复 JSX/TSX 页面入口解析、自动路由扫描与开发模式 HMR 脏入口追踪。** [`6a30db7`](https://github.com/weapp-vite/weapp-vite/commit/6a30db785a917debb3fac1dcb7c85ff007ad5cad) by @sonofmagic

- 🐛 **补充 wevu JSX/TSX 编译、运行时和 HMR 回归测试覆盖。** [`187e12c`](https://github.com/weapp-vite/weapp-vite/commit/187e12c85876163b7283eb26f53e4ebe948c467f) by @sonofmagic
- 📦 Updated 6 dependencies [`e5a8f23`](https://github.com/weapp-vite/weapp-vite/commit/e5a8f23e9bdceadaaebc0c9d747303ba221b42b8)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.17`, `wevu@6.20.0`, `@weapp-vite/ast@6.20.0`, `weapp-ide-cli@6.0.5`, `@weapp-vite/web@1.4.5`, `@wevu/web-apis@1.2.33`

  </details>

## 6.19.4

### Patch Changes

- 🐛 **修复构建后 npm 路径、平台 API 和动态全局对象重写继续沿用旧 sourcemap，导致原生 TypeScript 产物无法准确回溯源码位置的问题。** [#785](https://github.com/weapp-vite/weapp-vite/pull/785) by @sonofmagic
- 📦 **Dependencies** [`e9856a1`](https://github.com/weapp-vite/weapp-vite/commit/e9856a11c2d687a8cb3244f6672dbfe1bd67194e)
  → `wevu@6.19.4`, `@weapp-vite/web@1.4.4`, `@weapp-vite/ast@6.19.4`

## 6.19.3

### Patch Changes

- 🐛 **统一 `wv dev` 的 HMR 启动、切换和更新日志文案，减少冗长提示并提升终端输出的一致性。** [`f635efc`](https://github.com/weapp-vite/weapp-vite/commit/f635efc847af98c13438495caf5dafc62ab61dda) by @sonofmagic

- 🐛 **自动补充依赖升级发布记录。** [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de) by @sonofmagic
  涉及包：
  - @weapp-vite/web：dependencies.postcss-selector-parser、dependencies.rolldown
  - @wevu/compiler：dependencies.postcss-selector-parser
  - @weapp-vite/miniprogram-automator：dependencies.ws
  - rolldown-require：peerDependencies.rolldown
  - weapp-vite：dependencies.rolldown
  - create-weapp-vite：基于 weapp-vite / wevu 的依赖升级联动更新脚手架模板

- 🐛 **修复微信状态保持 HMR 连续更新 Tailwind 任意值时的重复构建与页面栈超时问题；缩短样式刷新合并窗口，并避免把未变化的小程序资产重复写入开发者工具，提升添加、修改和删除 Tailwind 类时的热更新速度与稳定性。** [#784](https://github.com/weapp-vite/weapp-vite/pull/784) by @sonofmagic

- 🐛 **为原生小程序模板 JSON 配置补充编辑器智能提示所需的 `$schema`，并统一组件使用 `apply-shared` 样式隔离策略以共享 `app.wxss` 全局样式。** [`fa74e0e`](https://github.com/weapp-vite/weapp-vite/commit/fa74e0e9704f5f9e02cf30956a86d71eca760003) by @sonofmagic
- 📦 Updated 11 dependencies [`8d7c0a2`](https://github.com/weapp-vite/weapp-vite/commit/8d7c0a292cd98462ba127f7ab4fd5077a09b54de)
  <details><summary>Details</summary>

  `@wevu/api@0.2.15`, `@weapp-vite/miniprogram-automator@1.2.12`, `@weapp-vite/web@1.4.3`, `rolldown-require@2.0.24`, `@weapp-core/schematics@6.1.0`, `@wevu/web-apis@1.2.32`, `wevu@6.19.3`, `weapp-ide-cli@6.0.4`, `@weapp-vite/volar@2.1.3`, `@weapp-vite/mcp@1.4.13`, `@weapp-vite/ast@6.19.3`

  </details>

## 6.19.2

### Patch Changes

- 🐛 **微信小程序开发模式默认根据开发者工具的热重载设置自动选择 HMR 运行时，并在启动时显示当前模式与切换方法；同时确保 Web API 网络默认值在分包和共享 chunk 的多份运行时实例之间保持一致，并避免截图协议超时后在同一 DevTools 连接上继续叠加请求。** [#778](https://github.com/weapp-vite/weapp-vite/pull/778) by @sonofmagic

- 🐛 **修复默认 wevu 模板安装 axios 后真机调试可能白屏的问题：自动识别请求客户端依赖时默认提前生成 request globals app prelude，确保页面模块执行前已经安装 `fetch`、`XMLHttpRequest` 和 `URL` 等兼容全局对象。** [#774](https://github.com/weapp-vite/weapp-vite/pull/774) by @sonofmagic

- 🐛 **修复微信开发者工具热重载运行时缺少 `DevRuntime` 导致模板启动白屏的问题，并在自动模式下增加兼容性降级与模板回归覆盖。** [#781](https://github.com/weapp-vite/weapp-vite/pull/781) by @sonofmagic

- 🐛 **修复 Vite 8 / Rolldown 1.2 下微信状态保持 HMR 的补丁注册与模块重执行流程，避免补丁定义被旧页面或组件注册覆盖。** [#775](https://github.com/weapp-vite/weapp-vite/pull/775) by @sonofmagic

- 🐛 **修复 CSS `pre` 插件处理结果未传递到 Tailwind 与小程序样式 sidecar 输出的问题，样式生成现在优先使用 Vite 管线中的内存内容。** [#782](https://github.com/weapp-vite/weapp-vite/pull/782) by @sonofmagic
- 📦 Updated 8 dependencies [`b055929`](https://github.com/weapp-vite/weapp-vite/commit/b055929f8c18a2a9be800eff88f8f7806a9a4f46)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.16`, `@wevu/web-apis@1.2.31`, `@weapp-vite/miniprogram-automator@1.2.11`, `@weapp-vite/web@1.4.2`, `wevu@6.19.2`, `weapp-ide-cli@6.0.3`, `@weapp-vite/mcp@1.4.12`, `@weapp-vite/ast@6.19.2`

  </details>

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

- 📦 Updated 9 dependencies [`c7d8514`](https://github.com/weapp-vite/weapp-vite/commit/c7d85143aeb5edaaf5d1902a8bd3d5fe09ef570e)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.19.1`, `@weapp-vite/miniprogram-automator@1.2.10`, `@weapp-vite/web@1.4.1`, `@wevu/api@0.2.14`, `rolldown-require@2.0.23`, `weapp-ide-cli@6.0.2`, `wevu@6.19.1`, `@wevu/web-apis@1.2.30`, `@weapp-vite/mcp@1.4.11`

  </details>

## 6.19.0

### Minor Changes

- ✨ **新增 uview-plus 3.8.86 全组件解析器与三端兼容示例，并完善 uni-app SFC 的条件编译、sidecar、Web 子组件解析、样式预处理和 headless 宿主 API 兼容。** [#758](https://github.com/weapp-vite/weapp-vite/pull/758) by @sonofmagic

- ✨ **新增面向真实小程序编译产物的页面与组件测试基础设施，提供共享运行时内核、逻辑 WXML 查询与交互、严格宿主 mock、Vitest 隔离适配和 weapp-vite 程序化测试构建入口。** [#761](https://github.com/weapp-vite/weapp-vite/pull/761) by @sonofmagic

- ✨ **新增微信普通分包原生动态导入模式，将符合条件的静态 `import()` 转换为 `require.async()`，同时修复异步 require 源码扩展名未改写的问题，并补齐模拟器兼容支持。** [#759](https://github.com/weapp-vite/weapp-vite/pull/759) by @sonofmagic

- ✨ **扩展 Web runtime 对原生小程序与 wevu Vue SFC 项目的自动扫描、编译和宿主初始化能力，为全部内置模板提供统一的 Web 开发与构建命令，并通过工作区生产构建及 Playwright 矩阵持续验证浏览器运行链路。** [#756](https://github.com/weapp-vite/weapp-vite/pull/756) by @sonofmagic

- ✨ **新增实验性的 uni-app Vue SFC 组件库兼容层与 `WotUiResolver()`，支持显式白名单依赖的条件编译、外部组件图、样式资源和双端注册，并补齐 Wot UI 2.2.0 全部 99 个公开组件在微信小程序、Web 与 headless 运行时所需的编译和运行时语义。外部组件产物使用微信允许的稳定目录名，避免组件文件因命中双下划线保留目录规则而被开发者工具忽略。** [#757](https://github.com/weapp-vite/weapp-vite/pull/757) by @sonofmagic

### Patch Changes

- 🐛 **修复跨分包 `require(path, callback, errorCallback)` 被当成同步 CommonJS 依赖并提升到主包的问题，统一通过 `require.async()` Promise 通道输出异步模块，同时补充 callback、Promise 与真实小程序运行时回归覆盖。** [#755](https://github.com/weapp-vite/weapp-vite/pull/755) by @sonofmagic

- 🐛 **修复真实微信开发者工具自动化中的会话复用、页面重启、日志收集与截图清理稳定性问题，避免 `forwardConsole` 重复连接现有会话，并降低完整 IDE E2E 在组件库和 GitHub issue 回归场景中的重复启动成本。** [#770](https://github.com/weapp-vite/weapp-vite/pull/770) by @sonofmagic

- 🐛 **修复 `wv build --sourcemap` 未透传到 Vite 构建配置，以及分包 npm 本地化重写后原生 TypeScript 页面 sourcemap 继续沿用旧映射导致行号错乱的问题。** [#771](https://github.com/weapp-vite/weapp-vite/pull/771) by @sonofmagic

- 🐛 **修复 Web 运行时原生页面调用 `setPageLayout()` 时缺少当前页面实例的问题，并补齐 Web 页面布局扫描、动态布局切换与布局组件渲染。** [`fe71afa`](https://github.com/weapp-vite/weapp-vite/commit/fe71afa9a67d74c3a1e0581d9d36038681e3037c) by @sonofmagic

- 🐛 **降低 wevu 在正常 tree-shaking 下的小程序与 Web 运行时体积，并让微信开发者工具 HMR 稳定识别新版 preserve-modules 产物，避免局部更新后出现运行时 vendor 模块缺失。** [#762](https://github.com/weapp-vite/weapp-vite/pull/762) by @sonofmagic

- 🐛 **修复 Web 运行时页面跳转未同步 history 路由，以及页面栈旧页面仍可见的问题。** [`57a60b0`](https://github.com/weapp-vite/weapp-vite/commit/57a60b09c62cda3810061705a15faef65a1bf652) by @sonofmagic

- 🐛 **修复 Web 生产构建中的共享 chunk 包含带哈希依赖模块时被错误重命名为 vendor 文件的问题，确保应用共享 chunk 继续使用配置对应的稳定名称。** [#754](https://github.com/weapp-vite/weapp-vite/pull/754) by @sonofmagic
- 📦 Updated 11 dependencies [`878073f`](https://github.com/weapp-vite/weapp-vite/commit/878073f8819a21f7e6baa96d13cf3f7e552d2158)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.15`, `@weapp-vite/web@1.4.0`, `wevu@6.19.0`, `@wevu/api@0.2.13`, `@weapp-vite/ast@6.19.0`, `weapp-ide-cli@6.0.1`, `@weapp-vite/miniprogram-automator@1.2.9`, `@weapp-vite/mcp@1.4.10`, `@wevu/web-apis@1.2.29`, `@weapp-core/shared@3.1.0`, `@weapp-core/init@6.0.13`

  </details>

## 6.18.7

### Patch Changes

- 📦 **Dependencies** [`fc2bbed`](https://github.com/weapp-vite/weapp-vite/commit/fc2bbed4b642e9203d750799801ed6e43df321be)
  → `wevu@6.18.7`, `@weapp-vite/ast@6.18.7`

## 6.18.6

### Patch Changes

- 📦 **Dependencies** [`64b74ad`](https://github.com/weapp-vite/weapp-vite/commit/64b74ad0a04c16f7281ce789ffdc47836d1f9fef)
  → `wevu@6.18.6`, `@weapp-vite/ast@6.18.6`

## 6.18.5

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b) by @sonofmagic
  - 默认 catalog 变更键：@vue/language-core, oxc-parser, postcss, rolldown, sass, stylelint, vue-tsc, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。
  - 同时适配 Monaco Editor 0.56 的 worker 公开入口，恢复 Dashboard 构建。

- 🐛 **修复 Vue SFC 使用裸包路径的 `<style src>` 时，外部样式加载失败并将完整 SFC 源码错误送入 CSS 编译的问题；同时修复 Windows 下 CJS 外部依赖绝对路径中的反斜杠被错误转义，确保 `app.json.ts` 脚本配置可以稳定加载依赖。** [#729](https://github.com/weapp-vite/weapp-vite/pull/729) by @sonofmagic

- 🐛 **使用 Vite/Rolldown 真实模块图追踪静态与动态 import、别名、npm、外部链接源码以及小程序 template、style、JSON、WXS、layout 和 `usingComponents` sidecar 依赖，修复增量构建中 importer 传播不完整、无关入口被重复标脏及 sidecar 新增删除失效不稳定的问题。** [#735](https://github.com/weapp-vite/weapp-vite/pull/735) by @sonofmagic

- 🐛 **引入声明式 runtime provider 契约，让原生小程序、wevu Vue SFC 与 Web 构建通过稳定虚拟入口选择各自运行时，并在入口缺失或契约版本不匹配时给出明确诊断。** [#736](https://github.com/weapp-vite/weapp-vite/pull/736) by @sonofmagic

- 🐛 **修复 stateful HMR 对脚本 sidecar 源文件的边界识别与更新传播，增强 mp core 模拟器的宿主 `wx` 调用、页面方法超时、路由元数据和页面生命周期栈语义，使真实微信开发者工具与 headless 测试在导航及运行时状态上保持一致。** [`86cfba7`](https://github.com/weapp-vite/weapp-vite/commit/86cfba7065ec5bd9915e9023edba3ad7f3a67bb1) by @sonofmagic
- 📦 Updated 12 dependencies [`71e0e70`](https://github.com/weapp-vite/weapp-vite/commit/71e0e70cc7a466d67236a406d47f261ac57c815b)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.18.5`, `@weapp-vite/miniprogram-automator@1.2.8`, `@weapp-vite/web@1.3.37`, `rolldown-require@2.0.22`, `wevu@6.18.5`, `weapp-ide-cli@6.0.0`, `@weapp-core/constants@0.1.14`, `@weapp-core/shared@3.0.6`, `@wevu/web-apis@1.2.28`, `@weapp-core/init@6.0.12`, `@wevu/api@0.2.12`, `@weapp-vite/mcp@1.4.9`

  </details>

## 6.18.4

### Patch Changes

- 🐛 **修复复杂插件调度下 Vue SFC 主请求与样式虚拟请求可能跳过编译分流的问题，避免原始 `<template>`、`<script>` 或 `<style>` 内容进入 Babel 与 Vite CSS 处理阶段。** [#725](https://github.com/weapp-vite/weapp-vite/pull/725) by @sonofmagic

- 🐛 **对齐公开 AI skills 与当前 weapp-vite 实现，补充状态保持型 HMR、插件双产物、wevu/router、Web runtime、DevTools runtime e2e 和 native AST 性能边界，并同步脚手架指引与触发回归入口。** [`b3c1865`](https://github.com/weapp-vite/weapp-vite/commit/b3c1865d6ab58ef39b30dd9a30b7ef4005893a87) by @sonofmagic
- 📦 Updated 5 dependencies [`213a8e6`](https://github.com/weapp-vite/weapp-vite/commit/213a8e6a410198b54c499e29ad8c5d8d86bbaeb2)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.18.4`, `@weapp-vite/web@1.3.36`, `rolldown-require@2.0.21`, `wevu@6.18.4`, `@weapp-vite/volar@2.1.2`

  </details>

## 6.18.3

### Patch Changes

- 🐛 **优化 Vue SFC 页面配置热更新：仅修改 JSON 宏或 `<json>` 时复用已编译的脚本、模板与样式结果，避免重复执行完整 Vue 编译，并在混合变更或缓存不可用时自动回退。** [#719](https://github.com/weapp-vite/weapp-vite/pull/719) by @sonofmagic

- 🐛 **升级 `weapp-vite` 的类型声明构建依赖，并同步脚手架模板使用的 PostCSS 与 Vite Inspect 版本。** [`7cb75ef`](https://github.com/weapp-vite/weapp-vite/commit/7cb75ef58c8faebf85fd9c21a1925c88b19f6f21) by @sonofmagic
- 📦 **Dependencies**
  → `wevu@6.18.3`, `@weapp-vite/ast@6.18.3`

## 6.18.2

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`040c361`](https://github.com/weapp-vite/weapp-vite/commit/040c361c7756d5e3cfaa5effe703fda78f014108) by @sonofmagic
  - 默认 catalog 变更键：postcss。命名 catalog 变更键：无。

- 🐛 **修复后处理插件覆盖原生页面 layout 分支的问题，并修正 Vant 模板的按钮事件绑定，使 Tailwind 模板可以在运行时正常切换布局。** [`3822635`](https://github.com/weapp-vite/weapp-vite/commit/3822635e618a36101bfc0d9e668d96a37d8db564) by @sonofmagic

- 🐛 **新增微信开发者工具实验性状态保持热更新，可在安全的 JavaScript 与 Vue 更新中保留原生 Page、原生 Component 和 wevu 页面状态，并在不兼容更新时自动回退完整重载。** [#717](https://github.com/weapp-vite/weapp-vite/pull/717) by @sonofmagic
- 📦 Updated 6 dependencies [`1da0fdf`](https://github.com/weapp-vite/weapp-vite/commit/1da0fdf3c0c838c838f3ad7e14ceb7aa161f825c)
  <details><summary>Details</summary>

  `@weapp-vite/volar@2.1.1`, `@weapp-core/constants@0.1.13`, `wevu@6.18.2`, `@weapp-vite/web@1.3.35`, `@wevu/web-apis@1.2.27`, `@weapp-vite/ast@6.18.2`

  </details>

## 6.18.1

### Patch Changes

- 🐛 **修复 Web Runtime URL polyfill 解析自定义协议根路径时重复插入路径分隔符的问题，并让 installer 与 chunk 局部绑定统一校验宿主 URL 的相对路径语义，使 `URL` 构造器和 `URL.parse()` 的结果与 Web 标准行为保持一致。** [#715](https://github.com/weapp-vite/weapp-vite/pull/715) by @sonofmagic
- 📦 Updated 6 dependencies [`7caa834`](https://github.com/weapp-vite/weapp-vite/commit/7caa8345cfc208b9a1321cba6d7cf4b7965a9221)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.2.7`, `@wevu/web-apis@1.2.26`, `weapp-ide-cli@5.4.12`, `wevu@6.18.1`, `@weapp-vite/mcp@1.4.8`, `@weapp-vite/ast@6.18.1`

  </details>

## 6.18.0

### Minor Changes

- ✨ **优化构建启动、自动路由、配置发现和 npm 处理流程：并行执行可独立的目录扫描、配置加载、包信息解析、文件复制与平台归一化任务，并复用 managed tsconfig、组件 metadata、入口探测和本地 npm 依赖闭包缓存。多分包项目会减少串行等待、重复文件系统查询和 bundle 后处理遍历，提升开发启动与生产构建吞吐。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- ✨ **系统优化开发态 HMR 与输出生成链路：收敛 shared chunk、模块图、CSS importer、WXML/WXS 和 Wevu runtime 的重复扫描，复用入口、依赖图与 bundle 索引，并通过代表入口和精确输出目标缩小增量重建范围。共享脚本、样式、Tailwind 内容与模板依赖更新会减少无关入口编译和重复产物写入，降低大型项目持续开发时的热更新延迟。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- ✨ **增强微信开发者工具真实运行时与自动化链路稳定性。新版 DevTools 中 Page 域 RPC 超时后，页面查询、数据读取、setData 和页面方法调用会降级到 App-Service route 查询，避免自动化探针长期卡住；同时完善真实 DOM 与运行时状态验收，降低 request globals 场景的 setData 传输体积，并保持 native 加速能力缺失时的回退路径。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- ✨ **新增可选的 native AST 批量分析与性能评估能力，将同一份脚本上的多项静态检查合并为一次 JS 与 Rust 通信和一次解析，并在 bundle rewrite 热路径复用分析缓存。native binding 未配置、加载失败或执行失败时继续回退 Babel、Oxc 与 Vue compiler 路径，保持现有构建兼容性。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- ✨ **修复多类开发态增量更新稳定性问题，包括根入口脚本未重新写出、带点号入口被误识别、Vue JSON 宏与外部样式复用旧缓存、auto-routes 配置未刷新、共享 WXML/WXS 与 SCSS 原子保存漏更新、Tailwind 内容刷新复用旧 JIT 输出，以及支付宝原生样式依赖更新范围不完整。相关场景现在会在保持局部 HMR 的同时正确刷新配置、脚本、模板和样式产物。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

- ✨ **升级 Vue SFC 与 Wevu 编译热路径：共享 SFC parse、组件元信息、模板标签和 props 分析结果，为静态 JSON 宏与 defineOptions 提供直接快路径，并在默认关闭 sourcemap 时跳过无用映射生成。连续 HMR、自动导入和多组件页面会减少重复 Vue/Babel 解析；同时修复普通 TypeScript 泛型箭头函数被误判为 JSX，以及路由成功导航后 currentRoute 与 from 状态未及时同步的问题。** [`1f62703`](https://github.com/weapp-vite/weapp-vite/commit/1f62703e60b9db5223ef349ad4dff7ac4f16bdfc) by @sonofmagic

### Patch Changes

- 🐛 **修复微信开发者工具真实运行时中的插件页面识别、插件路由跳转、选择器查询、WXML 读取与页面栈切换稳定性，并确保 Wevu 组件注册在默认导出前完成。IDE 自动化现在会对受限协议提供明确的降级证据，同时保留真实路由、DOM 状态和构建产物验收。** [`99a816a`](https://github.com/weapp-vite/weapp-vite/commit/99a816ab79b0d93aed711a5b54f4ae4b0a4a86e3) by @sonofmagic
- 📦 Updated 7 dependencies [`da04b13`](https://github.com/weapp-vite/weapp-vite/commit/da04b1334bd47f5b7182f61b17e66908aad9ca3f)
  <details><summary>Details</summary>

  `@weapp-vite/web@1.3.34`, `rolldown-require@2.0.20`, `@weapp-vite/miniprogram-automator@1.2.6`, `weapp-ide-cli@5.4.11`, `@weapp-vite/mcp@1.4.7`, `@weapp-vite/ast@6.18.0`, `wevu@6.18.0`

  </details>

## 6.17.8

### Patch Changes

- 🐛 **修复模板产物最终输出阶段遗漏的 Vue 事件简写归一化，避免后处理插件或原生模板中残留 `@tap` 导致开发者工具 WXML 语法错误。** [`f0f163a`](https://github.com/weapp-vite/weapp-vite/commit/f0f163ae105be187742ac361f5c9443172f95f75)

- 🐛 **修复 dev 模式下自动路由新增或删除后，依赖 `weapp-vite/auto-routes` 的 app 入口可能继续复用旧虚拟模块内容的问题，避免 Windows 等较慢文件事件环境中出现 app.js 未同步最新路由的 HMR 结果。** [`c3fbbf7`](https://github.com/weapp-vite/weapp-vite/commit/c3fbbf74ed681c5ab71a85a70994f97281045c65)

- 🐛 **修复 wevu 模板开发模式热更新后内部运行时导出绑定漂移的问题，避免 `setWevuDefaults is not a function`、`createApp is not a function` 等由错误 vendor chunk 引发的运行时错误。** [`1a684f5`](https://github.com/weapp-vite/weapp-vite/commit/1a684f52e4ee9bb57bbac288dd021dc6916524f9)
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.8`, `wevu@6.17.8`

## 6.17.7

### Patch Changes

- 5ea6fe6: 修复 wevu 项目开发模式下普通 TS 文件从 `wevu` 根入口导入页面 hook 或响应式 API 时，HMR 后可能把运行时成员绑定到错误 vendor chunk 的问题。现在增量构建会稳定重写并补齐 wevu runtime 访问，避免微信开发者工具热更新后出现 `onShareAppMessage is not a function` 或 `unref is not a function`。

  同时修复 Vue SFC 页面经历 JSON 宏等局部 HMR 后，普通 TS 依赖到页面入口的增量依赖图被局部 bundle 覆盖的问题。后续修改共享 composable 或 store 时会继续命中真实页面入口，确保页面 JS 与相关 shared chunks 一起热更新。

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.7`, `wevu@6.17.7`

## 6.17.6

### Patch Changes

- ce0043a: 修复 `app.vue` 在开发热更新期间被直接写入未完成打包脚本的问题，避免入口产物残留 `@/` 等业务别名 import，导致微信开发者工具报模块未定义。

  同时修复共享依赖模块变更后 `common.js` 可能复用旧内容的问题，确保页面、布局、入口和公共依赖热更新后微信开发者工具能加载到最新产物。

- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.6`, `wevu@6.17.6`

## 6.17.5

### Patch Changes

- ba6c8c3: 修复开发模式 HMR 后 `wevu/router` 等 wevu 子入口可能残留为裸包导入的问题，避免微信开发者工具重新加载入口时出现模块未定义错误。
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.5`, `wevu@6.17.5`

## 6.17.4

### Patch Changes

- 🐛 **修复 Vue SFC 项目在开发态修改 layout 或其他入口触发 HMR 后，`app.js` 可能保留裸 `require("wevu")`，导致微信开发者工具报 `module 'wevu.js' is not defined` 的问题。** [`c77bcec`](https://github.com/weapp-vite/weapp-vite/commit/c77bcec6162f21f3e262dfde240fc217200b18a3) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.17.4`, `wevu@6.17.4`

## 6.17.3

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`06588a6`](https://github.com/weapp-vite/weapp-vite/commit/06588a6469679c665632bdc6e98f7c93177050de) by @sonofmagic
  - 默认 catalog 变更键：autoprefixer, vite, weapp-tailwindcss。命名 catalog 变更键：weapp-tailwindcss-fixed(weapp-tailwindcss)。

- 🐛 **修复开发态长截图在复杂页面上依赖 `Page.getWindowProperties` 容易超时的问题，并让 `wv dev -o` 的 `s` 截图热键保持默认整页长截图，同时避免截图期间的日志桥 automator 会话干扰截图协议。** [`1806559`](https://github.com/weapp-vite/weapp-vite/commit/1806559c3d461b9bccca25dfdbde316a08f6ef50) by @sonofmagic

- 🐛 **修复 `wv dev -o` 启动阶段优先通过 automator 打开微信开发者工具时，在部分 DevTools 环境下每次都提示回退到普通 open 流程的问题。现在开发态首次打开会先使用官方 CLI 普通 open，再连接已打开的自动化会话；只有手动强制重开时才继续使用 automator 打开。** [`fc1a664`](https://github.com/weapp-vite/weapp-vite/commit/fc1a66479d1e0c5bdb5673734fb27395a635e94d) by @sonofmagic

- 🐛 **修复 `wv dev -o` 开发快捷键截图在微信开发者工具 automator 会话卡住或连接到错误默认会话时失败的问题。现在按 `s` 会使用当前项目派生的 automator 端口执行普通视口截图，不再默认触发更重的整页长截图链路，也不会复用 dev 日志桥接的共享会话缓存。** [`fae7be1`](https://github.com/weapp-vite/weapp-vite/commit/fae7be12865489a549a1e5f179e3e765806565a6) by @sonofmagic

- 🐛 **修复 `wv dev -o` 在微信开发者工具普通打开回退后继续预热 automator，导致同一次启动内可能重复拉起或关闭重开 DevTools 的问题。** [`1cffd85`](https://github.com/weapp-vite/weapp-vite/commit/1cffd8536898fc1ced7f32d695ce2e0b07906164) by @sonofmagic
- 📦 **Dependencies** [`1806559`](https://github.com/weapp-vite/weapp-vite/commit/1806559c3d461b9bccca25dfdbde316a08f6ef50)
  → `weapp-ide-cli@5.4.10`, `wevu@6.17.3`, `@weapp-vite/ast@6.17.3`

## 6.17.2

### Patch Changes

- 🐛 **修复页面在 HMR 后引用 `weapp-vendors/*runtime*.js` 时，运行时 vendor chunk 被增量裁剪导致微信开发者工具报 “module is not defined” 的问题。** [`c01fbf9`](https://github.com/weapp-vite/weapp-vite/commit/c01fbf93b2ba4aeca8d207c6797ed590f90f5412) by @sonofmagic

- 🐛 **为 `weapp-vite/runtime` 新增原生 layout 宿主访问 API：`registerLayoutHosts`、`unregisterLayoutHosts`、`resolveLayoutHost` 与 `waitForLayoutHost`。原生页面现在可以直接调用 layout 内注册的 toast、message 等共享反馈节点，不需要在业务页面里手写 layout 组件注册表。** [`8440d46`](https://github.com/weapp-vite/weapp-vite/commit/8440d46e2785444423b7211f99477e732e01e0ea) by @sonofmagic

- 🐛 **修复开发态 `weapp-vite/runtime` 在初次构建和 HMR 后产物形态不一致的问题。现在 dev 模式会从初次构建开始稳定产出 `weapp-vendors/weapp-vite-runtime.js`，避免页面脚本热更新后首次新增 runtime vendor 模块时，微信开发者工具出现 `module 'weapp-vendors/weapp-vite-runtime.js' is not defined`。** [`e24c663`](https://github.com/weapp-vite/weapp-vite/commit/e24c663b5077d474605e2d17a97cb912e7abd2a0) by @sonofmagic
- 📦 Updated 8 dependencies [`75e79fb`](https://github.com/weapp-vite/weapp-vite/commit/75e79fb08afc3165ff66fefeffe42623ffb48d62)
  <details><summary>Details</summary>

  `@weapp-core/shared@3.0.5`, `@weapp-core/init@6.0.11`, `@wevu/api@0.2.11`, `@weapp-vite/web@1.3.33`, `wevu@6.17.2`, `@weapp-vite/ast@6.17.2`, `weapp-ide-cli@5.4.9`, `@wevu/web-apis@1.2.25`

  </details>

## 6.17.1

### Patch Changes

- 🐛 **修复 `dev -o` / `dev:open` 场景下 forwardConsole 可能显示已连接但无法持续收到微信开发者工具控制台日志的问题。现在日志桥会优先绑定项目专属 automator 会话，并在普通 open 回退场景下自动连接已打开的开发者工具会话，同时保持日志订阅可用，避免打开或编译后的页面上下文刷新导致终端不再收到小程序日志。** [`3a549d7`](https://github.com/weapp-vite/weapp-vite/commit/3a549d758d7493d59e1395a6dc59b3c5dab82423) by @sonofmagic
  - 同时调整微信开发者工具打开后的项目稳定流程，默认不再调用 DevTools `/v2/resetfileutils`，避免每次打开项目时触发 `wx.saveFile` / `wx.removeSavedFile` 废弃 API 警告；如确需恢复旧的 fileutils 重置行为，可通过 `WEAPP_VITE_RESET_IDE_FILEUTILS=1` 显式开启。

- 🐛 **优化 `forwardConsole` 在用户终端中的日志输出格式。小程序 `console` 转发日志现在直接以 `[mini:level] message` 单行输出，避免被 CLI logger 二次包装成额外的 `WARN` / `ERROR` 标题、时间戳和空行，同时继续保留用户终端的颜色展示与 AI 终端的无色输出。** [`fa8ad11`](https://github.com/weapp-vite/weapp-vite/commit/fa8ad11ceae87c2762b91de35a66bdea6d8f26fe) by @sonofmagic

- 🐛 **修复 `wv dev -o` 打开微信开发者工具后没有稳定接入 `forwardConsole` 的问题，避免日志桥接在自动化会话未就绪时二次拉起开发者工具，并优化小程序日志的终端颜色展示。** [`cd13a17`](https://github.com/weapp-vite/weapp-vite/commit/cd13a176f129a82cf6e4b58a5ba7449d77bd2175) by @sonofmagic

- 🐛 **修复升级 rolldown 后因全局覆盖 Vite 内部 rolldown 版本导致的构建失败；现在保留 Vite 声明的内部 rolldown 版本，同时继续校验工作区直接使用的 rolldown 版本保持一致。** [`ba39ecc`](https://github.com/weapp-vite/weapp-vite/commit/ba39ecc7ca44117428bf8fba9a19c4684d0623dc) by @sonofmagic
- 📦 Updated 8 dependencies [`3a549d7`](https://github.com/weapp-vite/weapp-vite/commit/3a549d758d7493d59e1395a6dc59b3c5dab82423)
  <details><summary>Details</summary>

  `weapp-ide-cli@5.4.8`, `@weapp-vite/miniprogram-automator@1.2.5`, `@weapp-vite/ast@6.17.1`, `@weapp-vite/web@1.3.32`, `@wevu/api@0.2.10`, `@weapp-vite/mcp@1.4.6`, `@wevu/web-apis@1.2.24`, `wevu@6.17.1`

  </details>

## 6.17.0

### Minor Changes

- ✨ **升级 Babel 相关依赖到 8.x，并同步适配 Babel 8 的 AST 与 ESM 导出变化。WXS 转换继续保持 CommonJS/ES5 输出，Vue SFC 编译和 VS Code 扩展中的动态 import、泛型剥离、可选链调用识别、组件宏元数据提取和脚手架依赖目录也同步兼容新的 Babel 行为。** [#690](https://github.com/weapp-vite/weapp-vite/pull/690) by @sonofmagic

### Patch Changes

- 🐛 **为 weapp-vite 的高频构建与 HMR 插件钩子补充 Rolldown hook filter，并跳过无页面特性提示的 wevu 页面脚本解析；同时在模板、脚本、JSON 等非样式 HMR 中跳过共享样式后处理、复用已生成输出剔除未变化文件，并只在样式相关 HMR 后触发 app.wxss touch，减少无关模块和样式文件进入写出尾段，提升增量更新体验。** [#688](https://github.com/weapp-vite/weapp-vite/pull/688) by @sonofmagic
  - 修复自动路由新增/删除和共享依赖更新时 HMR 输出白名单遗漏根入口与运行时 shared chunk 的问题，确保 app.js、运行时 chunk、typed-router 与页面产物在增量构建中同步写出。
  - 复用源码未变化的 Vue SFC 编译缓存，避免 dev emit 刷新阶段重复编译页面入口，降低多平台模板 HMR 的增量等待时间。
  - 修复自动路由拓扑变化后紧接 app.vue 宏更新时 app.js 可能复用旧 routes 快照的问题，确保 Windows 等文件事件顺序更敏感的平台也能稳定同步新增页面。
  - 模板性能对比报告新增 build 峰值 RSS、HMR GC 后 heapUsed 与 RSS 指标，便于在同一份报告里同时观察构建耗时、增量更新耗时和内存占用变化。

- 🐛 **为 `dev -o`、`open`、`build -o` 和 `ide --open` 增加微信开发者工具自动恢复：当打开后项目索引刷新或自动化会话准备失败时，默认自动关闭并重开一次目标项目，并提供 `--no-open-recovery` 与 `WEAPP_VITE_DISABLE_IDE_OPEN_RECOVERY=1` 用于禁用该行为。** [`ed39b50`](https://github.com/weapp-vite/weapp-vite/commit/ed39b50d80c90869ae136713815bab5f74218906) by @sonofmagic

- 🐛 **优化微信开发者工具打开后的异常提示：当服务端口关闭、项目索引刷新失败或自动化会话无法建立时，CLI 会输出可直接执行的恢复步骤，引导用户开启服务端口、关闭并重新打开 DevTools、手动导入项目目录或开启调试日志。** [`af4e02c`](https://github.com/weapp-vite/weapp-vite/commit/af4e02c01bfb2fa2ce4c73197861a4ed2ad14db1) by @sonofmagic

- 🐛 **修复开发模式下自动路由 HMR 更新 app 脚本时，部分平台可能未将 `app.js` 作为本轮 HMR 输出保留，导致新增路由已经进入 `app.json` 但 `globalData` 里的自动路由数据仍然滞后的问题。** [#688](https://github.com/weapp-vite/weapp-vite/pull/688) by @sonofmagic

- 🐛 **修复 wevu + Tailwind CSS 模板开发态热更新后 `app.js` 可能残留裸 `wevu/internal-runtime` 导入的问题。现在编译产物会在写盘前统一改写到 bundler 已产出的 wevu vendor chunk，避免微信开发者工具在修改 `bg-white` 到 `bg-[red]` 等样式类后报 `module 'wevu/internal-runtime.js' is not defined`，并补充真实 DevTools HMR 回归覆盖。** [`8d3e842`](https://github.com/weapp-vite/weapp-vite/commit/8d3e8429f6acbfd84131666ab04f289b86165923) by @sonofmagic
- 📦 Updated 5 dependencies [`1913990`](https://github.com/weapp-vite/weapp-vite/commit/1913990553bbe8da9bb2ba577db8a35d337a77c3)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.17.0`, `@weapp-vite/miniprogram-automator@1.2.4`, `@weapp-vite/mcp@1.4.5`, `weapp-ide-cli@5.4.7`, `wevu@6.17.0`

  </details>

## 6.16.47

### Patch Changes

- 🐛 **优化 HMR 热路径中的 AST 预检逻辑，减少组件属性和页面特性分析在无关源码上的 Babel/Oxc 解析开销，并为 HMR lab 增加 Babel/Oxc 引擎横向对比报告能力。** [`477ca39`](https://github.com/weapp-vite/weapp-vite/commit/477ca391b93313286412a62a468b854c4b3ccbf2) by @sonofmagic
- 📦 **Dependencies** [`2c1cd18`](https://github.com/weapp-vite/weapp-vite/commit/2c1cd185723bce707adc5caa51a3092d82f07434)
  → `@wevu/web-apis@1.2.23`, `wevu@6.16.47`, `@weapp-vite/ast@6.16.47`

## 6.16.46

### Patch Changes

- 🐛 **修复 `wv open` 默认通过微信开发者工具 automator 临时包装项目打开的问题，并避免 `wv open` / `wv dev -o` 在官方 CLI 打开项目成功后继续通过 DevTools HTTP `/open` 二次打开项目。同时会从官方 CLI 本次输出中捕获真实服务端口，避免后续 fileutils 与 engine build 刷新误连旧端口。** [`8a75b6e`](https://github.com/weapp-vite/weapp-vite/commit/8a75b6e86990a76449e17cb02365b95ed1b4d967) by @sonofmagic
- 📦 Updated 4 dependencies [`8a75b6e`](https://github.com/weapp-vite/weapp-vite/commit/8a75b6e86990a76449e17cb02365b95ed1b4d967)
  <details><summary>Details</summary>

  `weapp-ide-cli@5.4.6`, `@wevu/web-apis@1.2.22`, `wevu@6.16.46`, `@weapp-vite/ast@6.16.46`

  </details>

## 6.16.45

### Patch Changes

- 🐛 **优化默认 `auto` 模式下的 HMR 入口收敛逻辑。直接编辑页面或组件入口时，不再因为稳定公共 chunk 的 importer 很多而扩散成大量入口重新构建；普通旁路模板、样式、JSON 更新也不再强制 full shared chunk refresh，同时保留依赖驱动、layout、配置类和旁路拓扑变化的跨入口刷新能力。** [#681](https://github.com/weapp-vite/weapp-vite/pull/681) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.45`, `wevu@6.16.45`

## 6.16.44

### Patch Changes

- 🐛 **在 AI 开发环境中默认随 `wv dev` / `wv open` 自动启动项目级 MCP 服务，并支持通过 `--mcp`、`--no-mcp` 与 `WEAPP_VITE_MCP` 显式覆盖。** [`577a360`](https://github.com/weapp-vite/weapp-vite/commit/577a3606259f132e8a047a896ebb6203003a3cd0) by @sonofmagic

- 🐛 **升级 workspace catalog 中的 rolldown、Vue、esbuild、sass 与 weapp-tailwindcss 版本，并同步 create-weapp-vite 模板 catalog。安装阶段现在会禁用 pnpm 11 的 optimistic repeat install 早退，确保重新执行 `pnpm i` 时仍会刷新受管 catalog 与 package.json 引用。** [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d) by @sonofmagic

- 🐛 **补齐 Web Runtime 的 File 兼容层，并让 FormData 的 append/set 支持文件名参数；weapp-vite 的请求全局被动绑定同步提供 File，避免第三方请求库在模块初始化阶段读取自由变量时缺少构造器。** [#678](https://github.com/weapp-vite/weapp-vite/pull/678) by @sonofmagic

- 🐛 **修复 `wv dev -o` 打开微信开发者工具时频繁提示不支持自动 engine build 刷新的问题。现在 HTTP engine build 接口不可用时会回退到官方 CLI 刷新项目，减少启动 warning 并避免模拟器继续读取旧状态。** [`c3cfed8`](https://github.com/weapp-vite/weapp-vite/commit/c3cfed863ba555c8b1a8a038de7c8325a64f7e07) by @sonofmagic

- 🐛 **精简 `wv dev` 自动启动 MCP 时的终端输出，不再默认打印 runtime ready 与 AI 客户端初始化命令；相关 MCP 地址和初始化命令改为在开发快捷键帮助面板中查看。** [`41b89a7`](https://github.com/weapp-vite/weapp-vite/commit/41b89a743ef1ead5236431a99291871240fc7ea7) by @sonofmagic

- 🐛 **修复微信多端项目构建后缺少 `app.miniapp.json` 的问题。存在项目根 `project.miniapp.json` 时，构建产物会同步生成运行时需要读取的 `app.miniapp.json`。** [`5307608`](https://github.com/weapp-vite/weapp-vite/commit/5307608966c903a1c3bdca93fb4221183a0f78d4) by @sonofmagic

- 🐛 **修复反复执行 `wv dev -o` 时会无条件关闭并重开微信开发者工具的问题。现在 dev 启动期会优先复用并刷新已打开的目标项目，只有手动触发重开动作时才关闭当前窗口，减少连续启动/关闭后的 DevTools 连接抖动。** [`b44d56d`](https://github.com/weapp-vite/weapp-vite/commit/b44d56df6c54fb45ac83e57b9e7ecd2ab27d7681) by @sonofmagic

- 🐛 **修复 wevu 页面布局、作用域插槽和无脚本组件在真实小程序运行时中的输出稳定性，并增强 DevTools 自动化连接、截图和 HMR fixture 的清理与恢复，避免 IDE 全量回归受残留会话或脏 fixture 状态影响。** [#679](https://github.com/weapp-vite/weapp-vite/pull/679) by @sonofmagic

- 🐛 **修复 Vue SFC 在开发模式下每次保存都会刷新虚拟样式请求的问题。现在只有 `<style>` 内容变化时才更新样式请求 HMR token，减少 Tailwind 模板反复保存时触发的 CSS 重处理和内存峰值；同时补充 Tailwind 模板与 e2e app 的 HMR 内存回归守卫。** [`68b44b9`](https://github.com/weapp-vite/weapp-vite/commit/68b44b968f8724361e686904fc5ef9eb1ad5fb0f) by @sonofmagic
- 📦 Updated 8 dependencies [`7df6ac4`](https://github.com/weapp-vite/weapp-vite/commit/7df6ac4c8dfc677aeb63b370c6a835a5baa0c51d)
  <details><summary>Details</summary>

  `@weapp-vite/web@1.3.31`, `rolldown-require@2.0.19`, `wevu@6.16.44`, `@weapp-vite/miniprogram-automator@1.2.3`, `@wevu/web-apis@1.2.21`, `weapp-ide-cli@5.4.5`, `@weapp-vite/mcp@1.4.4`, `@weapp-vite/ast@6.16.44`

  </details>

## 6.16.43

### Patch Changes

- 🐛 **修复 `weapp-vite dev -o` 通过 automator 打开带 `miniprogramRoot` 项目时可能切到临时哈希目录的问题。开发模式现在直接打开真实项目目录，打开后的 HTTP 编译刷新失败时也不会回退到会创建临时 wrapper 的 automator 编译；开发态 `s` 截图热键会保留真实项目根，避免微信开发者工具监听临时拷贝导致后续热更新失效。** [`9799aa2`](https://github.com/weapp-vite/weapp-vite/commit/9799aa221f999a1dbd28ab95b21723336e8de680) by @sonofmagic

- 🐛 **修复 `dev --open` 在 `forwardConsole` 已连接时跳过微信开发者工具打开与项目刷新流程的问题。现在启动阶段会强制执行 IDE 打开、fileutils 重置和编译刷新，避免小程序产物已经重新构建但开发者工具不响应文件变化。** [`462ce06`](https://github.com/weapp-vite/weapp-vite/commit/462ce06950a53f542c1ef587617a18c433f2049f) by @sonofmagic

- 🐛 **修复多个 TailwindCSS 模板同时执行 `pnpm dev:open` 时，截图、MCP 与其他微信开发者工具联动可能连接到默认全局 automator 端口或其他项目窗口的问题。开发态普通 open 后会为真实项目根目录准备独立的默认 automator 会话，MCP runtime 默认保留真实项目根目录，确保多开场景下各模板的热更新、截图和运行时调试都绑定到自己的项目。** [`16150fa`](https://github.com/weapp-vite/weapp-vite/commit/16150fa2039be50c0cd124688bdc43266181800d) by @sonofmagic

- 🐛 **修复多个模板或项目同时/顺序运行 `weapp-vite dev -o` 时，微信开发者工具 automator 默认端口可能复用旧项目窗口的问题。`dev:open` 现在会为每个真实项目派生稳定的 automator 端口，并将截图、MCP 与会话重建路径绑定到对应项目，避免热更新、截图或 MCP 误连到其它模板。** [`2221135`](https://github.com/weapp-vite/weapp-vite/commit/2221135ba56eea877feee3480d6eacebcf5f4cb9) by @sonofmagic

- 🐛 **修复 `weapp-vite dev -o` 在目标项目已由微信开发者工具打开时仍可能反复关闭并重新拉起的问题。开发服务启动阶段现在会优先复用已打开项目，并在自动打开 IDE 期间暂停开发态快捷键输入，避免终端按键被误触发为再次重开；手动按 `o` 重新打开项目的快捷键行为保持不变。** [`39e872d`](https://github.com/weapp-vite/weapp-vite/commit/39e872d9b6d6b017d8dfe50e56b00ece7771eb13) by @sonofmagic

- 🐛 **修复无业务 props 的 Vue SFC 组件在 `setup` 中调用 `useSlots()` 或 `defineSlots()` 时无法读取父级传入插槽的问题。编译收尾阶段现在会在脚本使用 slot 元数据时为组件同步注入 `vueSlots` 等内部属性，确保默认插槽和具名插槽的存在性检测可用。** [#676](https://github.com/weapp-vite/weapp-vite/pull/676) by @sonofmagic
- 📦 Updated 4 dependencies [`9799aa2`](https://github.com/weapp-vite/weapp-vite/commit/9799aa221f999a1dbd28ab95b21723336e8de680)
  <details><summary>Details</summary>

  `weapp-ide-cli@5.4.4`, `@weapp-vite/mcp@1.4.3`, `wevu@6.16.43`, `@weapp-vite/ast@6.16.43`

  </details>

## 6.16.42

### Patch Changes

- 🐛 **修复 `weapp.srcRoot` 使用非默认目录时，托管 `tsconfig.app.json` 仍固定包含 `../src/**/\*`的问题，避免小程序源码文件向上解析到错误的工作区 tsconfig 后导致`wv dev/build` 报错。** [`47ebea8`](https://github.com/weapp-vite/weapp-vite/commit/47ebea849717124ad422e98f704bb126b9542f1f) by @sonofmagic
  - 当用户手动修改 `weapp.srcRoot` 后，若现有 `.weapp-vite/tsconfig.app.json` 的源码 include 与新配置不匹配，`wv prepare`、`wv dev` 与 `wv build` 会明确告警，并在继续运行前自动重新生成正确的 `.weapp-vite` 支持文件。
  - `wv dev` 运行中检测到 Vite 配置变更并重启小程序构建时，也会重新同步这些支持文件，避免运行中的 `srcRoot` 调整继续沿用旧的托管 tsconfig。
  - 相关 CLI 提示中的建议命令统一使用 `wv prepare` 简写。
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.42`, `wevu@6.16.42`

## 6.16.41

### Patch Changes

- 🐛 **修复 wevu 在 performance 模式下 scoped slot 与默认 slot 首屏同步失败的问题，确保插槽 owner 与静态 slot 元数据在真实小程序运行时稳定传递，并避免 prop-backed 插槽组件触发运行时循环更新；同时增强微信开发者工具 IDE e2e 的模拟器启动失败恢复能力，在 DevTools 内部缓存状态损坏时自动清理并重试。Vue SFC 模板编译现在会将静态对象字面量 prop 直接输出为小程序 WXML 对象表达式，并且仅在全部 slot 元数据无条件、slot 名可作为普通标识符输出时静态内联 `vueSlots`，其他动态、条件、循环或非标识符 slot 名继续使用运行时绑定，避免微信 IDE 无法解析 computed object key。** [#669](https://github.com/weapp-vite/weapp-vite/pull/669) by @sonofmagic

- 🐛 **修复 dev 模式下修改 Vite/weapp-vite 配置后开发构建卡在重启流程的问题。配置重载现在会保留运行时服务状态引用，跳过普通 HMR 成功日志，并在重启后继续响应后续文件变更。** [#670](https://github.com/weapp-vite/weapp-vite/pull/670) by @sonofmagic

- 🐛 **增强 `weapp-vite init` 对原生微信小程序项目的迁移能力，自动识别源码根目录并补齐受管 TypeScript 支持文件，使 JS/TS 原生模板初始化后可以直接通过 `weapp-vite build` 构建。** [`28d92ce`](https://github.com/weapp-vite/weapp-vite/commit/28d92ce007d3fcce9b49efe31343fa58c1117272) by @sonofmagic

- 🐛 **修复干净 CI 环境中小程序构建会被工作区根 `tsconfig` references 牵引到缺失 `.weapp-vite` 支持文件的问题，确保受管 TypeScript 项目在构建前完成必要的 tsconfig bootstrap。** [#669](https://github.com/weapp-vite/weapp-vite/pull/669) by @sonofmagic

- 🐛 **升级模板与初始化流程中的 weapp-tailwindcss 默认版本，并增强 weapp-ide-cli 在截图、审计和当前页面查询场景下的目录创建与超时提示，降低残留 DevTools 会话导致 IDE 自动化任务卡住时的排查成本。** [#671](https://github.com/weapp-vite/weapp-vite/pull/671) by @sonofmagic
- 📦 Updated 4 dependencies [`f9938cd`](https://github.com/weapp-vite/weapp-vite/commit/f9938cd7a7ac73ec8e4fba85582eddbd1f6388d6)
  <details><summary>Details</summary>

  `weapp-ide-cli@5.4.3`, `wevu@6.16.41`, `@weapp-core/init@6.0.10`, `@weapp-vite/ast@6.16.41`

  </details>

## 6.16.40

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.16.40`, `@weapp-vite/ast@6.16.40`

## 6.16.39

### Patch Changes

- 🐛 **修复 Vue 编译中解析已存在的相对文件 chunk 时仍进入 Vite tsconfig paths resolver 的问题，避免 monorepo clean CI 下误读取无关工作区应用缺失的 `.weapp-vite` 受管 tsconfig。** [`160027f`](https://github.com/weapp-vite/weapp-vite/commit/160027f6bd2332c7c44cee19185f8b3d55fc4baa) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.39`, `wevu@6.16.39`

## 6.16.38

### Patch Changes

- 📦 Updated 5 dependencies [`90f71b0`](https://github.com/weapp-vite/weapp-vite/commit/90f71b013cd6314977d3054fedbbc043eb24dcfd)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.2.2`, `weapp-ide-cli@5.4.2`, `@weapp-vite/mcp@1.4.2`, `@weapp-vite/ast@6.16.38`, `wevu@6.16.38`

  </details>

## 6.16.37

### Patch Changes

- 📦 **Dependencies** [`8f7b0e5`](https://github.com/weapp-vite/weapp-vite/commit/8f7b0e58e4105d23df2c67e75eef771ec2f48907)
  → `@weapp-vite/web@1.3.30`, `@weapp-vite/ast@6.16.37`, `wevu@6.16.37`

## 6.16.36

### Patch Changes

- 🐛 **修复微信开发者工具登录失效后 open 流程可能重复提示登录重试的问题，并让截图与 MCP/DOM 自动化连接在登录恢复后复用同一套重试流程。** [`56f4ecd`](https://github.com/weapp-vite/weapp-vite/commit/56f4ecd00bbfcebd3ad79958fd0e944c089d9b4d) by @sonofmagic
- 📦 Updated 5 dependencies [`574c130`](https://github.com/weapp-vite/weapp-vite/commit/574c130f8c18b40cb60af8c97e38cd2db46da1ad)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.2.1`, `weapp-ide-cli@5.4.1`, `@weapp-vite/mcp@1.4.1`, `@weapp-vite/ast@6.16.36`, `wevu@6.16.36`

  </details>

## 6.16.35

### Patch Changes

- 🐛 **修复 Vue SFC 样式在 HMR 重建时可能跳过 `@wv-keep-import` 后处理的问题，确保产物稳定输出为 `@import`。** [#659](https://github.com/weapp-vite/weapp-vite/pull/659) by @sonofmagic
- 📦 Updated 6 dependencies [`643c2fe`](https://github.com/weapp-vite/weapp-vite/commit/643c2fe8c0e64d3a817503d3080162b51c0d314a)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.2.0`, `weapp-ide-cli@5.4.0`, `@weapp-vite/mcp@1.4.0`, `@wevu/web-apis@1.2.20`, `wevu@6.16.35`, `@weapp-vite/ast@6.16.35`

  </details>

## 6.16.34

### Patch Changes

- 🐛 **修复 custom resolver 返回 Vue SFC 组件时的入口识别问题。现在 `resolvedId` 即使省略 `.vue` 后缀，也会按真实 SFC 入口解析并注入 Vue slot 元数据，同时保持组件样式参与构建输出。** [#656](https://github.com/weapp-vite/weapp-vite/pull/656) by @sonofmagic

- 🐛 **优化微信开发者工具缺少 engine build 接口时的错误处理，避免将 DevTools 返回的 HTML 404 原样暴露为构建失败，并在打开 IDE 时跳过不兼容的自动刷新步骤。** [#655](https://github.com/weapp-vite/weapp-vite/pull/655) by @sonofmagic

- 🐛 **修复开发模式下配置文件变更触发重启时，入口扫描错误被分包扫描覆盖的问题。现在重启会重新加载应用入口和分包元数据，并保持 `app.vue`、`app.ts` 搭配 `app.json.ts` 等入口配置组合的扫描结果，避免被误报为缺少 `app.json`。** [#654](https://github.com/weapp-vite/weapp-vite/pull/654) by @sonofmagic
- 📦 **Dependencies** [`7270058`](https://github.com/weapp-vite/weapp-vite/commit/7270058ab053d5ede8be9b8817bc655b076db419)
  → `weapp-ide-cli@5.3.3`, `@weapp-vite/ast@6.16.34`, `wevu@6.16.34`

## 6.16.33

### Patch Changes

- 🐛 **修复 performance 预设下极简 slot 场景仍可能误渲染 fallback 的问题。组件初始同步时会把 `vueSlots`、`__wvSlotOwnerId` 与 `__wvSlotScope` 同步到原生顶层 data，并且自动 `setData.pick` 会稳定保留这些 slot 桥接字段，避免普通插槽和作用域插槽在首轮渲染中读取到默认空值。** [#647](https://github.com/weapp-vite/weapp-vite/pull/647) by @sonofmagic
- 📦 **Dependencies** [`28f1d10`](https://github.com/weapp-vite/weapp-vite/commit/28f1d1008bdabd06ff545e9767759327650c26a7)
  → `wevu@6.16.33`, `@weapp-vite/ast@6.16.33`

## 6.16.32

### Patch Changes

- 🐛 **优化 wevu 编译产物的内部运行时导入，将响应式 API 与模板 helper 分流到更小的内部入口，避免从 `wevu` 导入 `ref`、`nextTick`、`normalizeClass` 等轻量能力时固定拉入完整组件运行时 vendor。同步发布 create-weapp-vite，保持脚手架模板依赖版本与本次修复一致。** [#641](https://github.com/weapp-vite/weapp-vite/pull/641) by @sonofmagic
- 📦 **Dependencies** [`41d4cc2`](https://github.com/weapp-vite/weapp-vite/commit/41d4cc2eeeb9c3f077d1584acb08c83c5a2868a9)
  → `wevu@6.16.32`, `@weapp-vite/ast@6.16.32`

## 6.16.31

### Patch Changes

- 🐛 **修复开发态新增自动导入 Vue SFC 组件时，组件入口可能已被标记为 loaded 导致模板产物没有重新生成的问题。** [#638](https://github.com/weapp-vite/weapp-vite/pull/638) by @sonofmagic
  - 修复开发态 HMR 新 bundle 复用旧 SFC asset 缓存时，slot fallback wrapper / shared template 等运行时资产可能没有重新 emit，导致微信 DevTools 偶发找不到产物文件的问题。
  - 修复 wevu 运行时 setData 调度与 diff 处理中对象判定缓存不稳定的问题，降低运行时更新开销。
  - 修复模板运行时表达式中成员链 ref 没有在使用前解引用的问题，避免 `JSON.stringify(query.data)` 这类表达式在小程序运行时误序列化 ref 对象。
  - 修复 wevu 模板运行时绑定在 setup 执行前参与原生初始 computed 预计算时提前求值的问题，并补充 vue-query IDE 运行时错误回归用例。
  - 同步发布 create-weapp-vite，保持脚手架模板依赖的 weapp-vite 版本与本次修复一致。
- 📦 **Dependencies** [`cc94a30`](https://github.com/weapp-vite/weapp-vite/commit/cc94a30437fa8d35be4ae796edde5ebf7d35f8ae)
  → `wevu@6.16.31`, `@weapp-vite/ast@6.16.31`

## 6.16.30

### Patch Changes

- 📦 **Dependencies** [`4a4c4fd`](https://github.com/weapp-vite/weapp-vite/commit/4a4c4fd57698feb0ac238259edcad9c7ab9ba46e)
  → `wevu@6.16.30`, `@weapp-vite/ast@6.16.30`

## 6.16.29

### Patch Changes

- 🐛 **优化 Vue SFC 具名插槽 fallback wrapper 的产物稳定性：微信平台内部 `virtualHost` wrapper 改为固定输出到根级内部组件路径，并优先通过 `app.json` 全局注册，减少页面和组件 JSON 的重复变更；同时允许显式配置 `slot-wrapper="block"`，默认策略仍保持更稳妥的内部 wrapper。** [#636](https://github.com/weapp-vite/weapp-vite/pull/636) by @sonofmagic
- 📦 Updated 5 dependencies [`6e5604f`](https://github.com/weapp-vite/weapp-vite/commit/6e5604fd86e11a6921b5eca4722d145dab1c8a1d)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.12`, `wevu@6.16.29`, `@weapp-vite/web@1.3.29`, `@wevu/web-apis@1.2.19`, `@weapp-vite/ast@6.16.29`

  </details>

## 6.16.28

### Patch Changes

- 🐛 **修复小程序 dev/build 的 watch 行为：dev 模式会继承 `build.watch.include` 并响应配置依赖变更，生产 build 不再因为用户配置 `build.watch` 而进入监听模式。** [#626](https://github.com/weapp-vite/weapp-vite/pull/626) by @sonofmagic

- 🐛 **微信平台普通具名插槽转发 `<slot />` 时，默认改用内部 `virtualHost` 组件作为 fallback wrapper，减少旧版 `view` wrapper 对布局的影响；同时新增 `weapp.vue.template.slotFallbackWrapperStrategy: 'view'` 作为回退选项，显式 `slotFallbackWrapper` 配置仍保持原有行为。** [#631](https://github.com/weapp-vite/weapp-vite/pull/631) by @sonofmagic

- 🐛 **修复 dev watch 中自动导入组件已存在于 `usingComponents` 时没有参与强制 emit 的问题，避免新增 Vue SFC 组件在部分平台下只更新引用配置但漏写组件产物。** [#631](https://github.com/weapp-vite/weapp-vite/pull/631) by @sonofmagic
- 📦 Updated 5 dependencies [`578fed1`](https://github.com/weapp-vite/weapp-vite/commit/578fed1b2a1f140eaf6bda433405a97cce49c20d)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.11`, `@weapp-vite/web@1.3.28`, `@wevu/web-apis@1.2.18`, `wevu@6.16.28`, `@weapp-vite/ast@6.16.28`

  </details>

## 6.16.27

### Patch Changes

- 🐛 **修复 `sitemap.json` 与 `theme.json` 这类 app 侧边 JSON 被误按 `app.json` 归一化的问题，避免输出中额外写入空的 `subPackages` 字段。** [`a8e5e7c`](https://github.com/weapp-vite/weapp-vite/commit/a8e5e7c1a5e0898427e52d2cf41a1dfe9075ef22) by @sonofmagic

- 🐛 **修复开发模式下新增自动导入 Vue SFC 组件时，页面 `usingComponents` 已更新但组件自身模板产物可能未在同轮 HMR 中输出的问题。** [`b26544e`](https://github.com/weapp-vite/weapp-vite/commit/b26544e6099dffd587a226b48ed9ae7a8d2fd1ca) by @sonofmagic

- 🐛 **修复自动路由内联执行 `app.json.ts` 时会在源目录旁生成 `.auto-routes-inline` 临时文件的问题，改为通过 `rolldown-require` 的入口源码覆盖能力执行内联内容，并保留原始文件路径的相对导入、`__filename` 和 `__dirname` 语义。** [`3a15fb1`](https://github.com/weapp-vite/weapp-vite/commit/3a15fb1fc0263577e01594f4886ca943c77428b0) by @sonofmagic

- 🐛 **修复 auto-routes 生成文件可能被 watch/HMR 误判为页面变更的问题，避免 `.auto-routes-*` 临时文件、typed-router 和持久缓存输出触发无限热更新。** [`ce1deb5`](https://github.com/weapp-vite/weapp-vite/commit/ce1deb5d7df07d6086c74a75bbc9ca221bed56ea) by @sonofmagic

- 🐛 **修复带作用域参数的 `<slot name="...">` 输出只保留泛型作用域插槽、丢失原生命名 slot 投影兜底的问题，确保微信开发者工具中没有作用域 owner 时仍能显示默认 fallback 内容。** [`ad06bcd`](https://github.com/weapp-vite/weapp-vite/commit/ad06bcd846fe3f5b38152622f73cd190409b74a3) by @sonofmagic

- 🐛 **修复 `compilerOptions.paths` 的默认解析链路：即使项目没有配置 `baseUrl`，也会按 tsconfig 所在目录解析别名。JSON `usingComponents` 不再默认继承 tsconfig paths，仍需通过 `weapp.jsonAlias.entries` 显式配置，避免 JS/TS 解析别名误影响小程序组件路径。** [`b850f18`](https://github.com/weapp-vite/weapp-vite/commit/b850f189122a087b0b98c9cd12b20d698d053249) by @sonofmagic
- 📦 Updated 4 dependencies [`3a15fb1`](https://github.com/weapp-vite/weapp-vite/commit/3a15fb1fc0263577e01594f4886ca943c77428b0)
  <details><summary>Details</summary>

  `rolldown-require@2.0.18`, `wevu@6.16.27`, `@weapp-vite/web@1.3.27`, `@weapp-vite/ast@6.16.27`

  </details>

## 6.16.26

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.16.26`, `@weapp-vite/ast@6.16.26`

## 6.16.25

### Patch Changes

- 🐛 **修复预处理样式产物在 `generateBundle` 阶段重命名时直接写入 `bundle` 导致 Rolldown 输出兼容性警告的问题，改为通过插件 `emitFile` 重新发射目标样式资产。** [#618](https://github.com/weapp-vite/weapp-vite/pull/618) by @sonofmagic

- 🐛 **修复 Vue SFC 内联事件表达式中 `<script setup>` 顶层 ref 赋值没有写回 `.value` 的问题，覆盖自增、自减、复合赋值、普通赋值、三元表达式、逗号表达式、函数参数和对象简写等 Vue 3 常见写法，避免小程序运行时点击事件无法正确更新响应式状态。** [#622](https://github.com/weapp-vite/weapp-vite/pull/622) by @sonofmagic

- 🐛 **修复 `weapp-vite-wevu-tailwindcss-tdesign-template` 首页按钮点击时使用内联表达式更新 `count` 触发的运行时报错，改为显式方法处理点击事件。** [#620](https://github.com/weapp-vite/weapp-vite/pull/620) by @sonofmagic

- 🐛 **修复小程序构建处理 `srcRoot` 外部链接 Vue 组件时可能向上误读 monorepo 根 `tsconfig.json` 的问题，默认将 Rolldown 的 `tsconfig` 收敛到当前项目目录，同时保留用户显式配置。** [#620](https://github.com/weapp-vite/weapp-vite/pull/620) by @sonofmagic

- 🐛 **开发态现在会保留并监听 `build.watch.include` 的外部路径，同时把配置文件依赖纳入重建；`srcRoot` 之外的已解析组件也会进入编译与 HMR 流程。** [#614](https://github.com/weapp-vite/weapp-vite/pull/614) by @sonofmagic

- 🐛 **修复增强作用域插槽中 `v-for` 读取父级数据时的初始化报错，避免 `__wvOwner` 尚未绑定时输出模板数据源执行失败。同时延后 `setup` 方法注入前的首次模板快照，减少 IDE 真实运行时中的模板表达式和插槽投影告警。** [#617](https://github.com/weapp-vite/weapp-vite/pull/617) by @sonofmagic

- 🐛 **修复命名插槽中透传默认 `<slot />` 时生成无效 `<slot slot="...">` 的问题，改为保留可被微信小程序识别的容器投影结构，并支持通过全局配置或组件内静态属性为不同组件、不同具名插槽自定义 fallback wrapper。全局规则里的 `component` 匹配模板标签名，`componentName` 可匹配子组件静态 `defineOptions({ name })`，单个 slot 也可以把 `slot-wrapper` 写在 `<template #xxx>` 上就近覆盖。** [#618](https://github.com/weapp-vite/weapp-vite/pull/618) by @sonofmagic
- 📦 Updated 5 dependencies [`b738d0d`](https://github.com/weapp-vite/weapp-vite/commit/b738d0d8ad2e5902f83622661a500b0c09cc2f0e)
  <details><summary>Details</summary>

  `wevu@6.16.25`, `@weapp-core/constants@0.1.10`, `@weapp-vite/web@1.3.26`, `@wevu/web-apis@1.2.17`, `@weapp-vite/ast@6.16.25`

  </details>

## 6.16.24

### Patch Changes

- 📦 **Dependencies** [`1711744`](https://github.com/weapp-vite/weapp-vite/commit/1711744db89a574aaffef010d5380169516e34c4)
  → `wevu@6.16.24`, `@weapp-vite/ast@6.16.24`

## 6.16.23

### Patch Changes

- 🐛 **修复预处理样式文件名可能泄露到小程序 dist 的问题，确保 `.scss`、`.sass`、`.less` 等源样式资产在最终输出阶段被移除或转换为当前平台样式后缀。** [`b3cfaf6`](https://github.com/weapp-vite/weapp-vite/commit/b3cfaf63de5b2ad8b5b5636f08546ddbd13d3aac) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.23`, `wevu@6.16.23`

## 6.16.22

### Patch Changes

- 🐛 **修复小程序样式产物可能泄露 `.scss`、`.sass`、`.less`、`.styl`、`.pcss` 或 `.postcss` 源后缀文件的问题。页面、组件和 HMR 样式 sidecar 现在会先经过 Vite 的 CSS/Sass/PostCSS 管线，再统一输出为目标小程序平台的样式后缀。** [`3332279`](https://github.com/weapp-vite/weapp-vite/commit/33322796c12319ed34401f630b9ffd50b83c4790) by @sonofmagic
- 📦 Updated 5 dependencies [`3eb68b6`](https://github.com/weapp-vite/weapp-vite/commit/3eb68b6e3d31ffc29c90c4c29a44ce0fc05fd1ea)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.1.3`, `wevu@6.16.22`, `weapp-ide-cli@5.3.2`, `@weapp-vite/mcp@1.3.6`, `@weapp-vite/ast@6.16.22`

  </details>

## 6.16.21

### Patch Changes

- 🐛 **增强原生小程序渐进迁移到 weapp-vite 的项目 skill，补充工具链优先接入、原生页面与 Vue SFC 共存、分波次迁移、回滚边界和验证矩阵说明，方便既有小程序在不一次性重写的前提下逐步采用现代化工程链路。** [`f3868b2`](https://github.com/weapp-vite/weapp-vite/commit/f3868b23d1483ab7d9af14f78d11ac914a368f78) by @sonofmagic
- 📦 Updated 8 dependencies [`52fc0f7`](https://github.com/weapp-vite/weapp-vite/commit/52fc0f7ea021ac89ea43e58f939d99e9683e39e3)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.9`, `wevu@6.16.21`, `@weapp-vite/miniprogram-automator@1.1.2`, `@weapp-vite/ast@6.16.21`, `@weapp-vite/web@1.3.25`, `@wevu/web-apis@1.2.16`, `weapp-ide-cli@5.3.1`, `@weapp-vite/mcp@1.3.5`

  </details>

## 6.16.20

### Patch Changes

- 📦 Updated 4 dependencies [`f41e375`](https://github.com/weapp-vite/weapp-vite/commit/f41e37591bb104b03ae9e7d60ae4499e46ce37fb)
  <details><summary>Details</summary>

  `@weapp-vite/mcp@1.3.4`, `weapp-ide-cli@5.3.0`, `wevu@6.16.20`, `@weapp-vite/ast@6.16.20`

  </details>

## 6.16.19

### Patch Changes

- 🐛 **修复页面或组件热更新时可能重复写入 `app.wxss` 的问题，避免 Vite/Tailwind 已处理的应用级样式被原始 SFC 样式覆盖，并减少无关样式产物写入。** [`10277a0`](https://github.com/weapp-vite/weapp-vite/commit/10277a050fca8547938038b8a3e97ba3697b1030) by @sonofmagic

- 🐛 **优化 Vue SFC 页面中 `definePageJson` 仅修改页面 JSON 元数据时的开发热更新路径，避免编辑器原子保存触发完整入口重建，并减少 shared chunk 相关页面的无效重发。** [`1787406`](https://github.com/weapp-vite/weapp-vite/commit/1787406482df10bad9fca668642657da80929ba7) by @sonofmagic

- 🐛 **优化 Vue SFC 页面热更新分类，页面模板和样式等不影响运行时脚本图的局部修改不再通过 shared chunk 扩散重发其它入口，提升 wevu 模板开发时的 HMR 响应速度。** [`961fb89`](https://github.com/weapp-vite/weapp-vite/commit/961fb894343e43a48f4055dc40b816bb46b03b22) by @sonofmagic

- 🐛 **修复开发热更新中稳定 vendor chunk 被单个页面增量构建覆盖后，其他页面仍引用旧导出名导致小程序 IDE 运行时报错的问题。** [`6631b25`](https://github.com/weapp-vite/weapp-vite/commit/6631b2534163d762213dce86ebfbc063fb4b9885) by @sonofmagic

- 🐛 **新增 scoped build 配置和 CLI 参数，支持通过 `weapp.buildScope` 或 `wv dev/build --scope` 只构建主包与指定分包，并同步裁剪自动路由、typed router、分包声明、preloadRule 与开发态监听范围。** [#596](https://github.com/weapp-vite/weapp-vite/pull/596) by @sonofmagic

- 🐛 **为 `weapp.wevu` 新增独立的 `minify` 与 `runtime` 开关，可按需控制 wevu 编译生成脚本是否压缩，并允许指定 wevu 运行时入口版本。`runtime` 默认使用 `auto`，开发模式走 `wevu/dist/dev` 可读入口，构建模式走默认压缩入口；显式配置为 `dev` 或 `build` 时会覆盖该自动选择。** [#594](https://github.com/weapp-vite/weapp-vite/pull/594) by @sonofmagic

- 🐛 **依赖更新** [`7ad96ca`](https://github.com/weapp-vite/weapp-vite/commit/7ad96ca963731768a386571865053649c67faf69) by @sonofmagic
- 📦 Updated 4 dependencies [`7ad96ca`](https://github.com/weapp-vite/weapp-vite/commit/7ad96ca963731768a386571865053649c67faf69)
  <details><summary>Details</summary>

  `rolldown-require@2.0.17`, `@weapp-vite/web@1.3.24`, `wevu@6.16.19`, `@weapp-vite/ast@6.16.19`

  </details>

## 6.16.18

### Patch Changes

- 🐛 **移除组件函数 prop 的名称猜测规则，普通成员绑定如 `:selected="data.userId"` 会继续直接输出为 `selected="{{data.userId}}"`。需要透传动态函数 prop 时，可通过 `vue.template.functionPropNames` 显式声明字符串或正则形式的 prop 名称。** [`bb03dc6`](https://github.com/weapp-vite/weapp-vite/commit/bb03dc60c8afbca14dde7586b369108f84aa51b2) by @sonofmagic

- 🐛 **统一公开包的 workspace 内部依赖发布策略，改为发布时写入精确版本，并补充仓库守卫防止内部依赖再次回退到宽松 range。** [`56da329`](https://github.com/weapp-vite/weapp-vite/commit/56da329a2d6eb582323b7146b480f153f2183d2e) by @sonofmagic
- 📦 Updated 6 dependencies [`6842768`](https://github.com/weapp-vite/weapp-vite/commit/6842768923748560522f01bcb87bf634511aadc9)
  <details><summary>Details</summary>

  `wevu@6.16.18`, `@weapp-core/init@6.0.9`, `@wevu/web-apis@1.2.15`, `@weapp-vite/web@1.3.23`, `weapp-ide-cli@5.2.11`, `@weapp-vite/ast@6.16.18`

  </details>

## 6.16.17

### Patch Changes

- 🐛 **补发共享常量包，并同步提升所有公开依赖包版本，确保新增的 wevu 函数 props 运行时常量会随用户更新一起解析到 npm 最新产物。** [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2) by @sonofmagic
- 📦 Updated 5 dependencies [`362bbd3`](https://github.com/weapp-vite/weapp-vite/commit/362bbd3e3bbed438746fe4db00602204da8c7ec2)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.8`, `@wevu/web-apis@1.2.14`, `@weapp-vite/ast@6.16.17`, `@weapp-vite/web@1.3.22`, `wevu@6.16.17`

  </details>

## 6.16.16

### Patch Changes

- 🐛 **修复同一轮更新中 setup 返回对象内的 loading ref 先触发刷新时，后续 reactive 数组 push 可能被调度去重吞掉，导致列表首屏未渲染新增项的问题。** [#582](https://github.com/weapp-vite/weapp-vite/pull/582) by @sonofmagic
  - 同时修复 `wevu` 产物 hash 中包含短横线时，`weapp-vite` 未能继续把运行时 shared chunk 稳定重命名到 `weapp-vendors/wevu-src.js` 的问题，避免开发者工具热重载时旧模块引用悬空。

- 🐛 **新增 `weapp.vue.template.formatWxml` 配置项，支持在开发态默认格式化 Vue SFC / JSX 生成的 WXML，并在生产构建默认保持紧凑输出。该能力只做标签层级缩进，不重排文本内容，便于开发者在开发者工具中阅读和调试产物。** [`614b1f2`](https://github.com/weapp-vite/weapp-vite/commit/614b1f270d14d614afb19dccd818c84d078a217a) by @sonofmagic
- 📦 **Dependencies** [`590ef4d`](https://github.com/weapp-vite/weapp-vite/commit/590ef4df528eff51726b0ad9292d5de6a7498d59)
  → `wevu@6.16.16`, `@weapp-vite/ast@6.16.16`

## 6.16.15

### Patch Changes

- 🐛 **基于 pnpm-workspace.yaml 中 catalog 版本变更，自动补充发布记录。** [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f) by @sonofmagic
  - 默认 catalog 变更键：@icebreakers/eslint-config, @icebreakers/stylelint-config, @types/node, @vitejs/plugin-vue, @vue/language-core, miniprogram-api-typings, rolldown, stylelint, vite, vue-tsc。命名 catalog 变更键：latest(miniprogram-api-typings)。

- 🐛 **修复 dev 模式下直接编辑页面模板或 `definePageJson` / `<json>` 等页面元数据时，增量构建可能用局部入口图重写 wevu vendor shared chunk，导致业务 chunk 继续访问 `computed` 等运行时短导出时出现缺失的问题。** [`e8d324e`](https://github.com/weapp-vite/weapp-vite/commit/e8d324e3f36232192d11df9d03afca728a1f6735) by @sonofmagic

- 🐛 **修复 dev watch 下 `app.vue` app shell 更新时局部产物过滤导致 `__weapp_vite_app_shell` 资产未重新写入的问题，并让新增自动导入组件在 Vite `watchChange` 路径注册后同步刷新引用方，避免页面已注册组件但组件产物缺失。** [`a02091c`](https://github.com/weapp-vite/weapp-vite/commit/a02091c4db8a366c5c72ebdc9ee7cee0f06bd072) by @sonofmagic

- 🐛 **修复 Vue SFC 样式依赖同步在缺少 CSS 运行时图时的崩溃，并改用稳定的路径工具直引，避免 CI 和单测环境中的导出链差异导致构建失败。** [`897031b`](https://github.com/weapp-vite/weapp-vite/commit/897031bec1ab1923e675efdf9b82315f5f56a267) by @sonofmagic

- 🐛 **修复 Vue SFC 中 `<style>` 通过 `@import` 引入的样式依赖在 dev watch 下偶发不触发页面样式产物更新的问题，并让小程序 dev watch 在快速原子保存时先收敛文件事件再重建，避免 macOS 上连续写入偶发读到中间态。** [`a166459`](https://github.com/weapp-vite/weapp-vite/commit/a166459a97c2811f54dc92974f4c351c3e03a049) by @sonofmagic

- 🐛 **修复 weapp 项目中 Vue SFC 内联样式依赖变更后未及时触发 HMR 刷新的问题，确保 `@import` 和 `src` 引入的样式修改能够正确更新对应页面产物。** [`97934f7`](https://github.com/weapp-vite/weapp-vite/commit/97934f7c9dcc6c7e3bffc0ecf4cb64dd325b0051) by @sonofmagic

- 🐛 **修复 workspace HMR 审计以仓库根目录启动项目导致监听和构建上下文过大的问题，并收窄独立分包 watcher 对主包页面更新的误处理，降低开发态 HMR 报告中的误触发和异常耗时。** [`26590c1`](https://github.com/weapp-vite/weapp-vite/commit/26590c1af06064a1364255d535419d9aeb0ac2d9) by @sonofmagic

- 🐛 **修复 Vue SFC 开发态局部 HMR 在原子保存或 create 事件下补发全量 fallback 页面资产的问题，并让 workspace HMR 审计在启动产物稳定后再进入正式测量，减少首次构建产物补齐对影响面报告的干扰。** [`3bf16c5`](https://github.com/weapp-vite/weapp-vite/commit/3bf16c52b2cbad57bf0bfd9ba020eb9e5f25b959) by @sonofmagic
- 📦 Updated 6 dependencies [`74978d8`](https://github.com/weapp-vite/weapp-vite/commit/74978d89dfc25439803b7003119ee57b8fadc27f)
  <details><summary>Details</summary>

  `@wevu/api@0.2.9`, `rolldown-require@2.0.16`, `@wevu/web-apis@1.2.13`, `wevu@6.16.15`, `@weapp-vite/web@1.3.21`, `@weapp-vite/ast@6.16.15`

  </details>

## 6.16.14

### Patch Changes

- 🐛 **修复 VS Code 编辑模板项目时 TypeScript 项目图反复重载的问题。模板工作区现在默认排除依赖、构建产物和 `.weapp-vite` 生成目录，根 TypeScript solution 不再主动挂载全部模板项目，同时 `weapp-vite` 在托管 tsconfig 内容未变化时不再重复写盘，减少 TS Server 和 Vue 服务的无效重建。** [`9054e81`](https://github.com/weapp-vite/weapp-vite/commit/9054e81b14d90acbd60b62dbc4a3e465cec5d3b6) by @sonofmagic

- 🐛 **修复 wevu 运行时 shared chunk 在开发增量构建中可能从 `wevu-src.js` 漂移到 `wevu-store-C.js`，导致微信开发者工具仍执行旧页面模块时找不到 `weapp-vendors/wevu-src.js` 的问题。现在包含 wevu 核心运行时的合并 chunk 会优先保持 `wevu-src.js` 稳定命名，降低热更新后旧模块引用悬空的风险。** [`ed89c87`](https://github.com/weapp-vite/weapp-vite/commit/ed89c87f391f3b153e798f1086a11ee848e83360) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.16.14`, `wevu@6.16.14`

## 6.16.13

### Patch Changes

- 🐛 **修复 `@weapp-vite/ast` 的 Babel `generate` 包装函数类型边界，避免消费方在依赖树中同时存在 Babel 7 与 Babel 8 RC 类型时出现 AST 节点类型不兼容，恢复 `weapp-vite` 包级 typecheck。** [`36e8f68`](https://github.com/weapp-vite/weapp-vite/commit/36e8f687807f04e5a0fb64650477f1b5c72c6db2) by @sonofmagic

- 🐛 **将内部调试日志依赖从 `debug` 替换为更轻量的 `obug`，同步脚手架依赖 catalog，并升级 dashboard 路由相关依赖类型以保持当前依赖版本兼容。** [`4276782`](https://github.com/weapp-vite/weapp-vite/commit/4276782841181ef7b540be4eb5e722e979f4363f) by @sonofmagic

- 🐛 **修复开发模式下 Vue SFC 页面模板改动会沿共享 chunk 扩散到大量入口重新 emit 的问题。现在普通页面文本或作用域插槽内容更新会保持单入口增量重建，同时刷新带有模块元数据的共享 chunk 索引，避免后续 HMR 继续引用过期的共享模块归属。** [`9caf114`](https://github.com/weapp-vite/weapp-vite/commit/9caf1140b8fc946f4554d22bfa29c5d535be0e2c) by @sonofmagic

- 🐛 **修复页面级 Vue SFC 作用域插槽渲染时的内部 owner 标记注入边界，避免页面被错误当作组件宿主注入内部 props，并让作用域插槽 owner 快照同步保持在运行时数据快照内。** [#573](https://github.com/weapp-vite/weapp-vite/pull/573) by @sonofmagic

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 下默认插槽中的运行时绑定表达式无法调用宿主 `setup` 方法的问题。增强 scoped slot 生成的 `__wv_bind_*` 现在会从宿主 proxy 读取函数和值，WXML 仍保留序列化快照用于模板渲染。** [#573](https://github.com/weapp-vite/weapp-vite/pull/573) by @sonofmagic
  - 同时修复带有 scoped slot 内部 `properties` 的 Vue 组件会丢失业务 `props` 的问题，避免 `KpiBoard` 这类组件在微信开发者工具中拿不到 `items` 后渲染为空。

- 🐛 **修复组件同时包含隐式默认子节点和 `<template #name>` 具名插槽时，生成的小程序模板会把默认子节点移动到具名插槽之后的问题。现在 plain template slot 会按源码中的子节点顺序输出，同时保留原有的 `vue-slots` 元数据和作用域插槽生成逻辑。** [#576](https://github.com/weapp-vite/weapp-vite/pull/576) by @sonofmagic

- 🐛 **修复小程序 dev/HMR 场景下 runtime vendor chunk 在全量构建和增量构建之间拓扑漂移的问题，避免页面入口引用到缺少导出的旧 shared chunk。** [`068a860`](https://github.com/weapp-vite/weapp-vite/commit/068a860e63821f18dff4952586c48a6d5ccf766e) by @sonofmagic

- 🐛 **修复小程序 dev/HMR 增量构建中共享 chunk 命名缓存被重置导致页面入口引用旧 runtime helper 的问题，避免热更新后出现压缩 helper 名漂移引发的运行时报错。** [`8fc1220`](https://github.com/weapp-vite/weapp-vite/commit/8fc1220177ef165e1cdc7fdc8fe84647312e0803) by @sonofmagic
- 📦 Updated 6 dependencies [`36e8f68`](https://github.com/weapp-vite/weapp-vite/commit/36e8f687807f04e5a0fb64650477f1b5c72c6db2)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.16.13`, `@weapp-vite/miniprogram-automator@1.1.1`, `wevu@6.16.13`, `@weapp-core/constants@0.1.7`, `weapp-ide-cli@5.2.10`, `@weapp-vite/mcp@1.3.3`

  </details>

## 6.16.12

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.16.12`, `@weapp-vite/ast@6.16.12`

## 6.16.11

### Patch Changes

- 🐛 **修复原生小程序组件作用域插槽产物、GitHub issue 运行时用例启动恢复、以及 IDE HMR 场景中的 DevTools 缓存恢复稳定性，确保 `pnpm e2e:ide:full` 全量验证可以稳定通过。** [`388359e`](https://github.com/weapp-vite/weapp-vite/commit/388359e1a21ae24dc1da2331750d8e49a0b571bb) by @sonofmagic
- 📦 **Dependencies** [`f6ad6c4`](https://github.com/weapp-vite/weapp-vite/commit/f6ad6c468298c4531c7b30c4eaf6b2225753978e)
  → `wevu@6.16.11`, `@weapp-vite/ast@6.16.11`

## 6.16.10

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.16.10`, `@weapp-vite/ast@6.16.10`

## 6.16.9

### Patch Changes

- 🐛 **支持在 `src/app.vue` 中编写应用级 `<template>`，并在微信小程序下将其作为内部 app shell 组件包裹页面输出，避免生成无效的 `app.wxml`。同时在 app shell 或页面 layout 缺少默认 `<slot />` 时抛出明确错误，避免页面内容被静默丢弃。** [#564](https://github.com/weapp-vite/weapp-vite/pull/564) by @sonofmagic

- 🐛 **修复 `app.vue` 应用外壳模板作为内部组件输出时无法继承 `app.wxss` 全局样式的问题，并补齐模板项目在新增应用外壳模板后的构建与热更新覆盖。** [#566](https://github.com/weapp-vite/weapp-vite/pull/566) by @sonofmagic

- 🐛 **修复组件模板中 `v-model:xxx` 会被错误转换为默认 `modelValue` 绑定的问题，现在会按 Vue 语义生成对应的 prop 与 `update:xxx` 事件绑定。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

- 🐛 **修复 `slotSingleRootNoWrapper` 遇到带 `v-if` 的单根具名插槽内容时，会把 `slot` 属性错误下推到生成的 `<block>` 上的问题。现在结构指令保留在外层 `<block>`，具名 `slot` 会继续下推到实际的单根元素，避免小程序运行时丢失投影内容。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic

- 🐛 **将当前发布分支的运行时代码回滚到 6.16.7 稳定基线，仅保留 issue #553、#554、#555 与 #563 的修复，避免 6.16.8 中 scoped slot 运行时同步改动继续影响页面运行。** [#568](https://github.com/weapp-vite/weapp-vite/pull/568) by @sonofmagic
- 📦 **Dependencies** [`9819abe`](https://github.com/weapp-vite/weapp-vite/commit/9819abe0df6e7871f868345192e76b770c0dd394)
  → `@weapp-core/constants@0.1.6`, `wevu@6.16.9`, `@weapp-vite/ast@6.16.9`

## 6.16.8

### Patch Changes

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 下插槽内容中的 `__wv_bind_*` 计算属性无法调用宿主 `setup` 方法的问题。增强 scoped slot 运行时现在会保留宿主 proxy 引用，编译出的 JS 计算表达式优先读取该 proxy，从而让 `func(text)` 这类插槽表达式可以正常得到 `987654321`，同时仍保留序列化快照用于 WXML 数据渲染。** [#560](https://github.com/weapp-vite/weapp-vite/pull/560) by @sonofmagic

- 🐛 **修复增强 scoped slot 在微信开发者工具真实运行时下的属性同步问题，避免生成非法 WXML 表达式、非法 data path descriptor、属性覆盖以及向顶层 data 写入 undefined 的 warning。scoped slot 运行时现在会从宿主组件同步安全的小写 slot owner / props 数据，并保留 IDE e2e 覆盖。** [#562](https://github.com/weapp-vite/weapp-vite/pull/562) by @sonofmagic

- 🐛 **修复普通具名插槽在增强 scoped slot 父级传入时，宿主组件未声明对应 generic 导致微信开发者工具提示 `generic "wx-scoped-slots-*" is not defined` 的问题。编译器现在会为可增强的具名 slot outlet 同步声明受 owner id 保护的 generic fallback，同时保留原生 slot 投影兼容性。** [#562](https://github.com/weapp-vite/weapp-vite/pull/562) by @sonofmagic

- 🐛 **修复组件模板中 `v-model:xxx` 会被错误转换为默认 `modelValue` 绑定的问题，现在会按 Vue 语义生成对应的 prop 与 `update:xxx` 事件绑定。** [#557](https://github.com/weapp-vite/weapp-vite/pull/557) by @sonofmagic

- 🐛 **修复 `slotSingleRootNoWrapper` 遇到带 `v-if` 的单根具名插槽内容时，会把 `slot` 属性错误下推到生成的 `<block>` 上的问题。现在结构指令保留在外层 `<block>`，具名 `slot` 会继续下推到实际的单根元素，避免小程序运行时丢失投影内容。** [#559](https://github.com/weapp-vite/weapp-vite/pull/559) by @sonofmagic
- 📦 **Dependencies** [`a24f77a`](https://github.com/weapp-vite/weapp-vite/commit/a24f77a442675d757358443eeadb1af7e06a810d)
  → `@weapp-core/constants@0.1.5`, `wevu@6.16.8`, `@weapp-vite/ast@6.16.8`

## 6.16.7

### Patch Changes

- 📦 **Dependencies** [`680d7ba`](https://github.com/weapp-vite/weapp-vite/commit/680d7babdbb7b14331757db0681f8814ca93e9ec)
  → `wevu@6.16.7`, `@weapp-vite/ast@6.16.7`

## 6.16.6

### Patch Changes

- 🐛 **移除会进入小程序运行时、编译输出和模板示例链路的 `Array.prototype.at()` 依赖，改用更基础的索引访问方式，避免低版本或受限小程序宿主缺少 `.at()` 时出现兼容性问题。** [`6703f0b`](https://github.com/weapp-vite/weapp-vite/commit/6703f0b283cf956b6f61d6eed8e3530f5c5de5eb) by @sonofmagic

- 🐛 **修复 augmented 作用域插槽在多层默认插槽组件嵌套时只生成第一层 scoped slot 资源的问题，并补齐嵌套 scoped slot 组件 JSON 的泛型与依赖声明，避免内层插槽内容在小程序运行时丢失。** [#549](https://github.com/weapp-vite/weapp-vite/pull/549) by @sonofmagic

- 🐛 **将会进入小程序运行时、编译链路和回归示例的 `Object.hasOwn()` 调用改为兼容的 `Object.prototype.hasOwnProperty.call(...)` 封装，并补充 ESLint 限制，避免 Rolldown 无法降级的运行时内建 API 进入小程序产物。** [`43bcefc`](https://github.com/weapp-vite/weapp-vite/commit/43bcefc22656df15897ff5cb960cdbe3f106d04b) by @sonofmagic
- 📦 Updated 8 dependencies [`6703f0b`](https://github.com/weapp-vite/weapp-vite/commit/6703f0b283cf956b6f61d6eed8e3530f5c5de5eb)
  <details><summary>Details</summary>

  `wevu@6.16.6`, `@wevu/api@0.2.8`, `@wevu/web-apis@1.2.12`, `@weapp-vite/web@1.3.20`, `@weapp-vite/ast@6.16.6`, `@weapp-vite/miniprogram-automator@1.1.0`, `weapp-ide-cli@5.2.9`, `@weapp-vite/mcp@1.3.2`

  </details>

## 6.16.5

### Patch Changes

- 🐛 **新增 `wv alipay` 命令命名空间，支持通过本机 `minidev` 执行支付宝小程序 IDE 启动、登录、预览和上传自动化，并自动解析支付宝项目目录。** [`42aaaf8`](https://github.com/weapp-vite/weapp-vite/commit/42aaaf83b280a1b8eba4ee9eaa39b89343602d11) by @sonofmagic

- 🐛 **修复支付宝小程序 worker 环境中 `window`、`self`、`global` 同时存在但缺少 `globalThis` 时，weapi 网络策略和 wpi 注入读取宿主配置或平台 API 可能命中错误全局根对象的问题。** [`1d4d1c0`](https://github.com/weapp-vite/weapp-vite/commit/1d4d1c01a4f3848e3087864613a6bf42d68f7803) by @sonofmagic
- 📦 Updated 4 dependencies [`1d4d1c0`](https://github.com/weapp-vite/weapp-vite/commit/1d4d1c01a4f3848e3087864613a6bf42d68f7803)
  <details><summary>Details</summary>

  `@wevu/api@0.2.7`, `@wevu/web-apis@1.2.11`, `wevu@6.16.5`, `@weapp-vite/ast@6.16.5`

  </details>

## 6.16.4

### Patch Changes

- 🐛 **修复 `scopedSlotsCompiler: 'augmented'` 对普通默认插槽包裹内容不生效的问题。显式 augmented 模式现在会把普通默认插槽内容恢复为增强 scoped slot 输出，使插槽投影中的深层组件可以挂到 slot 宿主父链下并读取 `provide()` 上下文；默认 auto 模式仍保留较保守的隐式直连组件增强策略。** [#542](https://github.com/weapp-vite/weapp-vite/pull/542) by @sonofmagic

- 🐛 **在 `dev --ui` 的 dashboard 活动流中展示小程序 HMR 重建 profile，包含总耗时、阶段耗时、入口计数和脏标记原因，便于在开发态直接定位慢重建来源。** [`a9e21dc`](https://github.com/weapp-vite/weapp-vite/commit/a9e21dccc8938f2c3e0b0331423403ab9e4146c5) by @sonofmagic

- 🐛 **修复布局入口共享 WXML/WXS 侧车文件在 HMR 更新时没有完整标记依赖页面与共享 chunk importer 的问题，避免局部重编后页面引用到未重新导出的共享模块。** [`6fff99e`](https://github.com/weapp-vite/weapp-vite/commit/6fff99eb5f83ff74243fb3afa23d1c3774a4e702) by @sonofmagic

- 🐛 **新增统一的 weapp-vite 运行目标解析能力，集中识别小程序平台、`web` 与 `all` / `both` 目标，并让插件宿主元信息携带当前单次构建的平台。`h5` 仍作为兼容别名解析为 `web`，但命令输出、示例与文档统一推荐使用 `web`。** [`dcb8c94`](https://github.com/weapp-vite/weapp-vite/commit/dcb8c94736bd53a2247da583a49684809104482e) by @sonofmagic

- 🐛 **修复作用域插槽出口带默认兜底内容时会被编译器忽略的问题；现在 `<slot :foo="bar">fallback</slot>` 会根据父级插槽存在元数据正确切换作用域插槽投影与 fallback 渲染。** [#541](https://github.com/weapp-vite/weapp-vite/pull/541) by @sonofmagic
- 📦 **Dependencies** [`f498fdb`](https://github.com/weapp-vite/weapp-vite/commit/f498fdb8717361d44577267969f4742235b5c2b2)
  → `wevu@6.16.4`, `@weapp-vite/ast@6.16.4`

## 6.16.3

### Patch Changes

- 🐛 **为 streamable-http MCP 服务新增 DevTools runtime REST 接口，支持通过 HTTP 连续连接、跳转、截图、读取页面信息和日志，并让 `weapp-vite` 的 MCP 配置与 CLI 支持 `restEndpoint` 开关。** [`bc7e9e3`](https://github.com/weapp-vite/weapp-vite/commit/bc7e9e351d55811781a8aad71815f100cd71a59b) by @sonofmagic

- 🐛 **修复托管 TypeScript 与 Volar 配置：`.weapp-vite/tsconfig.shared.json` 现在固定作为只引用空占位声明的空 project 输出，避免被根 solution references 单独加载时隐式包含全仓库声明文件；模板 VS Code 设置同步启用 Vue Official hybrid mode，提升 `.vue` 文件的 project 归属和跳转稳定性。** [`2559227`](https://github.com/weapp-vite/weapp-vite/commit/2559227f502d4dec14c3857090f9ff5919b10682) by @sonofmagic

- 🐛 **为 `wevu` 增加通用的 `useAsyncPullDownRefresh()` 与 `useChangeModel()`，将模板和示例中重复的下拉刷新停止逻辑、TDesign `change` 表单绑定垫片收敛到运行时核心能力，减少业务模板需要维护的宿主胶水代码。同时为 `weapp-vite prepare` 增加平台参数，让多平台项目可以生成带平台上下文的 `.weapp-vite` 类型支持文件。** [`9337b2d`](https://github.com/weapp-vite/weapp-vite/commit/9337b2d99d815ac4f0190e7980520f73351343aa) by @sonofmagic
- 📦 Updated 5 dependencies [`6e78d57`](https://github.com/weapp-vite/weapp-vite/commit/6e78d570d4dbf459397410e0c17f8ca2ebafe873)
  <details><summary>Details</summary>

  `@weapp-vite/miniprogram-automator@1.0.5`, `@weapp-vite/mcp@1.3.1`, `weapp-ide-cli@5.2.8`, `wevu@6.16.3`, `@weapp-vite/ast@6.16.3`

  </details>

## 6.16.2

### Patch Changes

- 🐛 **增强 analyze 与 dashboard 能力：`wv analyze` 新增组件依赖洞察、包体预算门禁、PR/Markdown 报告、历史快照、真实 gzip/brotli 体积、历史对比、预算告警、重复模块建议、来源细分数据，以及受限源码和产物内容读取能力，方便上层 UI 定位源码到产物的体积差异。** [`a934ef3`](https://github.com/weapp-vite/weapp-vite/commit/a934ef32641a63273fe67453e4177acda2607550) by @sonofmagic
  - 系统增强 Analyze Dashboard：重构分析视图信息架构，新增左侧分析分组导航、可拖拽并本地记忆的视图布局、全局搜索命令面板、导出中心、当前视图链接复制、视图重置、发布门禁、PR 风险清单、处理清单、预算沙盘、包体健康分、历史趋势、源码对比、运行事件摘要和工作台 readiness 摘要，并将 dashboard 本地开发与预览服务默认端口调整为 6188，端口冲突时自动递增。
  - 优化模板、运行时与编辑器体验：模板项目默认安装 `@weapp-vite/dashboard`，补充 `dev:ui` 与 `dev:open:ui` 脚本，并在 VS Code 推荐扩展中加入 weapp-vite 扩展；压缩 wevu 默认发布构建产物，同时提供未压缩开发产物，支持通过 development 条件导出和 `wevu/dev` 子路径切换到可读源码；优化 VS Code 中 WXML 与 Vue template 的 class、`wx:for` 隐式成员表达式和 kebab 名称跳转体验。
  - 稳定微信开发者工具启动链路：应用配置产物现在会始终输出规范的 `subPackages: []`，并在 IDE e2e 启动前校验 `app.json` 的 pages 与分包字段形态，避免开发者工具在模拟器启动阶段读到不完整配置后抛出 `subPackages` 相关错误。

- 🐛 **修复 request globals 安装器内联到 app 注册模块后，ESM 页面入口和 app.prelude 仍可能引用已删除 runtime chunk 的问题，并收窄 app.json 归一化范围，避免 sitemap 等旁路 JSON 被误当作 app 配置处理。** [`0dc6256`](https://github.com/weapp-vite/weapp-vite/commit/0dc6256122eba1767085cfeeaec65e96a64a06cf) by @sonofmagic
  - 修复 HMR 局部重建共享 chunk 时只重写当前脏入口，导致已发出的旧入口仍引用共享 chunk 旧导出契约的问题；现在会按共享 chunk 的稳定 importer 关系扩展直接脏入口，并保持共享 chunk 导出名语义稳定，避免依赖 `Ma`/`na` 这类压缩后的临时导出名。
- 📦 **Dependencies** [`a934ef3`](https://github.com/weapp-vite/weapp-vite/commit/a934ef32641a63273fe67453e4177acda2607550)
  → `wevu@6.16.2`, `@weapp-vite/ast@6.16.2`

## 6.16.1

### Patch Changes

- 🐛 **修复 Vue SFC 组件 `<slot>` 兜底内容生成过长 `vueSlots` 数组扫描表达式的问题。编译器现在会将插槽元信息转换为对象绑定，并用 `vueSlots.<name>` 生成短条件分支，避免默认内容降级产物异常。** [#531](https://github.com/weapp-vite/weapp-vite/pull/531) by @sonofmagic
- 📦 **Dependencies**
  → `wevu@6.16.1`, `@weapp-vite/ast@6.16.1`

## 6.16.0

### Minor Changes

- ✨ **为 MCP 服务新增微信开发者工具 runtime 工具集，并抽出共享 DevTools runtime 会话包，支持连接复用、页面跳转、截图、日志读取、页面数据、元素查询和组件交互等自动化能力。** [#527](https://github.com/weapp-vite/weapp-vite/pull/527) by @sonofmagic

### Patch Changes

- 🐛 **修复自动导入组件扫描对 `*.json.ts` 配置文件的候选去重逻辑，避免同一组件在初始扫描中被重复注册并输出误导性的组件重名告警。** [`baf7d0e`](https://github.com/weapp-vite/weapp-vite/commit/baf7d0e361897f805b36bcafc70fb81f01705cf8) by @sonofmagic

- 🐛 **修复开发态 HMR 在直接修改单个入口时误沿 source shared chunk importers 扩散的问题。直接入口更新现在默认只刷新自身，真实共享源码、layout 或 auto-routes 变更仍会通过 dependency dirty 路径扩散到相关入口，从而降低大型示例和模板的热更新 pending/emitted fanout。** [#524](https://github.com/weapp-vite/weapp-vite/pull/524) by @sonofmagic

- 🐛 **收窄 direct HMR 对 source shared chunk 的大 fanout 扩散，并让 workspace HMR 审计优先使用 profile 延迟统计，降低 P90/P95 和最慢场景尾延迟。** [#525](https://github.com/weapp-vite/weapp-vite/pull/525) by @sonofmagic

- 🐛 **修复 `autoImportComponents.resolvers` 命中 wevu/Vue SFC 组件时插槽元信息识别不完整的问题，确保通过 resolver 自动导入的组件在传入子组件插槽时也会生成 `vue-slots` 属性。** [#523](https://github.com/weapp-vite/weapp-vite/pull/523) by @sonofmagic

- 🐛 **修复 Vue SFC 组件 `<slot>` 兜底内容在小程序端无法按父组件是否传入插槽正确显示的问题。编译器现在会基于合法的 `vue-slots` 数组元信息生成显式条件分支，避免宿主 `<slot>` 原生 fallback 行为不一致。** [#529](https://github.com/weapp-vite/weapp-vite/pull/529) by @sonofmagic

- 🐛 **增强开发态 HMR profile 的场景关联能力，支持通过环境变量强制输出 JSONL，并在样本中记录事件 id 与相对源码路径，方便 workspace/template 审计稳定匹配每次热更新。同时修复侧车文件监听在启动初期遇到已知文件原子保存时可能漏掉恢复事件的问题，避免 package script dev 入口下的 HMR 更新偶发丢失。** [#519](https://github.com/weapp-vite/weapp-vite/pull/519) by @sonofmagic
- 📦 Updated 4 dependencies [`a3451df`](https://github.com/weapp-vite/weapp-vite/commit/a3451df4f907a58d7ba1c7ebaa78bd215c017da4)
  <details><summary>Details</summary>

  `@weapp-vite/mcp@1.3.0`, `weapp-ide-cli@5.2.7`, `wevu@6.16.0`, `@weapp-vite/ast@6.16.0`

  </details>

## 6.15.18

### Patch Changes

- 🐛 **修复静态资源复制扫描在使用 `fdir` 全路径遍历时无法匹配相对 glob 的问题，确保默认资源扩展名以及 `weapp.copy.include` / `weapp.copy.exclude` 配置继续生效。** [#513](https://github.com/weapp-vite/weapp-vite/pull/513) by @sonofmagic

- 🐛 **修复 HMR sharedChunks=auto 下入口直接更新的源码 shared chunk 扩散判断，避免项目源码 shared chunk 在单入口重建后被内联或导致其他 importer 未同步，同时保留 vendor/runtime shared chunk 的窄范围热更新。** [`8b04a8f`](https://github.com/weapp-vite/weapp-vite/commit/8b04a8fa62572e13e9b0c21e980dc777d368abc5) by @sonofmagic

- 🐛 **优化开发态 HMR 的 shared chunk 扩散策略：入口文件自身更新时不再因为历史共享运行时或 vendor chunk 反向重发所有入口，依赖变更驱动的共享模块更新仍会扩散到相关 importers，从而降低模板页面热更新耗时。** [`6edef9f`](https://github.com/weapp-vite/weapp-vite/commit/6edef9fdf2be6ae1dfca1c0db722866f8f01bdcd) by @sonofmagic

- 🐛 **修复共享源码模块热更新时影响范围可能无法从 shared chunk 反查到入口的问题，确保共享 TS 依赖变更能稳定触发相关入口刷新并写出更新后的共享 chunk。** [`7a45865`](https://github.com/weapp-vite/weapp-vite/commit/7a458650cb2fde5a0af8fb5c46ed4d40cda95b09) by @sonofmagic

- 🐛 **修复开发态 HMR 的 shared chunk 局部更新策略：入口文件直接变更时仅对包含项目源码的 shared chunk 扩散相关 importers，避免源码 shared chunk 被单入口构建内联，同时保留纯运行时或 vendor shared chunk 的快速单入口更新路径。** [`7e8c2fa`](https://github.com/weapp-vite/weapp-vite/commit/7e8c2fa3032e7713f2a9fcc430b8456c884f1b5e) by @sonofmagic

- 🐛 **优化 Vue SFC 开发态 HMR 的 bundle 产物生成：局部入口更新时只重新发射本轮实际 emit 的 Vue 页面/组件资产，避免历史编译缓存中的其它页面在 `generateBundle` 阶段被重复处理，从而降低 Vue 模板热更新时间。** [`624703f`](https://github.com/weapp-vite/weapp-vite/commit/624703f64b3492ca0da0c4aa4287126470862580) by @sonofmagic

- 🐛 **优化 Vue SFC JSON 宏开发态热更新：当 `definePageJson` / `<json>` 仅修改页面配置时，按 metadata 更新处理并跳过 shared chunk 入口扇出，避免标题等配置变更触发多页面重构建。** [`5ee57c2`](https://github.com/weapp-vite/weapp-vite/commit/5ee57c22211ed78aa5455862100cf749389903d5) by @sonofmagic

- 🐛 **优化 HMR 在 source shared chunk 场景下的影响范围计算，避免普通 entry 直接改动被误扩散到同一 shared chunk 的全部入口，同时保留 partial refresh 中 shared chunk 源模块索引，确保共享源码变更仍能稳定命中相关入口。** [`4e74e4d`](https://github.com/weapp-vite/weapp-vite/commit/4e74e4d59bb3254ba7f7b0e8e66789ac8e948e92) by @sonofmagic

- 🐛 **补充 `useSlots()` 的小程序端最小可用语义：编译器会基于组件来源为 wevu/Vue SFC 组件调用注入内部 `vue-slots` 元数据，支持 `<my-card>` 这类 kebab-case 写法，运行时据此恢复可枚举的 slots 对象，让 `Object.keys(useSlots())`、`useSlots().header` 与模板中的 `$slots.header` 可以判断普通插槽是否存在。没有编译期 slot 元数据时仍返回冻结的空 slots 对象；`<template #slot v-if="expr">` 会同步把条件映射到 slot 元数据和原生 fallback 内容上；TDesign 等原生小程序组件仍避免注入该内部属性。** [`1b4b28c`](https://github.com/weapp-vite/weapp-vite/commit/1b4b28c38de0f118f6f2423fdffa77cce053f981) by @sonofmagic

- 🐛 **修复隐式默认插槽直接投影 Vue 组件时的 `provide()` / `inject()` 作用域兼容问题。该场景会生成增强 scoped slot 组件，让 slot 内容实例挂载到 slot 宿主组件的运行时父链下；具名插槽、显式默认插槽、原生元素包裹的默认内容，以及 TDesign 这类 kebab-case 小程序组件的默认插槽仍保持原生 slot 输出。微信产物会为内部 scoped slot generic 补默认空组件，避免真实 IDE 报出 `wx-scoped-slots-*` 未实例化 warning。** [#513](https://github.com/weapp-vite/weapp-vite/pull/513) by @sonofmagic
- 📦 **Dependencies** [`1b4b28c`](https://github.com/weapp-vite/weapp-vite/commit/1b4b28c38de0f118f6f2423fdffa77cce053f981)
  → `@weapp-core/constants@0.1.4`, `wevu@6.15.18`, `@weapp-vite/ast@6.15.18`

## 6.15.17

### Patch Changes

- 📦 **Dependencies** [`4884ea5`](https://github.com/weapp-vite/weapp-vite/commit/4884ea5c2cb13e267ed245f8b42ed74b8ea09fa4)
  → `wevu@6.15.17`, `@weapp-core/constants@0.1.3`, `@weapp-vite/ast@6.15.17`

## 6.15.16

### Patch Changes

- 🐛 **修复开发模式 HMR 在 6.15.15 中因额外 snapshot build 导致的回退：普通 watcher 结束后不再补跑全量 snapshot，直接 sidecar 更新改为标记对应入口并交给主 watcher 增量写盘，仅在新增、删除或无法定位入口时保留全量 snapshot 兜底。** [`1b5f77c`](https://github.com/weapp-vite/weapp-vite/commit/1b5f77c11e8ef438fca34c2695994227478385f4) by @sonofmagic
- 📦 **Dependencies** [`664cb3e`](https://github.com/weapp-vite/weapp-vite/commit/664cb3ee6f9f515c759368a0d7ddb27dcee7ca2c)
  → `wevu@6.15.16`, `@weapp-vite/ast@6.15.16`

## 6.15.15

### Patch Changes

- 🐛 **继续增强小程序文件型热更新的原因解释日志，把 layout 传播、layout 回退全量和 auto-routes 拓扑变化纳入 pending 原因摘要，帮助开发阶段快速判断本次重构建是否由布局依赖或路由拓扑变更触发。** [`65cca45`](https://github.com/weapp-vite/weapp-vite/commit/65cca457437bf0e5e6dafd9957930c85ec377877) by @sonofmagic

- 🐛 **增强开发态 HMR profile 的粗粒度阶段采样：新增 `buildCoreMs`、`transformMs`、`writeMs` 指标，并同步到 JSONL profile、`analyze --hmr-profile` 聚合结果与 IDE/CLI 摘要，便于定位热更新慢点是在核心构建、transform 还是写盘尾段。** [`500b3c1`](https://github.com/weapp-vite/weapp-vite/commit/500b3c116105b8d9a4b2087a95044665f02a0724) by @sonofmagic

- 🐛 **优化小程序文件型热更新里 shared chunk 关联项的增量判定路径，避免每次 watch 重构都全量扫描所有 shared chunk importer 集合，并补齐反向索引与回归测试以保持部分重构语义稳定。** [`45f8533`](https://github.com/weapp-vite/weapp-vite/commit/45f8533e5e4a4237000dd857189b4860ee131963) by @sonofmagic

- 🐛 **修复 Vue 页面与共享 chunk 相关的 HMR 回归，恢复无显式 page hook hint 时的页面特性注入，并补回样式块预解析与构建轮次级 compileOptions 缓存隔离，避免 watch 重编译时出现组件默认导出丢失。** [`fb991fc`](https://github.com/weapp-vite/weapp-vite/commit/fb991fc16e227a1a8517cfb3a86ccaad4bddaf37) by @sonofmagic

- 🐛 **修复小程序文件级热更新中 `auto-routes` 与 `layout` 链路的多余失效、全量重扫、删除窗口期误报与状态丢失问题，并收敛对应 e2e 断言到稳定的重构建信号。** [`385ebeb`](https://github.com/weapp-vite/weapp-vite/commit/385ebebc9965c1468a21340dd317f23c39351cb2) by @sonofmagic

- 🐛 **在开发态文件型热更新中，当启用 HMR profile JSONL 输出且最近一次重建明显慢于近期均值时，追加提示开发者运行 `weapp-vite analyze --hmr-profile`，把慢样本诊断从日志直接闭环到结构化分析命令。** [`2614395`](https://github.com/weapp-vite/weapp-vite/commit/2614395e7145d72137571fa85681f65fe6a35e73) by @sonofmagic

- 🐛 **增强小程序文件型热更新的阶段采样与原因解释日志，新增 shared chunk 解析耗时、脏标记来源摘要与 pending 扩张原因摘要，帮助开发阶段更快定位为何触发增量或扩大量重构建。** [`485e021`](https://github.com/weapp-vite/weapp-vite/commit/485e021b77f321ecd9a8d7c9956cbb8057bd3159) by @sonofmagic

- 🐛 **为小程序文件型热更新新增可选的 JSONL profile 输出能力，支持把单次变更的 watch 到脏标记、shared chunk 解析、emit 以及 dirty/pending 原因摘要落盘，方便持续定位开发态体感延迟到底卡在构建链路的哪一段。** [`504aadc`](https://github.com/weapp-vite/weapp-vite/commit/504aadcdf1461f639013dd22f1129302ed8f8dd2) by @sonofmagic

- 🐛 **为 `weapp-vite analyze` 增加 `--hmr-profile` 模式，可读取文件型热更新生成的 JSONL profile 并输出聚合后的阶段耗时、事件分布、dirty/pending 原因和最慢样本，方便开发者直接定位热更新慢点。** [`2d39c91`](https://github.com/weapp-vite/weapp-vite/commit/2d39c91ede8a4ed09e4a79e9479209eced1c18f1) by @sonofmagic

- 🐛 **修复 `weapp auto-preview -p` 在微信开发者工具不在前台时可能无法唤起小程序预览的问题。现在 `auto-preview` 会在执行前先按同一项目定位信息唤起开发者工具，再继续运行官方自动预览命令，提升后台场景下的预览启动稳定性。** [#506](https://github.com/weapp-vite/weapp-vite/pull/506) by @sonofmagic

- 🐛 **在 `weapp-vite ide logs` 启动日志桥前读取最近一次 HMR profile 样本，并输出简洁的热更新阶段摘要，帮助开发者在查看 IDE 日志前先看到最近一次文件型热更新的大致耗时与主耗时阶段。** [`6878cb9`](https://github.com/weapp-vite/weapp-vite/commit/6878cb93afce717100b89f6f3e2c24ed85b10e58) by @sonofmagic

- 🐛 **修复开发态 HMR 的 shared chunk / snapshot emit 路径，约束最终 dist 产物统一来自 Vite 或 Rolldown 的原生 emit/write，避免通过手动写文件生成构建输出，并补齐相关回归测试与流程约束。** [`8dad804`](https://github.com/weapp-vite/weapp-vite/commit/8dad80499848e6827ce10be37818fb5ccd8a0eff) by @sonofmagic

- 🐛 **补充开发态 HMR 日志分层开关：新增 `weapp.hmr.logLevel`，支持 `default`、`concise`、`verbose` 三档输出。默认仅展示总耗时，简洁与详细诊断只在显式开启时输出。** [`d157615`](https://github.com/weapp-vite/weapp-vite/commit/d157615436e43046517cddadf1336b1b788ea97d) by @sonofmagic

- 🐛 **修复 ESM shared chunk 中 request runtime 安装代码覆盖第三方库同名局部变量的问题，并稳定微信开发者工具打开后的项目索引刷新流程。现在 request globals 共享安装阶段只同步运行时 actuals 与 `globalThis`，避免把 `Request`、`WebSocket` 等 Web API 绑定回写到 chunk 内部变量；同时 `wv open` / `wv dev --open` 会在打开后刷新项目、重置 fileutils 并在 HTTP engine build 端点缺失时回退到官方 CLI，减少模拟器首次启动时读取陈旧配置导致的 `subPackages` 异常。** [`471286e`](https://github.com/weapp-vite/weapp-vite/commit/471286ea43d918d07c0dd38058429987c0c335e1) by @sonofmagic

- 🐛 **在 `dev` 快捷键的重开开发者工具动作中追加最近一次 HMR 摘要，让 `o` / `C` 热键执行后显示的“最近操作”同时带出文件型热更新的最近耗时与主耗时阶段。** [`d5921e5`](https://github.com/weapp-vite/weapp-vite/commit/d5921e59ebb68c391ea18c5eb7ef978506f026f8) by @sonofmagic

- 🐛 **修复 Vue SFC 模板中 `<slot />` 携带 `v-if` / `v-else-if` / `v-else` 时条件指令丢失的问题，确保编译到小程序模板后保留对应平台条件分支。** [#503](https://github.com/weapp-vite/weapp-vite/pull/503) by @sonofmagic

- 🐛 **在 `weapp-vite open` 执行前也会读取最近一次 HMR profile 样本并输出简洁摘要，让手动重开开发者工具时同样能看到最近一次文件型热更新的耗时与主耗时阶段。** [`40933d1`](https://github.com/weapp-vite/weapp-vite/commit/40933d1bd66ca0e25cd8beff679a6b2d2833746e) by @sonofmagic

- 🐛 **收紧开发态 HMR 默认日志的单行长度：压缩 `dirty/pending/emitted` 统计、简写原因摘要，并把滚动趋势缩减为 `avg/max`，减少频繁热更新时的终端噪音。** [`efa0bb0`](https://github.com/weapp-vite/weapp-vite/commit/efa0bb0f1a4d69d7d8ed6f101bf4ab5492fbde2d) by @sonofmagic

- 🐛 **在开发态 HMR 慢样本提示里补充“疑似慢段”摘要，会优先指出 `watch->dirty`、`emit` 或 `shared` 哪一段相对近期均值回归最明显，帮助开发者在进入 `analyze --hmr-profile` 前先快速判断问题大致落点。** [`18f6f2d`](https://github.com/weapp-vite/weapp-vite/commit/18f6f2d5b210728c1f4f990040229000e7e9e283) by @sonofmagic
- 📦 **Dependencies** [`56dc259`](https://github.com/weapp-vite/weapp-vite/commit/56dc2592e5c4d9c5c6e5ddb3cae809f6e8a16c4a)
  → `wevu@6.15.15`, `weapp-ide-cli@5.2.6`, `@weapp-vite/ast@6.15.15`

## 6.15.14

### Patch Changes

- 🐛 **增强 `weapp-vite dev --open` 的终端开发快捷键体验：新增手动重新构建、清理微信开发者工具 compile/全部缓存、重新打开当前 DevTools 项目等快捷键，并把帮助面板与动作执行统一收敛为可扩展的热键注册表，方便后续继续扩展更多开发态调试操作。** [`80932ff`](https://github.com/weapp-vite/weapp-vite/commit/80932ff0bed75f97782ccd969d3b3db5835f99dd) by @sonofmagic

- 🐛 **修复开发态快捷键与小程序产物重建流程：将 `r` 调整为通知微信开发者工具重新编译当前项目，将手动重建产物改为 `R`，并修复 dev 重建清空 `dist` 后因 emit 缓存未失效导致 `app.json` 等产物未重新写回的问题。** [`7e9447c`](https://github.com/weapp-vite/weapp-vite/commit/7e9447c157298d7ecb6341060b00b17f51bd43fe) by @sonofmagic

- 🐛 **修复 `injectRequestGlobals` 与 `appPrelude` 联用时的 IDE 运行时模块装载问题。现在会避免把 request-globals support chunk 继续拆成额外共享模块，而是折叠回 `request-globals-runtime.js` 并统一改写相关引用，避免微信开发者工具在主包运行时出现 `module "... is not defined"` 的异常日志；同时补充了 request-globals 共享绑定注入与构建产物形态的回归测试，防止后续再次回退到不稳定的 chunk 结构。** [`3c81dae`](https://github.com/weapp-vite/weapp-vite/commit/3c81daee04b236bd2461e2235c6c388517bcb5b3) by @sonofmagic

- 🐛 **继续增强微信开发者工具命令链路的稳定封装。`weapp-ide-cli` 新增了更完整的程序化命令层与顶层 helper 分发，覆盖 `open`、`login`、`preview`、`upload`、`cache`、`close`、`quit`、`build-npm`、`open-other`、`auto`、`auto-replay`、`build-apk`、`build-ipa`、`reset-fileutils`、`engine build` 等官方命令，并为 `engine build` 补齐了 `logPath` 日志落盘语义；同时补充了 DevTools HTTP `engine build` 流程，以及基于已打开 automator 会话优先执行的 `Tool.*` 程序化 helper（如 `compile`、`clearCache`、`toolInfo`、`ticket` 相关能力）。`weapp-vite` 则开始在 IDE 顶层转发、统一执行器与 `npm` / `close` 等入口优先复用这些稳定 helper，并新增 `wv ide info`、`wv ide test-accounts`、`wv ide ticket`、`wv ide ticket:set`、`wv ide ticket:refresh` 等用户入口，减少对原始 argv 透传和官方 CLI 黑盒行为的直接耦合。** [`1ebbab3`](https://github.com/weapp-vite/weapp-vite/commit/1ebbab3f3a650caf146f340be39a0b63491f9e46) by @sonofmagic

- 🐛 **修复 `github-issues` 等场景下自动路由误收集脚本辅助文件导致 `app.json` 指向不存在页面的问题，并增强 IDE 自动化路由等待逻辑，降低微信开发者工具协议短暂超时造成的误判。** [`6549dba`](https://github.com/weapp-vite/weapp-vite/commit/6549dbad5aea7592d4b5c694c9fc7788f62c16bb) by @sonofmagic

- 🐛 **修复已本地化到 `miniprogram_npm` 的 copied `miniprogram` / `miniprogram_dist` 依赖在页面产物里仍保留 Node 模式 `__toESM(..., 1)` 的互操作问题。现在会沿着同作用域别名链追踪这些本地 npm 绑定，并统一降级为普通 `__toESM(...)` 包装，避免 `Dialog.confirm is not a function`、`.default.default` 等双层默认导出回归，同时补齐主包与分包 alias 链路的回归覆盖。** [`a3d3d56`](https://github.com/weapp-vite/weapp-vite/commit/a3d3d5671a1567b71d112cc32fb0b6e74e503ac2) by @sonofmagic

- 🐛 **修复 `weapp-vite prepare` 在安装阶段通过 Vite `runner` 加载配置时遗留大量原生句柄、导致宿主环境里的 `pnpm install` 在末尾长时间卡住的问题。现在 `prepare` 会改用更轻量的 `native` 配置加载模式，并局部抑制 Node 针对无 `type` 的临时 TS 配置告警，避免安装收尾阶段无响应。** [`82bb8a0`](https://github.com/weapp-vite/weapp-vite/commit/82bb8a0243c23c953047d282fb103bef3ea8156f) by @sonofmagic

- 🐛 **修复 `weapp-vite dev --open` 的微信开发者工具快捷键与会话协同逻辑。现在 `r` 仅用于手动重新构建当前小程序产物，不再误触发开发者工具项目重开；`c` / `C` 改为重置当前 automator 会话或重置后重开项目。与此同时，`weapp-ide-cli` 新增基于 DevTools HTTP `/open` 的项目重开能力，并统一共享输入挂起与登录重试处理，避免快捷键、重试确认和已打开会话之间发生按键冲突。** [`b3a30a3`](https://github.com/weapp-vite/weapp-vite/commit/b3a30a3454ad0ed441b14c97a15cd5e230a628b5) by @sonofmagic

- 🐛 **保持 `weapp.jsFormat` 默认值为 `cjs`，同时补齐 `esm` / `cjs` 双格式回归覆盖，并修复显式 `esm` 场景下请求相关全局注入缺失的问题。** [#491](https://github.com/weapp-vite/weapp-vite/pull/491) by @sonofmagic

- 🐛 **修复开发态终端输入冲突：当 `wv dev` 的快捷键与微信开发者工具登录失效后的“按 r 重试”交互同时存在时，统一由共享输入协调器管理 `stdin`，避免 DevTools 重试按键被外层热键错误拦截。** [`79105e6`](https://github.com/weapp-vite/weapp-vite/commit/79105e635727529ee06d1434eed0fb57a08843e5) by @sonofmagic

- 🐛 **修复小程序 `.vue` 文件中裸 `import.meta.env` 被展开为多行对象后导致源码调试行号偏移的问题。现在聚合 env 会保持为单行表达式，同时补齐 `issue #475` 的 page/component 回归覆盖，避免页面与组件调试定位再次漂移。** [#495](https://github.com/weapp-vite/weapp-vite/pull/495) by @sonofmagic

- 🐛 **为普通 `template v-slot` 新增 `weapp.vue.template.slotSingleRootNoWrapper` 配置开关，默认值为 `false`，保持原先的包裹行为不变；当显式开启后，只有“单个可投影根节点”会把 `slot` 直接下推到该子节点，避免额外生成包裹用的 `<view>`。多子节点场景仍会保留真实 `<view slot="...">...</view>` 容器，以避免 `<block slot="...">` 在小程序运行时里出现整组内容丢失的问题。这让 `<template #icon><img /></template>` 这类迁移自 Web Vue 的写法既可以按需保留 `img -> image` 的标签映射，又能在开启新行为时减少单节点场景的布局错乱。** [#497](https://github.com/weapp-vite/weapp-vite/pull/497) by @sonofmagic

- 🐛 **修复并收敛小程序开发态的 DevTools 交互流程：`weapp-vite dev --open` 现在将 `r` 明确用于通知微信开发者工具重新编译，将手动重新构建产物调整为 `R`，并修复手动重建清空 `dist` 后 `app.json` 等关键产物未重新写回的问题；同时统一 IDE 打开、登录失效重试与终端按键输入协调逻辑，避免在微信开发者工具登录过期时出现热键监听、重试提示与重新编译动作互相干扰的情况。** [`b759e42`](https://github.com/weapp-vite/weapp-vite/commit/b759e42b1b8d1e42ae1e8de60ed64418364bdb0c) by @sonofmagic
- 📦 Updated 9 dependencies [`2a9ea57`](https://github.com/weapp-vite/weapp-vite/commit/2a9ea57748425265c35533646bdc0c3fa70c440f)
  <details><summary>Details</summary>

  `@wevu/api@0.2.6`, `rolldown-require@2.0.15`, `wevu@6.15.14`, `weapp-ide-cli@5.2.5`, `@weapp-vite/miniprogram-automator@1.0.4`, `@weapp-core/constants@0.1.2`, `@wevu/web-apis@1.2.10`, `@weapp-vite/web@1.3.19`, `@weapp-vite/ast@6.15.14`

  </details>

## 6.15.13

### Patch Changes

- 🐛 **修复原生小程序页面默认导入 `tdesign-miniprogram/dialog` 或 `tdesign-miniprogram/dialog/index` 时的 ESM/CJS 互操作回归。现在当页面产物中的 npm require 已被本地化到 `miniprogram_npm` 后，`weapp-vite` 会同步去掉错误的 `__toESM(..., 1)` Node 模式包装，避免 `Dialog.confirm is not a function` 这类双层 `default` 问题；同时补齐 copied `miniprogram` / `miniprogram_dist`、alias 回写、本地化构建产物与 DevTools 运行时的回归覆盖。** [`d0ebfd3`](https://github.com/weapp-vite/weapp-vite/commit/d0ebfd31aeadf6155d3f3e37437371bbf0dd6a19) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.13`, `wevu@6.15.13`

## 6.15.12

### Patch Changes

- 🐛 **修复 `config.define` 中 `import.meta.env.*` 自定义定义在 `weapp-vite` 预处理链路中丢失的问题，使 `.vue` 页面与其直接引用脚本中的成员访问行为重新与 Vite 保持一致，并补齐对应的回归测试与 issue 复现用例。** [#485](https://github.com/weapp-vite/weapp-vite/pull/485) by @sonofmagic

- 🐛 **修复 `weapp-vite prepare` 在部分 Wevu / issue 工程中会额外预加载应用入口，导致 `pnpm install` 的 workspace `postinstall` 偶发不退出并看起来卡在 `website postinstall` 的问题。** [`1ddff0e`](https://github.com/weapp-vite/weapp-vite/commit/1ddff0e7226008939e31566fff09329993f4b4c2) by @sonofmagic

- 🐛 **修复 `defineConfig` 回调中解构 `env` 参数时的类型推导问题，并收敛多处测试的临时目录与 fixture 隔离方式，避免 `pnpm test` 在并发执行下出现超时或共享目录冲突。** [`a1f49af`](https://github.com/weapp-vite/weapp-vite/commit/a1f49afc2b23951627f7d3b307d04a63c027d173) by @sonofmagic

- 🐛 **修复 `defineConfig(() => ({ ... }))` 在函数式配置下丢失上下文类型的问题，避免 `weapp.platform` 等联合字面量字段被宽化为 `string` 并导致 `vite.config.ts` 类型报错。** [`d187404`](https://github.com/weapp-vite/weapp-vite/commit/d1874040e3048ed06027db96f20b36da8af6af68) by @sonofmagic

- 🐛 **修复托管 tsconfig 仍然回灌已弃用 `baseUrl` 的问题，并同步更新相关测试夹具，避免 TypeScript 6+ 持续报废弃诊断。** [`c3f2913`](https://github.com/weapp-vite/weapp-vite/commit/c3f2913a00145b802510608a2a50cdcf23c64975) by @sonofmagic

- 🐛 **修复主包页面使用 `tdesign-miniprogram/dialog` 与 `tdesign-miniprogram/dialog/index` 时的 npm 路径本地化错误：现在会把主包 JS `require` 与 `usingComponents` 正确重写到 `dist/miniprogram_npm`，并对目录入口显式补齐 `/index`，避免微信运行时报 `Dialog.confirm is not a function` 或 `组件路径未找到`。同时新增专用 e2e app、构建回归测试与 DevTools 运行时回归测试覆盖该场景。** [#487](https://github.com/weapp-vite/weapp-vite/pull/487) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.12`, `wevu@6.15.12`

## 6.15.11

### Patch Changes

- 🐛 **修复 wevu 页面通过本地 helper 间接注册 `onPullDownRefresh`、`onReachBottom` 时，`weapp-vite` 漏掉页面特性注入，导致下拉刷新与触底钩子在最终产物中不生效的问题。** [#481](https://github.com/weapp-vite/weapp-vite/pull/481) by @sonofmagic

- 🐛 **修复 `tdesign-miniprogram/*` 这类通过相对 `node_modules` 的 `miniprogram_dist` / `miniprogram` alias 引入时的 npm 路径归一化。现在这类路径会在依赖识别与产物重写阶段恢复成稳定的包内入口，避免命令式调用 `Dialog.confirm()` 等 API 时命中错误的模块包装层。** [#480](https://github.com/weapp-vite/weapp-vite/pull/480) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.11`, `wevu@6.15.11`

## 6.15.10

### Patch Changes

- 🐛 **修复了绝对 `node_modules` alias 导入在 pnpm hoist 安装场景下的 npm 包根解析问题。现在即使导入路径指向包内不存在的局部 `node_modules` 位置，`weapp-vite` 也会按 Node 解析规则回退到真实安装位置读取包的 `miniprogram` 配置，从而正确去掉 `tdesign-miniprogram/miniprogram_dist` 这类小程序入口前缀，恢复子包 `miniprogram_npm` 本地化与相关发布测试流程。** [`66409cf`](https://github.com/weapp-vite/weapp-vite/commit/66409cf9fd5130c51023630f43b1523feedf7c53) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.15.10`, `wevu@6.15.10`

## 6.15.9

### Patch Changes

- 🐛 **修复开发模式下自动导入新建组件时，只更新页面 `usingComponents`、但未补发组件产物的问题。** [#474](https://github.com/weapp-vite/weapp-vite/pull/474) by @sonofmagic

- 🐛 **修复本地分包按依赖列表复制 `miniprogram_npm` 产物时遗漏 copied `miniprogram` 包传递依赖的问题。像 `miniprogram-computed` 这类通过 build-npm 复制的 CJS 小程序包，声明在分包后会继续把 `rfdc`、`fast-deep-equal` 等运行时依赖一并带入分包产物，避免真实 DevTools 运行时报模块缺失。** [#477](https://github.com/weapp-vite/weapp-vite/pull/477) by @sonofmagic

- 🐛 **修复原生小程序构建中复制型 `miniprogram` npm 包的 ESM `default` 互操作问题：当 `tdesign-miniprogram/dialog` 这类依赖以 `export default` 形式发布时，构建产物现在会在缓存与输出阶段统一归一化为带 `__esModule` 标记的 CommonJS，避免页面侧 `require + __toESM` 再次包裹默认导出，导致 `Dialog.confirm is not a function` 一类双层 `default` 报错。** [#477](https://github.com/weapp-vite/weapp-vite/pull/477) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在共享 WXML/WXS 依赖与 WeChat DevTools 运行态下的两类稳定性问题。现在共享模板/脚本模块的 importer 传播和产物引用路径会更稳定，避免构建结果里出现错误的共享依赖落位，`wevu-runtime-e2e` 的 shared template/WXS HMR 场景也会在进入用例前主动恢复基线，避免中断后的脏状态把 `shared-hmr/helper.wxs` 之类的临时依赖残留到后续运行。与此同时，IDE 侧长链路 e2e 用例会在关键场景改用 fresh launch 与更明确的残留清理，减少 DevTools automator bridge 重启和页面 relaunch 失稳导致的误报。** [`209f263`](https://github.com/weapp-vite/weapp-vite/commit/209f263b19afea01e9c2fe9be21bcc4d8bcf66a7) by @sonofmagic

- 🐛 **修复小程序 Web Runtime 的网络兼容层不支持把宿主扩展参数稳定传到底层请求与 Socket 能力的问题。现在除了 `fetch(url, { miniProgram: { ... } })` / `fetch(url, { miniprogram: { ... } })` 和 `axios` 的 `fetchOptions.miniProgram` 之外，还新增了运行时级默认配置能力，可统一作用于 `fetch`、`XMLHttpRequest`、`WebSocket` 以及依赖这些全局对象的 `graphql-request`、`axios(xhr)`、`socket.io-client` 等库。`weapp-vite` 现在也支持直接在 `vite.config.ts` 的 `weapp.appPrelude.webRuntime.networkDefaults` 或 `weapp.injectWebRuntimeGlobals.networkDefaults` 中声明这些默认参数，让 app prelude、bundle runtime 与源码注入链路都能在安装 Web Runtime 时同步下发。显式请求参数会覆盖默认配置，同时仍保持 `url`、`method`、`header`、`data`、`responseType` 等标准字段由兼容层接管，不允许被宿主扩展项破坏。** [`c9c1da1`](https://github.com/weapp-vite/weapp-vite/commit/c9c1da16e3c59a43b6b0fd42ac7f078174447f5f) by @sonofmagic

- 🐛 **修复 `weapp-vite` / `@wevu/compiler` 在 `.vue` 文件源码调试链路中丢失脚本 sourcemap 的问题。现在 Vue SFC 的 `compileScript`、wevu 脚本重写、页面特性注入、`setData.pick` 注入以及最终入口代码拼装会连续传递并组合 sourcemap，避免 `app.vue`、页面与组件在开发者工具里出现不同程度的断点行号偏移。** [#476](https://github.com/weapp-vite/weapp-vite/pull/476) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在 dev/HMR 增量产物里刷新 shared chunk importer 关系时，对“当前 partial emit 缺失中间 shared chunk，但该 chunk 仍继续依赖更深层 vendor helper”的场景处理不完整的问题。现在会同时保留这类缺席 chunk 的嵌套依赖关系，避免 `computed is not a function`、`createComponent is not a function` 这类由 wevu 共享运行时 helper 丢失或未联动重编译导致的偶发报错。** [#474](https://github.com/weapp-vite/weapp-vite/pull/474) by @sonofmagic

- 🐛 **修复 `tdesign-miniprogram/*` 通过 TypeScript alias 指向 `node_modules/.../miniprogram_dist/*` 时的小程序 npm 本地化兼容问题。`weapp-vite` 现在会把 alias 展开的绝对 `node_modules` 文件路径还原成稳定的 npm specifier，再继续走分包 `miniprogram_npm` 重写逻辑，避免 `Dialog.confirm` 这类命令式 API 在产物里落成错误的双层 `default` 访问或错误的 `miniprogram_dist` 路径。** [#477](https://github.com/weapp-vite/weapp-vite/pull/477) by @sonofmagic

- 🐛 **修复 `weapp-vite` 对 `wevu/web-apis` 子路径的工作区包解析与别名映射，避免在本地 workspace / demo app 中引用该子路径时被错误拼接成 `dist/index.mjs/web-apis` 一类无效路径。现在 `wevu/web-apis` 可以和 `wevu`、`wevu/fetch`、`wevu/router` 等子路径一样被稳定解析到对应 dist 入口，便于在小程序项目里直接引入新的 Web Runtime 安装函数与兼容层导出。** [`0741a97`](https://github.com/weapp-vite/weapp-vite/commit/0741a97d2d402de3e172b2550bdf40098ae446ad) by @sonofmagic
- 📦 Updated 6 dependencies [`624f9ee`](https://github.com/weapp-vite/weapp-vite/commit/624f9ee0bf09d9cf5a5d0815cbff1aa094cdd702)
  <details><summary>Details</summary>

  `rolldown-require@2.0.14`, `wevu@6.15.9`, `@wevu/web-apis@1.2.9`, `@wevu/api@0.2.5`, `@weapp-vite/web@1.3.18`, `@weapp-vite/ast@6.15.9`

  </details>

## 6.15.8

### Patch Changes

- 🐛 **修复 `weapp-vite` 发布链路中对 `@weapp-core/init` 的旧产物依赖，避免 `pnpm dev:open` 等命令在安装最新依赖后因 `@weapp-core/shared` 根入口不再导出 `fs` 而直接崩溃。同时为 `@weapp-core/*` 增加 changeset 守卫，并为 `@weapp-core/init` 增加打包产物回归测试，防止类似的内部依赖版本漂移再次进入发布结果。** [#470](https://github.com/weapp-vite/weapp-vite/pull/470) by @sonofmagic
- 📦 **Dependencies** [`10bfa49`](https://github.com/weapp-vite/weapp-vite/commit/10bfa49e48401f05c3ff7467c8fd9e672813be04)
  → `@weapp-core/init@6.0.8`, `@weapp-vite/ast@6.15.8`, `wevu@6.15.8`

## 6.15.7

### Patch Changes

- 🐛 **修复本地分包按依赖列表复制 `miniprogram_npm` 产物时遗漏 copied `miniprogram` 包传递依赖的问题。像 `miniprogram-computed` 这类通过 build-npm 复制的 CJS 小程序包，声明在分包后会继续把 `rfdc`、`fast-deep-equal` 等运行时依赖一并带入分包产物，避免真实 DevTools 运行时报模块缺失。** [#467](https://github.com/weapp-vite/weapp-vite/pull/467) by @sonofmagic

- 🐛 **继续收敛多平台接入链路：统一默认平台与微信兼容别名导出，补充宿主 source registry/contract 类型入口，并让抖音 typings 元数据、tsconfig 生成与脚手架模板依赖池保持一致。** [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3) by @sonofmagic

- 🐛 **改进微信开发者工具打开项目的兼容性：启动前会检测并尊重用户当前的服务端口配置，不再盲目覆盖已有设置；当用户关闭服务端口时，会保留原配置并回退到普通打开流程。同时补齐 Windows 下的默认 CLI 路径探测、批处理启动兼容、项目信任预写入与调试回退错误定位，降低 automator 打开项目时的启动与信任失败概率。** [`cd33619`](https://github.com/weapp-vite/weapp-vite/commit/cd336193b4cd6c7002e574d1eeb9031c14755484) by @sonofmagic

- 🐛 **修复原生小程序构建中复制型 `miniprogram` npm 包的 ESM `default` 互操作问题：当 `tdesign-miniprogram/dialog` 这类依赖以 `export default` 形式发布时，构建产物现在会在缓存与输出阶段统一归一化为带 `__esModule` 标记的 CommonJS，避免页面侧 `require + __toESM` 再次包裹默认导出，导致 `Dialog.confirm is not a function` 一类双层 `default` 报错。** [#467](https://github.com/weapp-vite/weapp-vite/pull/467) by @sonofmagic

- 🐛 **继续收敛多平台小程序适配的共享 contract 与宿主中立命名。`@weapp-core/shared` 现在提供更安全的运行时根入口与独立的 Node 子入口，统一平台 registry、宿主全局对象、模板指令前缀、路由与 capability 描述，避免小程序环境误入 Node-only 能力；`weapp-vite`、`@weapp-vite/ast`、`@wevu/compiler`、`wevu`、`@wevu/api`、`@weapp-vite/web` 与 `weapp-ide-cli` 则统一消费这套 contract，补齐 `a` / `tt` / `s` 等结构指令识别、默认平台回退、配置读取与多宿主 bridge 挂载逻辑，减少核心链路里散落的 `wx` 单宿主假设。** [`27c655f`](https://github.com/weapp-vite/weapp-vite/commit/27c655f20e4f033cbefa0920a1b60a55343a22f1) by @sonofmagic
  - 同时继续扩展公共 API 与运行时类型面的宿主中立别名，包括 `miniProgramRouter`、`AutoRoutesMiniProgramRouter`、`WeapiMiniProgramMethodName`、`WeapiMiniProgramAdapter`、`WeapiMiniProgramRequestTask`、`WeapiMiniProgramRequestSuccessResult`、`MiniProgramRequestMethod`、`MiniProgramSelectorQuery`、`MiniProgramIntersectionObserver`、`MiniProgramRouter`、`MiniProgramLaunchOptions` 等，并保持原有 `wx` / `WeapiWx*` 兼容导出不变。这样后续接入支付宝小程序、抖音小程序、百度小程序等宿主时，可以逐步迁移到统一的小程序命名与共享平台能力，而不需要继续把公共类型和内部模板协议绑定到微信前缀。
  - 在 Web 运行时侧，也继续把多平台桥接协议做成宿主中立模型：`canIUse` 支持解析 `wx.*`、`my.*`、`tt.*` 等前缀，模板事件属性默认输出 `data-mp-on-*` / `data-mp-on-flags-*`，并把 bridge 同步挂到 `wx`、`my`、`tt`、`swan`、`jd`、`xhs` 等宿主全局对象上。这样同一套运行时与工具链在多小程序平台之间更容易复用，也为后续平台接入继续收窄改造面。

- 🐛 **增强多平台模板兼容处理。`weapp-vite` 现在会按已支持的小程序平台指令前缀集合统一重写模板指令，支付宝 npm 模板转换也能识别并转换来自微信、百度、抖音等平台的条件与循环指令，`injectWeapi.replaceWx` 也会同步挂载所有已支持宿主全局；`@wevu/compiler` 同步放宽模板表达式里的宿主全局白名单，避免 `my`、`tt`、`swan`、`xhs` 等平台全局被误当成本地变量改写，降低支付宝和抖音小程序接入成本。** [`8d69179`](https://github.com/weapp-vite/weapp-vite/commit/8d691793607fe7806095b0db6d3b7514388bc408) by @sonofmagic
- 📦 Updated 9 dependencies [`1f76780`](https://github.com/weapp-vite/weapp-vite/commit/1f76780d69a3e0a7f8d9d197f50865c7d6d0c3b3)
  <details><summary>Details</summary>

  `@weapp-core/shared@3.0.4`, `@wevu/api@0.2.4`, `wevu@6.15.7`, `@weapp-vite/miniprogram-automator@1.0.3`, `weapp-ide-cli@5.2.4`, `@weapp-vite/ast@6.15.7`, `@weapp-vite/web@1.3.17`, `@weapp-vite/volar@2.1.0`, `@wevu/web-apis@1.2.8`

  </details>

## 6.15.6

### Patch Changes

- 🐛 **修复小程序 production 构建下 Web Runtime 自动注入代码的可读性退化问题。现在 `miniprogram` 目标在 production 合并配置中默认关闭 `build.minify`，使注入后的 runtime 安装与局部绑定代码保持可读形态，便于定位线上问题与调试构建产物。同时补充 `github-issues` 的 issue #457 回归用例，锁定注入代码可读输出。** [#462](https://github.com/weapp-vite/weapp-vite/pull/462) by @sonofmagic

- 🐛 **修复 `weapp-vite.config.ts` 与 `vite.config.ts` 的合并行为：现在无论只存在 `weapp-vite.config.ts`，还是两份配置同时存在，`weapp-vite.config.ts` 中的顶层 Vite 配置与 `weapp` 配置都会生效，且优先级高于 `vite.config.ts`。这保证了 `plugins`、`css`、`resolve`、`define` 等配置能稳定参与构建。** [`789815e`](https://github.com/weapp-vite/weapp-vite/commit/789815ea79e0fe65a836bbc262284e294c53e2e2) by @sonofmagic

- 🐛 **增强微信开发者工具启动前的本地配置预热能力。`weapp-ide-cli` 现在会在 `open`、`auto`、`auto-preview` 与 automator 启动前自动补齐 DevTools 安全设置，并可按命令参数或全局配置自动信任目标项目；同时新增 `autoBootstrapDevtools`、`autoTrustProject` 配置项与更直观的 `config show` / `config doctor` 输出。`weapp-vite` 复用了这套底层能力，新增 `ide setup` 命令，并让 `open`、`dev --open`、`build --open` 共享同一套 DevTools 预热与项目信任策略。** [`08fd6ae`](https://github.com/weapp-vite/weapp-vite/commit/08fd6ae8093f7935ee6a9df51eef639c185fa861) by @sonofmagic

- 🐛 **统一仓库内微信小程序模板与夹具的默认 `appid` 为真实可用值 `wxb3d842a4a7e3440d`，不再保留测试账号或游客账号占位；同时修复 IDE E2E 在扩展 `project.config.json` 时无差别追加末尾空行的问题，避免运行开发者工具验证后产生纯换行噪音改动。** [`8809778`](https://github.com/weapp-vite/weapp-vite/commit/880977826aa7d4f33275d8acfaca3bbd70e16417) by @sonofmagic
- 📦 Updated 4 dependencies [`fcd6d99`](https://github.com/weapp-vite/weapp-vite/commit/fcd6d990e4e6b996a761d43226e42a756793fe22)
  <details><summary>Details</summary>

  `@weapp-vite/web@1.3.16`, `weapp-ide-cli@5.2.3`, `@weapp-vite/ast@6.15.6`, `wevu@6.15.6`

  </details>

## 6.15.5

### Patch Changes

- 🐛 **修复 `wv dev -o` 复用已打开微信开发者工具窗口时可能继续命中旧模块缓存的问题。现在开发态打开同一项目时会主动重开 DevTools，以刷新最新构建产物，避免构建已更新但 IDE 仍报旧 chunk / 旧依赖错误。** [`9e3a1c6`](https://github.com/weapp-vite/weapp-vite/commit/9e3a1c6680b19d514ece0ffbe6c2fc27cf7b3aa5) by @sonofmagic

- 🐛 **补齐 `vite.config.*` 与 `weapp-vite.config.*` 双配置入口在工程体验上的一致性。现在托管的 `.weapp-vite/tsconfig.node.json`、示例项目 `tsconfig`、配置加载提示与相关 benchmark 脚本都会同时识别这两类文件；当项目中同时存在两套配置时，CLI 会明确提示当前已合并 `weapp` 配置，并说明 `weapp-vite.config.*` 的优先级高于 `vite.config.*`。同时同步更新手动接入、目录结构、自动路由、分包、插件、npm 等文档入口，避免用户继续误以为只能使用 `vite.config.ts`。** [`d17dfd7`](https://github.com/weapp-vite/weapp-vite/commit/d17dfd791d68aaf2f41e1083bf05c4558f1c75b0) by @sonofmagic

- 🐛 **为 Vue 模板的 `htmlTagToWxml` 转换补充默认标签语义 class 注入能力：当 `.vue` 中的 HTML 标签被转换为小程序内置标签时，会默认追加原标签名 class（如 `h3 -> <view class="h3">`、`br -> <view class="br" />`），便于用户自行用 CSS 低成本恢复默认外观；同时新增 `vue.template.htmlTagToWxmlTagClass` 开关，支持按需关闭该行为。** [`5f21605`](https://github.com/weapp-vite/weapp-vite/commit/5f21605625cc29e206650890438e8be53d3311de) by @sonofmagic

- 🐛 **修复小程序构建透传上游 `dist` 内部 hash chunk 名的问题。`wevu/dist/src-*.mjs`、`store-*.mjs` 一类内部产物现在会被改写为稳定的 `weapp-vendors/*` 文件名，避免微信开发者工具在 `dev` / 重开场景中出现 `module is not defined` 的漂移模块报错。** [`e1d94a1`](https://github.com/weapp-vite/weapp-vite/commit/e1d94a18296b8d88eaad78b70cfa8f8966f10f7e) by @sonofmagic
- 📦 Updated 4 dependencies [`eedc149`](https://github.com/weapp-vite/weapp-vite/commit/eedc149b8c5668ee3dc86008de27b83609efeb6c)
  <details><summary>Details</summary>

  `wevu@6.15.5`, `@weapp-core/init@6.0.7`, `@wevu/web-apis@1.2.7`, `@weapp-vite/ast@6.15.5`

  </details>

## 6.15.4

### Patch Changes

- 🐛 **修复 `weapp-vite` 等公开包对 `@weapp-core/constants` 发布依赖被锁定为精确版本的问题，并补充 constants 包变更必须带 changeset 的发布校验，避免共享常量新增导出后用户安装到旧版 constants 产物时出现运行时报错。** [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446) by @sonofmagic
- 📦 Updated 5 dependencies [`a1951ca`](https://github.com/weapp-vite/weapp-vite/commit/a1951ca0c73cca640f4897ed42814f787b5e6446)
  <details><summary>Details</summary>

  `@weapp-core/constants@0.1.1`, `wevu@6.15.4`, `@weapp-vite/web@1.3.15`, `@wevu/web-apis@1.2.6`, `@weapp-vite/ast@6.15.4`

  </details>

## 6.15.3

### Patch Changes

- 🐛 **修复仅包含 `<script setup>` 的 Vue 页面在自动注入 Web Runtime 全局能力时被错误跳过的问题。现在 issue #448 这类页面会正确注入 `atob`、`btoa`、`queueMicrotask`、`performance`、`crypto`、`Event`、`CustomEvent` 对应的 runtime installer，并补齐构建回归与微信开发者工具 e2e 覆盖，避免页面在 attached 阶段因全局能力未初始化而挂载失败。** [#453](https://github.com/weapp-vite/weapp-vite/pull/453) by @sonofmagic

- 🐛 **为 `weapp-vite` / `@wevu/web-apis` 的 Web Runtime 按需注入链路补齐下一批高频全局能力：新增 `atob`、`btoa`、`queueMicrotask`、`performance.now`、`crypto.getRandomValues`、`Event`、`CustomEvent` 的 runtime installer、局部绑定和自动目标解析，并补充 `github-issues` 中 issue #448 的构建回归页，确保这些能力在真实小程序构建产物里可以按需注入到页面作用域。** [#452](https://github.com/weapp-vite/weapp-vite/pull/452) by @sonofmagic
- 📦 **Dependencies** [`1393de9`](https://github.com/weapp-vite/weapp-vite/commit/1393de9cab02b635501b397b36f8d5fd2e2bb44b)
  → `@wevu/web-apis@1.2.5`, `wevu@6.15.3`, `@weapp-vite/ast@6.15.3`

## 6.15.2

### Patch Changes

- 🐛 **修复小程序请求运行时按需注入缺失 `TextDecoder` 与 `TextEncoder` 的问题。现在 `fetch`、`Request`、`Response`、`XMLHttpRequest`、`WebSocket` 等链路会自动补齐文本编解码构造器，并在运行时 installer、局部自由变量绑定和最终 bundle 注入阶段保持一致，避免真实宿主里出现 `TextDecoder is not defined` 一类初始化错误；同时把共享 runtime marker 常量收敛到 `@weapp-core/constants`，统一跨包实现与测试约束。** [`b8b4b0e`](https://github.com/weapp-vite/weapp-vite/commit/b8b4b0e6aa0f878de557fa1a93f583f4df8bb232) by @sonofmagic

- 🐛 **调整 request globals 的默认自动注入策略，改为按源码与产物中的实际引用按需注入。现在只有在实际使用 `fetch` 相关能力时才会注入请求运行时那组依赖，只有在实际使用 `WebSocket` 时才会注入 `WebSocket` 兼容层，同时保持入口、公共 chunk 与 app prelude 的注入目标一致。** [`b8f58bb`](https://github.com/weapp-vite/weapp-vite/commit/b8f58bb9b93429ac376b610f240c5160672fa195) by @sonofmagic

- 🐛 **修复 request globals 默认自动注入在按需模式下的多处边界场景。现在会同时识别源码中的自由变量引用、常见请求库导入，以及构建后 shared chunk 中的 websocket 线索，按需补齐 `fetch`、`XMLHttpRequest`、`WebSocket`、`URL` 等关联全局对象；同时避免把仅存在于 `<script setup>` 中的源码级注入错误地下沉进 `setup()`，并在无法静态确定 installer 导出名时回退到运行时解析，确保 `socket.io-client` 与 request-globals 页面在真实小程序构建产物里仍能拿到顶层局部绑定。** [`0510a45`](https://github.com/weapp-vite/weapp-vite/commit/0510a45ea0a9882e9549e9791e7bbc07f6a97002) by @sonofmagic

- 🐛 **修复 dev / HMR 场景下 shared chunk importer 的增量刷新丢失问题。现在当 partial emit 没把未变化的 shared chunk 一起带进当前 bundle 时，会保留已有 importer 关联，不再先删后丢，避免后续页面、layout、组件在连续热更新后失去 shared runtime 的联动重编译，导致小程序模拟器偶发出现 `** is not a function`、运行时 helper 缺失或相关 chunk 引用失配。** [`e75773a`](https://github.com/weapp-vite/weapp-vite/commit/e75773a28c8a75d03fcbf7498f1c316c05844444) by @sonofmagic

- 🐛 **将按需注入能力的主命名从偏窄的 request 语义收敛为更准确的 Web Runtime 语义。现在推荐使用 `weapp.appPrelude.webRuntime`、`weapp.injectWebRuntimeGlobals` 与 `installWebRuntimeGlobals()`，并保留 `requestRuntime`、`injectRequestGlobals`、`installRequestGlobals()` 作为兼容别名与过渡提示；同时同步更新类型导出、示例项目与文档，避免新增 `TextEncoder`、`TextDecoder`、`WebSocket`、`URL` 等能力后继续沿用过时命名。** [`a4b33b0`](https://github.com/weapp-vite/weapp-vite/commit/a4b33b089b0487120c1cf999a9fdb17efb5b9055) by @sonofmagic

- 🐛 **修复 request runtime / request globals 在真实小程序构建产物中的按需注入回归。现在会为未显式导出的 installer 自动补稳定私有导出，确保页面入口、`app.prelude.js` 和独立 `request-globals-runtime.js` 都能拿到正确的安装函数，并把运行时覆盖补齐到 `wevu-runtime-demo`、Vue 版 request-clients、原生 request-clients 以及 app prelude 场景，避免 DevTools 真机链路中出现 `fetch`、`XMLHttpRequest` 或 `WebSocket` 未初始化的问题。** [`cd7cf6a`](https://github.com/weapp-vite/weapp-vite/commit/cd7cf6aac3a85dd766f5600234e5305eb0798fdd) by @sonofmagic
- 📦 **Dependencies** [`b8b4b0e`](https://github.com/weapp-vite/weapp-vite/commit/b8b4b0e6aa0f878de557fa1a93f583f4df8bb232)
  → `@wevu/web-apis@1.2.4`, `wevu@6.15.2`, `@weapp-vite/ast@6.15.2`

## 6.15.1

### Patch Changes

- 🐛 **修复自动生成的 `components.d.ts` 在为带源码跳转的原生组件补充类型时，没有把小程序通用基础属性稳定合并进最终组件 props 的问题。现在这类组件在 Vue 模板中也能正确接受 `class`、`style`、`id` 等基础属性，避免像 `<Tabbar class="text-red" />` 这样的写法被误报类型错误。** [#445](https://github.com/weapp-vite/weapp-vite/pull/445) by @sonofmagic

- 🐛 **调整 `weapp.appPrelude` 的默认模式为 `require`，避免项目在未显式配置时默认采用 `inline` 或多入口内联注入。现在默认行为会为主包与独立分包产出独立的 `app.prelude.js`，入口 chunk 仅保留 `require()` 调用；如需原先的内联效果，仍可显式配置 `weapp.appPrelude.mode = "inline"` 或 `weapp.appPrelude.mode = "entry"`。** [`81d7a3e`](https://github.com/weapp-vite/weapp-vite/commit/81d7a3ee2feac484fa5435a3d24a81c45f02c4b7) by @sonofmagic

- 🐛 **修复 `injectWeapi.replaceWx` 注入时代码仍依赖 `Function(...)` 动态执行的问题，改为仅使用静态宿主全局同步与源码重写方案，避免在小程序宿主中因 `Function` 不可用而导致 `wx` / `my` 替换逻辑失效。** [`2291aca`](https://github.com/weapp-vite/weapp-vite/commit/2291aca7ca26f2f5e486dbef2b5e4dbe87f3aef7) by @sonofmagic

- 🐛 **修复本地分包从共享 `miniprogram_npm` 缓存复制 npm 产物时的稳定性问题。现在 `weapp-vite` 在按依赖过滤复制独立分包 npm 文件时会使用受控的目录遍历复制，避免 `tdesign-miniprogram/transition/*` 这类深层文件在构建阶段偶发 `ENOENT`，恢复 GitHub issue 分包场景和相关 CI e2e 的稳定通过。** [`6c36a6e`](https://github.com/weapp-vite/weapp-vite/commit/6c36a6ee2e05a2a5395de21c88354d7bf28db5de) by @sonofmagic

- 🐛 **修复组件 props 在传入 `undefined` 后被小程序运行时视为 `null` 时的兼容缺口。`wevu` 现在提供显式的 `allowNullPropInput` 开关，并补齐显式 `properties` 分支的归一化逻辑；`weapp-vite` 则把该行为接入 `vite.config.ts` 的 `weapp.wevu.defaults.component.allowNullPropInput` 默认值体系中，Vue SFC 默认保持开启，也允许项目侧统一关闭，避免微信开发者工具对 `String` / `Number` 等已声明类型 props 反复输出 `null` 类型告警。** [`2fda07a`](https://github.com/weapp-vite/weapp-vite/commit/2fda07a604e64608b976a7782e7f1dbb4308aef4) by @sonofmagic

- 🐛 **修复本地依赖安装与小程序 npm 构建的两个稳定性问题：一是 `postinstall` 现在会自动修正根目录损坏的 `weapp-vite` workspace 链接，避免 `pnpm build` 在 fixture 与 e2e 应用里找不到 CLI 入口；二是小程序 npm 目录改为使用受控递归复制，避免像 `tdesign-miniprogram` 这类包在分包依赖缓存构建时触发 `ENOENT`，从而让 `pnpm test` 与相关分包构建流程更稳定。** [`9e558da`](https://github.com/weapp-vite/weapp-vite/commit/9e558dabe6a3ef7ac76bf4167bd3813a06eed324) by @sonofmagic

- 🐛 **修复 `app.prelude.ts` 中 `import.meta.filename` 未被静态替换的问题，并补齐 `appPrelude.mode: "inline"` 的构建与 DevTools 运行时回归用例。现在 `app.prelude.ts` 会沿用常规脚本的 `import.meta` 编译行为，在多次页面 `reLaunch` 场景下也只会通过内置 guard 执行一次。** [`f8d3dbd`](https://github.com/weapp-vite/weapp-vite/commit/f8d3dbd07f064f8d0c5b979c7e1233291a0fa0f4) by @sonofmagic

- 🐛 **将请求相关运行时注入能力收敛到 `weapp.appPrelude.requestRuntime`，统一用 `appPrelude` 表达前置执行时机，同时保留 `weapp.injectRequestGlobals` 作为过渡兼容配置。当前版本中旧配置仍可使用，但会输出废弃提示；当新旧配置同时存在时，会优先采用 `appPrelude.requestRuntime`。** [`b336110`](https://github.com/weapp-vite/weapp-vite/commit/b3361100b404f6ea20cdaf168dead4bea4fbc8d7) by @sonofmagic

- 🐛 **收敛 `appPrelude` 与 `requestRuntime` 的默认注入路径，并修复默认开启 `allowNullPropInput` 后无 props 页面在小程序运行时触发 `Object.entries(undefined)` 的问题。现在 `weapp.appPrelude.requestRuntime` 在 `require` 模式下会优先安装到 `app.prelude.js`，对应的 DevTools 运行时用例已覆盖；同时无 props 的页面也不会再因为空属性归一化而在启动时崩溃。** [`195783b`](https://github.com/weapp-vite/weapp-vite/commit/195783b2be1c76f32d3657e4336845279c0cbd64) by @sonofmagic

- 🐛 **修复 request globals 运行时共享产物默认输出为 `dist.js` 的命名问题，改为更语义化的 `request-globals-runtime.js`，让小程序构建产物和入口引用更容易理解与排查。** [`aaab8ba`](https://github.com/weapp-vite/weapp-vite/commit/aaab8baee0dbbc279f41403aed2eb2132eda2713) by @sonofmagic

- 🐛 **修复 `app.vue` 中使用 `weapp-vite/auto-routes` 时，构建阶段提取 `defineAppJson` 宏配置会错误解析 `auto-routes` 回退路径的问题。现在打包产物会优先命中 `dist` 同级的 `auto-routes.mjs`，避免 `app.vue` 被误判为缺少应用配置，恢复 GitHub issue 场景与相关小程序项目的正常构建。** [`2e0539a`](https://github.com/weapp-vite/weapp-vite/commit/2e0539ab3c3f3fc25cc310878c04566427355f09) by @sonofmagic

- 🐛 **新增 `@weapp-core/constants` 包，用于沉淀可同时被 Node 侧构建流程、小程序运行时代码以及测试复用的共享常量；同时将请求全局对象注入与 app prelude 相关的内部私有命名迁移到该包统一管理，缩短 guard key、共享字段和 helper 标识符，减少最终构建产物中的冗长内部字段名，同时保持原有运行时行为与兼容性不变。** [`db65791`](https://github.com/weapp-vite/weapp-vite/commit/db65791b4d042b3090d3f4eecae30d2cc6ca7da5) by @sonofmagic
- 📦 Updated 5 dependencies [`2fda07a`](https://github.com/weapp-vite/weapp-vite/commit/2fda07a604e64608b976a7782e7f1dbb4308aef4)
  <details><summary>Details</summary>

  `wevu@6.15.1`, `@wevu/web-apis@1.2.3`, `@weapp-core/constants@0.1.0`, `@weapp-vite/web@1.3.14`, `@weapp-vite/ast@6.15.1`

  </details>

## 6.15.0

### Minor Changes

- ✨ **调整 `weapp.npm` 的默认依赖分类策略：`dependencies` 与 `devDependencies` 现在都会优先进入 Vite 打包流程，只有明确的小程序包或显式命中的包才进入 npm 构建。新增 `weapp.npm.strategy` 用于在新默认的 `explicit` 模式与旧的 `legacy` 模式之间切换，并支持通过 `weapp.npm.include` 显式补充 npm 构建候选集。** [`06d0868`](https://github.com/weapp-vite/weapp-vite/commit/06d086834af172a3de9f7d1fb4c6e2d3456e0483) by @sonofmagic

- ✨ **为 `weapp.appPrelude` 新增 `mode: 'require'` 模式，按主包/分包作用域输出 `app.prelude.js` 并在对应 chunk 顶部注入静态 `require(...)`，以在保留前置执行时机的同时减少重复内联代码。** [#437](https://github.com/weapp-vite/weapp-vite/pull/437) by @sonofmagic

### Patch Changes

- 🐛 **修复原生 WXML 中 `import.meta` 整体对象替换到属性插值时的转义策略：当 `import.meta`、对象或数组字面量位于带引号属性的完整 mustache 表达式中时，产物现在会生成带内层字符串字面量且完成属性引号转义的安全形式，避免输出未转义的 JSON 双引号，导致微信开发者工具在编译 `wxml` 时出现语法错误。** [`fbe876e`](https://github.com/weapp-vite/weapp-vite/commit/fbe876e6ecb99caa461466510792cd1b7a8e96fb) by @sonofmagic

- 🐛 **修复 `injectRequestGlobals` 场景下 `axios` fetch adapter 的运行时注入，构建产物会自动为 axios chunk 补齐 `Request`、`Response`、`fetch` 所需环境，不再需要业务代码手动修改 `axios.defaults.adapter` 或 `axios.defaults.env`。** [`f652edb`](https://github.com/weapp-vite/weapp-vite/commit/f652edb5ba6c90e1e8c477af69300929d38c4010) by @sonofmagic

- 🐛 **为 Vue 模板编译新增 HTML 标签到 WXML 内置标签的映射能力：`.vue` 模板中的常见 HTML 标签现在会默认转换为对应的小程序标签，并支持通过 `vue.template.htmlTagToWxml` 自定义或关闭映射表。与此同时，`wevu` 的内置标签类型也补齐了这些 HTML 风格别名，避免在编辑器中为 `div`、`span`、`img`、`a` 等标签报出 `IntrinsicElements` 缺失错误，减少从 Web/Vue 项目迁移到 weapp-vite / wevu 时的模板改造成本。** [`87fcdd7`](https://github.com/weapp-vite/weapp-vite/commit/87fcdd78615b1d9b1ecdecda4946af4b75193bdd) by @sonofmagic

- 🐛 **修复小程序 npm 显式分类链路中的旧语义残留：miniprogram 构建的 external 判定与产物中的 npm 路径重写，统一改为基于 `npm.strategy = 'explicit'` 下的真实 npm 构建候选集，而不是继续把根 `dependencies` 当作默认运行时 npm 依赖。这样普通依赖无论写在 `dependencies` 还是 `devDependencies`，默认都会继续走 Vite 内联；只有小程序包或显式 `include` 的依赖才会进入 npm 构建与路径改写流程，同时 `legacy` 模式仍保持兼容。** [`5995b36`](https://github.com/weapp-vite/weapp-vite/commit/5995b367b647fc002c523168f3b1eba5e6aa8c0a) by @sonofmagic

- 🐛 **修复 `npm.strategy = 'explicit'` 模式下普通依赖仍被错误 external 到小程序运行时的问题，让 `dayjs` 这类普通 npm 包默认继续交给 Vite 内联打包。同时补齐共享 chunk 复制后的跨分包依赖本地化，避免复制产物继续引用其他分包 `common.js`，并去掉 wevu 路由示例中的重复路由注册 warning。** [`02992ca`](https://github.com/weapp-vite/weapp-vite/commit/02992cac683c814c10ec65c2d493ead64f61a058) by @sonofmagic

- 🐛 **修复纯原生小程序入口对 request globals 的局部绑定注入，确保 `app` 入口与原生页面一样能稳定拿到 `fetch`、`URL`、`XMLHttpRequest`、`WebSocket` 等能力，并补充纯原生 `axios`、`graphql-request`、`socket.io-client` 真实请求 e2e 示例。** [`c2cba40`](https://github.com/weapp-vite/weapp-vite/commit/c2cba403e799007cc6e18bea838bcc045cc01f41) by @sonofmagic

- 🐛 **压缩内联事件编译产物中的 dataset 属性名与 inline id：将 `data-wv-inline-id-*` / `data-wv-handler-*` / `data-wv-event-detail-*` 分别缩短为 `data-wi-*` / `data-wh-*` / `data-wd-*`，并把 `__wv_inline_*` 形式的内联表达式 id 缩短为更短的稳定 id。运行时同步支持新旧 dataset key 的兼容读取，以减少大型小程序项目的 WXML 包体积，同时避免历史产物在升级后直接失效。** [#442](https://github.com/weapp-vite/weapp-vite/pull/442) by @sonofmagic

- 🐛 **收紧原生 WXML 中 `import.meta` 的替换边界：仅保留 `import.meta.env.xxx`、`import.meta.url` 与 `import.meta.dirname` 这类标量值替换，不再支持 `import.meta.env` 或裸 `import.meta` 的对象级替换，避免为低收益场景引入额外注入链路与不稳定产物。** [`48c0ba1`](https://github.com/weapp-vite/weapp-vite/commit/48c0ba1e4393155f184a3c245aec9e070e0c9400) by @sonofmagic

- 🐛 **修复原生 WXML 中 `import.meta.url`、`import.meta.dirname` 与 `import.meta.env` 替换到属性插值时的生成规则：字符串值继续输出为带引号的字符串字面量；对象、数组、布尔值等完整 mustache 表达式现在统一输出为 `{{ { ... } }}` / `{{ true }}` 这类合法字面量形式，避免生成 `{{{` / `}}}` 或未转义引号后在微信开发者工具中编译失败。** [#442](https://github.com/weapp-vite/weapp-vite/pull/442) by @sonofmagic

- 🐛 **新增 `app.prelude` 约定文件支持，并提供 `weapp.appPrelude` 配置项。默认 `mode: 'inline'` 会把 `src/app.prelude.ts` 等脚本内联注入到每个 JS chunk 最前面执行；也支持 `mode: 'entry'` 只注入到 `app/page/component` 入口 chunk，用于在执行时机与产物体积之间做取舍。** [#437](https://github.com/weapp-vite/weapp-vite/pull/437) by @sonofmagic
- 📦 Updated 4 dependencies [`87fcdd7`](https://github.com/weapp-vite/weapp-vite/commit/87fcdd78615b1d9b1ecdecda4946af4b75193bdd)
  <details><summary>Details</summary>

  `wevu@6.15.0`, `rolldown-require@2.0.13`, `@weapp-vite/web@1.3.13`, `@weapp-vite/ast@6.15.0`

  </details>

## 6.14.3

### Patch Changes

- 🐛 **优化 `weapp-vite dev -o` / `weapp-vite open` 在目标项目已被微信开发者工具打开时的交互提示。现在会明确提示可按 `r` 关闭当前已打开项目并重新拉起，避免只能被动跳过重复打开；同时修复登录失效重试流程对按键结果判断不准确的问题，确保取消或超时不会被误判为继续重试。** [`b5aaabc`](https://github.com/weapp-vite/weapp-vite/commit/b5aaabc93a592eec4776a8510375b94c01c7ecca) by @sonofmagic

- 🐛 **修复未显式配置 `autoImportComponents` 的 wevu 项目默认不会生成 `.weapp-vite/components.d.ts`、`typed-components.d.ts` 与 `mini-program.html-data.json` 的问题。现在 wevu 应用在默认配置下也会自动产出组件类型支持文件，补齐 Vue SFC 全局组件的模板智能提示基础能力。** [`2117be3`](https://github.com/weapp-vite/weapp-vite/commit/2117be3768a4762a543bd3114fce3eb73e2d73a1) by @sonofmagic

- 🐛 **修复 `wxml` 中 `import.meta.env` 字符串替换的引号生成策略。现在会根据属性外层引号自动选择相反的内层引号，避免在 `src="{{...}}"` 等场景下产出重复双引号导致模板语法报错，同时保留对象字面量等非字符串替换值的原有行为。** [`98d16f8`](https://github.com/weapp-vite/weapp-vite/commit/98d16f8a88bf718566faa4d5e621832333e6be0e) by @sonofmagic
- 📦 Updated 5 dependencies [`b9a3e5b`](https://github.com/weapp-vite/weapp-vite/commit/b9a3e5b8fc6259ae5d77eba359aca3632d083b75)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.14.3`, `@weapp-vite/mcp@1.2.1`, `@weapp-vite/web@1.3.12`, `@wevu/web-apis@1.2.2`, `wevu@6.14.3`

  </details>

## 6.14.2

### Patch Changes

- 🐛 **修复 `autoImportComponents.globs = []` 会被默认扫描规则覆盖的问题。现在可以只保留 `autoImportComponents.resolvers`，同时通过手写 `import XXX from 'xxx.vue'` 明确控制组件导入，不再强制启用基于 `components/**` 的自动扫描。** [`5ff2517`](https://github.com/weapp-vite/weapp-vite/commit/5ff25172a4040f05d75c2f294ed083b05d1fb190) by @sonofmagic

- 🐛 **修复原生小程序 `autoImportComponents` 遇到与微信内置组件同名的本地组件时缺少明确反馈的问题。现在像 `list-view` 这类与宿主内置标签重名的组件，会在扫描阶段输出明确 warning；自动导入仍会优先使用本地组件，同时提示用户该命名会遮蔽同名内置组件，并建议参考微信官方组件文档重新命名。** [#430](https://github.com/weapp-vite/weapp-vite/pull/430) by @sonofmagic

- 🐛 **优化 auto-import 在大量组件场景下的解析与支持文件同步性能。为内置 resolver 增加静态组件索引命中，减少重复的运行时 resolver 扫描；同时在 support files 与 manifest 内容未变化时跳过版本递增、重复写盘和联动输出重建，降低大项目中的构建与补全生成开销。** [#433](https://github.com/weapp-vite/weapp-vite/pull/433) by @sonofmagic

- 🐛 **修复手动调用 `installRequestGlobals()` / `installAbortGlobals()` 时的请求全局兼容链路。现在 `weapp-vite` 会为这类显式安装场景补充被动本地绑定，`@wevu/web-apis` 也会同步更新内部实际全局映射，使同模块里的 `fetch`、`URL`、`AbortController` 等自由变量在小程序产物中能够正确读取到已安装的 polyfill，而不会再出现手动安装后仍为 `undefined` 的情况。** [`feb5eaf`](https://github.com/weapp-vite/weapp-vite/commit/feb5eaf2dbbb232359b59fb4625bf626e047e415) by @sonofmagic

- 🐛 **修复 `weapp-vite dev` 里按 `s` 默认截图仍写入 `.tmp` 的路径约定不一致问题；现在会统一保存到项目根目录的 `.weapp-vite/dev-screenshots`，与仓库已有的本地支持文件和内部缓存目录保持一致。** [#433](https://github.com/weapp-vite/weapp-vite/pull/433) by @sonofmagic

- 🐛 **修复小程序运行时中 `socket.io-client` 的 `polling` 与 `websocket` 两种传输模式兼容性。现在构建产物会提前把请求相关全局对象的惰性占位符暴露到 `globalThis`，并在真实运行时安装阶段正确替换这些占位符，避免第三方库在模块初始化阶段读取 `WebSocket` 等全局对象时失效或形成递归调用。** [`d89b50b`](https://github.com/weapp-vite/weapp-vite/commit/d89b50b573e461b91bf92e6febd279b72da95fed) by @sonofmagic

- 🐛 **修复小程序产物里 `import.meta` 相关静态值没有被展开的问题。现在原生 `.wxml` 模板与源码脚本中的 `import.meta.env`、`import.meta.url`、`import.meta.dirname`，以及裸 `import.meta`，都会在输出阶段按当前模块的静态上下文展开，避免把这些表达式原样透传到最终产物。** [#432](https://github.com/weapp-vite/weapp-vite/pull/432) by @sonofmagic

- 🐛 **修复生产构建默认生成 `.weapp-vite` 自动导入支持文件带来的额外开销；现在 `build` 默认跳过这些内部产物，仅在显式配置输出路径时继续生成。** [#430](https://github.com/weapp-vite/weapp-vite/pull/430) by @sonofmagic

- 🐛 **默认将 wevu 配置缓存写入项目内的 `.weapp-vite/wevu-config`，并同步忽略该内部目录，避免临时文件再次参与监听、路由扫描与源码排除逻辑。** [#430](https://github.com/weapp-vite/weapp-vite/pull/430) by @sonofmagic

- 🐛 **修复开发态 watch 在编辑器 rename-save/原子保存场景下把短暂的 `delete` 事件当成真实删除处理的问题。现在同路径文件在短时间内重新出现时会按 `update` 归一化处理，避免热更新基于暂时缺失或半写入的源码生成不完整的页面 chunk / `common.js`，从而减少原生小程序保存后偶发丢代码与共享导出错位。** [#428](https://github.com/weapp-vite/weapp-vite/pull/428) by @sonofmagic

- 🐛 **修复两处 CI 回归相关问题：一是同步 `github-issues` 中 request globals 构建产物断言到新的被动绑定注入形式；二是移除 `auto-routes` 生成类型里分包项 `root/pages` 的 `readonly` 限制，避免 `routes.subPackages` 直接传给 `defineAppJson()` 时在 `vue-tsc` 下出现类型不兼容。** [#430](https://github.com/weapp-vite/weapp-vite/pull/430) by @sonofmagic

- 🐛 **修复独立分包构建时 `import.meta.env` 分包内联定义未正确参与静态替换的问题，避免子包页面产物把预期常量编译成 `undefined`。同时修正相关 fixture 测试工程的工作区包链接方式，确保 `pnpm test` 可以稳定加载 `weapp-vite` 配置并通过回归测试。** [#433](https://github.com/weapp-vite/weapp-vite/pull/433) by @sonofmagic
- 📦 **Dependencies** [`a7f2fa2`](https://github.com/weapp-vite/weapp-vite/commit/a7f2fa290ae48aa4719be64fd6b07c99e87795cb)
  → `wevu@6.14.2`, `@wevu/web-apis@1.2.1`, `@weapp-vite/ast@6.14.2`

## 6.14.1

### Patch Changes

- 🐛 **修复 `weapp-vite` 在开发模式热更新时重复 emit 资源的问题，避免模板项目在修改 `.wxml` 等文件后出现大量 `[FILE_NAME_CONFLICT]` warning，并同步更新 `create-weapp-vite` 的版本联动发布。** [#417](https://github.com/weapp-vite/weapp-vite/pull/417) by @sonofmagic

- 🐛 **修复 `weapp-vite` 对 `src/assets` 下已被 `import` 等模块链路处理的图片重复执行静态资源扫描复制的问题，避免同一张图片同时输出原路径文件和哈希文件，并同步更新 `create-weapp-vite` 的版本联动发布。** [`5bfe9fb`](https://github.com/weapp-vite/weapp-vite/commit/5bfe9fb0096b94cd59a62e0be795ba95ebbe3308) by @sonofmagic

- 🐛 **修复原生 WXML 模板通过 `<import>` 与 `<include>` 引入共享 template 时的自动组件导入行为。现在自动导入会基于模板依赖闭包聚合组件标签，并在共享 template 变更时按引用链增量失效缓存，避免遗漏 `usingComponents` 注册且保持较高性能。** [#414](https://github.com/weapp-vite/weapp-vite/pull/414) by @sonofmagic

- 🐛 **为 `weapp-vite` MCP 增加面向 Codex、Claude Code 与 Cursor 的接入引导能力，支持通过 `wv mcp init`、`wv mcp print`、`wv mcp doctor` 预览、写入和检查客户端配置；同时在 dev/MCP HTTP 服务启动后直接输出可执行的接入命令，降低首次使用门槛。** [#416](https://github.com/weapp-vite/weapp-vite/pull/416) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在开发模式下处理 `.html` 模板热更新时未正确标记入口失效的问题，避免页面与 layout 的模板修改漏掉重编译，并保持 `#415` 的 `FILE_NAME_CONFLICT` 根因修复在更多 HMR 场景下稳定生效。** [#417](https://github.com/weapp-vite/weapp-vite/pull/417) by @sonofmagic

- 🐛 **为 `weapp-vite` 的 request globals 自动注入链路补充 `WebSocket` 支持，并将 `socket.io-client` / `engine.io-client` 纳入默认依赖检测。现在小程序项目在依赖这些实时通信库时，构建产物会自动注入并绑定 `WebSocket`，降低 `socket.io-client` 在 shared chunk 与页面初始化阶段因缺失全局对象而启动失败的概率。** [#422](https://github.com/weapp-vite/weapp-vite/pull/422) by @sonofmagic

- 🐛 **同步升级构建链路与模板目录中的部分依赖版本，包括 `rolldown`、`vite`、`rolldown-plugin-dts`、`@inquirer/prompts` 及相关 lint 配置，并更新 `create-weapp-vite` 内置模板 catalog 的对应版本映射。** [`8bb15f2`](https://github.com/weapp-vite/weapp-vite/commit/8bb15f2f5db775bb2cec4b1d90e6c6ac746e50aa) by @sonofmagic
- 📦 Updated 4 dependencies [`bde6c23`](https://github.com/weapp-vite/weapp-vite/commit/bde6c239f5a31980a6db1b1500cd257ded6bba4c)
  <details><summary>Details</summary>

  `@wevu/web-apis@1.2.0`, `wevu@6.14.1`, `weapp-ide-cli@5.2.2`, `@weapp-vite/ast@6.14.1`

  </details>

## 6.14.0

### Minor Changes

- ✨ **为 `weapp-vite dev` 增加终端快捷键能力，开发态启动后会在命令行里提示可用热键。现在支持按 `s` 直接截取当前小程序页面截图并保存到本地 `.tmp/weapp-vite-dev-screenshots` 目录，同时输出执行日志与结果路径；也支持按 `m` 开关开发态内置的 MCP `streamable-http` 服务，让调试阶段可以在同一终端里直接控制 MCP 会话，而不再依赖命令执行前的自动后台启动。** [`2544e7a`](https://github.com/weapp-vite/weapp-vite/commit/2544e7a097226a80632cc78714690d3e4dd68b56) by @sonofmagic

### Patch Changes

- 🐛 **修复 `wv dev` 在未启用 UI 分析面板时提前结束命令主流程的问题。此前开发态热键会话会在首屏提示后立即被关闭，只剩下构建 watcher 持续运行，导致 `h`、`q` 等快捷键看起来存在但实际无效。现在 `serve` 会持续等待退出信号，并在退出时再统一清理热键与 watcher。** [`731109e`](https://github.com/weapp-vite/weapp-vite/commit/731109e6ee2d8fc6875daba1b3859cece7d37c4f) by @sonofmagic

- 🐛 **优化 `weapp-vite dev` 的开发态终端样式，使热键区域更接近交互式工具的分层布局。默认提示现在会展示 `DEV` 会话头、当前状态、MCP 状态与最近操作；按 `h` 时则输出完整的 `Dev Usage` 命令面板，提升开发态终端可读性与一致性。** [`48ebe1f`](https://github.com/weapp-vite/weapp-vite/commit/48ebe1f76dcdbe6855d28d60a6edd4c52f6ccdb0) by @sonofmagic

- 🐛 **修复 dev 模式下自动导入新增 Vue 组件时的入口解析兜底逻辑。当解析器暂时无法返回新建组件的 resolved id，但组件文件已经实际落盘时，`weapp-vite` 现在会回退到该绝对路径继续发射组件产物，避免 `usingComponents` 已更新但组件 `wxml/json` 迟迟不生成，提升 macOS 等环境下新增 SFC 的热更新稳定性。** [#412](https://github.com/weapp-vite/weapp-vite/pull/412) by @sonofmagic

- 🐛 **修复 `weapp-vite dev` 开发态热键面板的多个可用性问题：热键监听改为更稳的终端输入数据流处理，解决 `h`、`s` 等单键在部分环境下无响应的问题；面板会避免重复输出相同内容；同时会话头中的版本号改为真实包版本，避免显示 `__VERSION__` 占位值。** [`9fc295e`](https://github.com/weapp-vite/weapp-vite/commit/9fc295ed7fe15a54b04426e280c3798f69b89d24) by @sonofmagic

- 🐛 **修复 `wv dev` 开发快捷键在部分终端与 `pnpm` TTY 代理场景下按键无响应的问题。现在会同时监听 `keypress` 与原始 `data` 输入，并对同一按键的重复事件做最小范围去重，使 `h`、`s`、`m`、`q` 及 `Ctrl+C` / `Ctrl+Z` 在更多终端环境下都能稳定生效。** [`03d83b6`](https://github.com/weapp-vite/weapp-vite/commit/03d83b6a5570bc5769af990c3b20bb206dbada42) by @sonofmagic

- 🐛 **修复 `weapp-vite dev` 交互热键模式对终端默认控制的兼容性，在接管 TTY 后支持 `Ctrl+Z` 暂时挂起当前进程并恢复终端控制，且在前台恢复后重新启用快捷键提示，避免 dev 模式吞掉常见的 shell 挂起行为。** [`746d24f`](https://github.com/weapp-vite/weapp-vite/commit/746d24ff422b2333c17a2118ad18423ff5f1b5fa) by @sonofmagic

- 🐛 **继续优化 `weapp-vite dev` 的开发态终端布局。默认热键提示现在会显示更接近交互式工具的 footer 结构，例如 `READY  waiting for actions...` 与 `press h to show help, press q to quit`，使开发态会话的状态感与操作提示更清晰。** [`3f18483`](https://github.com/weapp-vite/weapp-vite/commit/3f18483b5d4f4742c5bca97a55afebf021669ce2) by @sonofmagic

- 🐛 **修复 `weapp-vite dev` 在初次构建完成后开发态快捷键可能失效的问题。现在会在开发服务就绪时重新接管终端输入，恢复 `h` 帮助、`s` 截图、`m` 开关 MCP 与 `q` 退出等热键响应，避免构建过程临时改写终端状态后导致快捷键无效。** [`6390416`](https://github.com/weapp-vite/weapp-vite/commit/6390416696ff2767dc462bfc40fa4946fd4d9b99) by @sonofmagic

- 🐛 **继续修复 `weapp-vite dev` 热键终端体验问题。现在按 `h` 展开的帮助面板会更短，不再重复输出整块状态头；重复按 `h` 也会重新打印帮助；同时在打印帮助或状态后会再次确认终端处于可交互状态，减少单键输入被直接回显到终端、后续热键失效的问题。** [`3bac0fd`](https://github.com/weapp-vite/weapp-vite/commit/3bac0fd075bef5ebd23d1a6977c9427387b37d1a) by @sonofmagic

- 🐛 **修复 `wv open` 在同一小程序项目已经由微信开发者工具打开时仍重复关闭并重新打开窗口的问题。现在会优先复用当前可连接的项目会话，仅输出提示并跳过重复打开，避免打断正在进行的开发调试流程。** [`6a95296`](https://github.com/weapp-vite/weapp-vite/commit/6a952962698030dfda7c80c6b6c14bd2c0aef4c4) by @sonofmagic

- 🐛 **在 `weapp-ide-cli` 底层新增按 `projectPath` 复用的共享 automator 会话能力，并将 `weapp-vite dev` 的截图热键切换为通过该共享会话执行。这样后续更多 DevTools 操作都可以基于底层统一的会话复用机制扩展，而不是继续在上层命令里各自维护连接状态。** [`257b037`](https://github.com/weapp-vite/weapp-vite/commit/257b0372857734a2ae5180862ab0a33aef974e4b) by @sonofmagic

- 🐛 **调整 `weapp-vite dev` 的开发态热键提示输出顺序。现在启动时会先输出开发服务就绪、IDE 导入说明等提示，再显示 `按 h 查看帮助` 等交互热键信息，让终端文案顺序更符合“服务提示在前、快捷操作提示在后”的阅读习惯。** [`d876d0e`](https://github.com/weapp-vite/weapp-vite/commit/d876d0ed8b8057df06746c47f638ca6ca256057a) by @sonofmagic

- 🐛 **修复 `weapp-vite dev -o` 开发态截图热键每次都重新连接 DevTools 的问题。现在开发态会优先复用已建立的 automator 会话来执行截图，并默认生成整页长截图，减少重复连接导致的超时与卡顿；底层 `weapp-ide-cli` 截图命令也新增了复用现有 `miniProgram` 会话的能力。** [`2e1f557`](https://github.com/weapp-vite/weapp-vite/commit/2e1f557e2d09027116d807ad50f68e213f85fb87) by @sonofmagic

- 🐛 **将 `weapp-vite dev` 开发态热键面板中的英文提示统一调整为中文表达，同时保留终端布局层次。默认 footer、帮助分组标题与交互提示现在都以中文输出，避免 CLI 中英文混用。** [`fe091dd`](https://github.com/weapp-vite/weapp-vite/commit/fe091dd4c2a3d4497a562f51d205642c8d682e08) by @sonofmagic

- 🐛 **优化 `weapp-vite dev` 的热键帮助面板分组结构。按 `h` 展开的完整帮助现在使用更接近交互式工具的 `Watch Usage`、`Process`、`Help` 分组展示方式，让命令分类更清晰，终端样式更统一。** [`d143314`](https://github.com/weapp-vite/weapp-vite/commit/d143314edbbf3577fb770a740cb0687e01238075) by @sonofmagic

- 🐛 **修复 `weapp-vite dev -o` 在打开 IDE 后开发态快捷键可能失效的问题。现在会在 `open` 流程结束后重新接管终端输入，恢复 `h` 帮助、截图等热键提示与交互能力，避免终端被第三方打开流程临时改写后无法继续响应。** [`5a055bf`](https://github.com/weapp-vite/weapp-vite/commit/5a055bf7197bb9800831aeb38f151d07bda071e4) by @sonofmagic

- 🐛 **修复小程序截图链路在微信开发者工具无响应或自动化会话异常时的诊断行为，并为 `weapp-vite screenshot` / `wv screenshot` / `weapp-ide-cli screenshot` 新增 `--full-page` 整页长截图能力。现在截图命令会正确等待异步命令完成；当 DevTools websocket 连接失败、截图请求长时间不返回，或清理会话时 `App.exit` / `Tool.close` 无响应时，会显式抛出可排查的错误提示，而不再静默退出或表现为“成功但没有产物”；同时 `--page pages/...` 这类常见写法也会自动归一化为小程序路由所需的前导 `/`。** [`2a5882b`](https://github.com/weapp-vite/weapp-vite/commit/2a5882b016a6018ae5e5e73d48db11a3e0456676) by @sonofmagic

- 🐛 **继续优化 `weapp-vite dev` 的热键终端体验。默认提示现在简化为单行“开发快捷键已就绪”提示，不再重复输出状态块；同时新增对全角字母热键的兼容处理，在中文输入法参与时也能更稳地识别 `ｈ`、`ｓ` 等输入；按 `h` 展开的帮助会保留短版命令面板，减少终端刷屏。** [`709544a`](https://github.com/weapp-vite/weapp-vite/commit/709544a817b4eea2e402bc2d561cfa42aa651b84) by @sonofmagic
- 📦 Updated 6 dependencies [`f112199`](https://github.com/weapp-vite/weapp-vite/commit/f1121993ab02ed64862a43328ee1997c7d391ec5)
  <details><summary>Details</summary>

  `wevu@6.14.0`, `@wevu/api@0.2.3`, `@weapp-vite/miniprogram-automator@1.0.2`, `weapp-ide-cli@5.2.1`, `@wevu/web-apis@1.1.1`, `@weapp-vite/ast@6.14.0`

  </details>

## 6.13.4

### Patch Changes

- 🐛 **增强 `weapp-vite` 打开微信开发者工具项目时的默认行为：对微信小程序平台的 `open` / `dev -o` / `build -o` / `ide logs --open` 默认透传 `--trust-project`，减少每次打开新项目时都要手动确认“信任代码”的重复操作。同时保留 `--no-trust-project` 作为显式回退开关，便于在需要时关闭该默认行为。** [`d4e7992`](https://github.com/weapp-vite/weapp-vite/commit/d4e7992df32220bd1d723a7fa03aaee5a81dc0d3) by @sonofmagic

- 🐛 **修复原生 layout 模板引入共享 `template`、`include` 与 `wxs`/`sjs` 文件时的热更新传播。现在当 layout 自身或其依赖的共享模板脚本模块保存后，所有使用该 layout 的原生页面都能正确重新生成，并覆盖真实 IDE 运行态下的回归场景。** [`0d5ac7d`](https://github.com/weapp-vite/weapp-vite/commit/0d5ac7d0bb94173c4f9326389ec5d9316ecebbd8) by @sonofmagic

- 🐛 **修复 Windows 环境下的路径分隔符兼容问题。现在 `create-weapp-vite` 的模板文件校验会统一使用 POSIX 相对路径，`weapp-vite` 在分包 `miniprogram_npm` 复制阶段也会正确处理 Windows 原生路径，避免出现 CI 断言误报以及分包 npm 产物缺失的问题。** [`5bfa92e`](https://github.com/weapp-vite/weapp-vite/commit/5bfa92e52936b559deb7388cfc4db7100fc958a8) by @sonofmagic

- 🐛 **修复小程序独立模板与脚本模块文件的热更新依赖传播。现在当被多个 WXML 或 Vue 页面通过 `import`、`include`、`wxs` 等方式引用的共享 `.wxml`、`.html`、`.wxs`、`.sjs` 文件发生保存时，所有引用方都会被正确标记并重新生成，避免共享模板持续演进后热更新失效。** [`2d6aa2d`](https://github.com/weapp-vite/weapp-vite/commit/2d6aa2dc4743980c6d51e4d1bbb9a17935125095) by @sonofmagic

- 🐛 **将多个源码包中直接使用的 `fs-extra` 调用统一迁移到 `@weapp-core/shared` 提供的原生 `node:fs` / `node:fs/promises` 兼容层，减少重复文件系统封装，并清理相关直接依赖与测试 mock。** [`09b2383`](https://github.com/weapp-vite/weapp-vite/commit/09b2383906143adebb7717d59fe274d34a7b9a97) by @sonofmagic

- 🐛 **增强 weapp-vite 的 AI 亲和性：为 MCP 新增显式的截图与截图对比工具，补充随包文档和网站中的 AI 意图映射说明，并让 create-weapp-vite 生成的项目级 AGENTS 指引默认把截图与截图对比请求路由到 weapp-vite 的原生命令能力。** [`933826c`](https://github.com/weapp-vite/weapp-vite/commit/933826cbd52e0de267069c4b67d0e6b8a669afdb) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在处理 `<wxs src="./foo.wxs.ts">` 等脚本模块依赖时，会把 `.wxs/.sjs` 文件错误加入模板发射队列的问题。现在构建产物不再生成内容为脚本却后缀为 `.wxml` 的异常文件，例如 `index.wxs.wxml`、`bbc.wxml`、`esm.wxml`。** [`0ee43e5`](https://github.com/weapp-vite/weapp-vite/commit/0ee43e526ac13ce6bae494b13fb14b4edd70b847) by @sonofmagic

- 🐛 **整合公开 AI skills，收敛为更稳定的主技能集合，并同步更新触发映射、脚手架 AI 指引与网站技能说明。** [`9ea287d`](https://github.com/weapp-vite/weapp-vite/commit/9ea287d821a5983e746d302898e8b3a0335736e6) by @sonofmagic

- 🐛 **修复 `weapp-vite` CLI 在 `dev` 与 `build` 初始阶段未在终端输出构建耗时的问题。现在小程序首次构建、生产构建，以及 Web 构建或开发服务启动完成后，都会直接打印毫秒级耗时，便于在不启用 analyze UI 的情况下快速判断启动与构建性能。** [`edca3ee`](https://github.com/weapp-vite/weapp-vite/commit/edca3eec78db7967f79ef6c29729ee094d8023a0) by @sonofmagic
- 📦 Updated 7 dependencies [`d43b232`](https://github.com/weapp-vite/weapp-vite/commit/d43b2320b0cb38b69d8993d00d41930eb65d0fbc)
  <details><summary>Details</summary>

  `weapp-ide-cli@5.2.0`, `@weapp-core/init@6.0.6`, `@weapp-core/shared@3.0.3`, `@weapp-vite/web@1.3.11`, `@weapp-vite/mcp@1.2.0`, `wevu@6.13.4`, `@weapp-vite/ast@6.13.4`

  </details>

## 6.13.3

### Patch Changes

- 🐛 **修复 `autoImportComponents` 使用对象配置时未自动继承支持文件默认输出的问题。现在像 `VantResolver()` 这类 resolver 场景，即使只配置 `resolvers`，也会默认生成 `.weapp-vite/typed-components.d.ts`、`components.d.ts` 与 `mini-program.html-data.json`，补齐模板项目中的组件智能提示与类型声明。** [`7c361a4`](https://github.com/weapp-vite/weapp-vite/commit/7c361a45a72b1e096001a4fca05ae591e6aea3d8) by @sonofmagic

- 🐛 **增强 `autoImportComponents` 的 resolver 支持文件生成策略。现在 resolver 可以声明 `.weapp-vite` 支持文件采用“按需”还是“全量”收集；内置第三方 resolver 默认会在 `prepare` / 支持文件同步阶段为其静态组件全集生成 `auto-import-components.json`、`typed-components.d.ts`、`components.d.ts` 与 `mini-program.html-data.json`，从而补齐未在模板中直接使用的组件智能提示，同时保持运行时自动导入仍按实际命中工作。** [`74bb317`](https://github.com/weapp-vite/weapp-vite/commit/74bb31722ccbc14c89f355495d7302d06e43bdb2) by @sonofmagic
- 📦 **Dependencies** [`0f5af43`](https://github.com/weapp-vite/weapp-vite/commit/0f5af43b2a699c341a47236ee6d7f3303298bf1f)
  → `wevu@6.13.3`, `@weapp-vite/ast@6.13.3`

## 6.13.2

### Patch Changes

- 🐛 **修复 `autoRoutes` 在无 `pages/` 目录的分包根目录下误把共享脚本模块识别为页面的问题。现在像 `subpackages/item/issue-340-shared.ts` 这类仅供其他页面复用的裸脚本文件，不会再被写入 `dist/app.json` 或自动路由类型定义，从而避免 `pnpm dev:open` / 首次编译时微信开发者工具因为找不到对应 `.wxml` 页面文件而报错。** [#402](https://github.com/weapp-vite/weapp-vite/pull/402) by @sonofmagic

- 🐛 **修复 `autoImportComponents` 在搭配 `VantResolver` 等大型 resolver 时默认全量产出 resolver 组件支持文件的问题。现在仅会为模板里实际命中的 resolver 组件生成 manifest、typed components 与 Vue 编辑器声明，同时 `prepare`/支持文件同步阶段也会扫描 `.vue`、`.wxml` 模板以补齐真实使用到的组件，减少大型组件库带来的编译与支持文件生成开销。** [#401](https://github.com/weapp-vite/weapp-vite/pull/401) by @sonofmagic

- 🐛 **修复 `weapp-vite --ui` / `weapp-vite build --ui` / `weapp-vite dev --ui` 在消费端项目中优先启动 `@weapp-vite/dashboard` 源码工程的问题。现在 UI 模式统一服务 dashboard 已编译的 `dist` 静态资源，避免用户项目里的 Tailwind / PostCSS 配置继续参与 dashboard 样式编译，从而消除与 Tailwind 3、Tailwind 4 或自定义 PostCSS 流水线的冲突。** [`23230bd`](https://github.com/weapp-vite/weapp-vite/commit/23230bdd26888ecc6c854b84c2af2448f2c9142c) by @sonofmagic
- 📦 **Dependencies** [`48695e3`](https://github.com/weapp-vite/weapp-vite/commit/48695e342bcf0959b20ccb58636ac125ca09f2b5)
  → `wevu@6.13.2`, `@weapp-vite/ast@6.13.2`

## 6.13.1

### Patch Changes

- 🐛 **同步升级 workspace catalog 与 `create-weapp-vite` 模板 catalog 中的 Vue 相关依赖版本，统一到 `3.5.32`，并刷新 `@types/node`、`@tanstack/vue-query` 及锁文件，确保工作区内发布包、示例应用与脚手架生成结果使用一致的依赖基线。** [`d2ea11e`](https://github.com/weapp-vite/weapp-vite/commit/d2ea11efc6b2248a9a5ee6e5e692646c0562a211) by @sonofmagic

- 🐛 **修复 `wevu`、`wevu/*` 与 `vue-demi` 在工作区构建中的默认别名解析，避免因包入口解析失败导致 `pnpm build` 在 `weapp-vite` 相关 e2e 应用构建阶段报错。** [`9244f1a`](https://github.com/weapp-vite/weapp-vite/commit/9244f1a8017aa12545d189cbaaa74924c8ba9410) by @sonofmagic

- 🐛 **修复 request globals 在小程序运行时里遇到残缺构造器时的注入与绑定链路，确保 `axios`、`graphql-request` 等依赖 `URL`、`XMLHttpRequest` 的请求库在 WeChat DevTools 真实环境下可以正常工作，并补充对应的运行时与 IDE 回归测试。** [#394](https://github.com/weapp-vite/weapp-vite/pull/394) by @sonofmagic

- 🐛 **修复原生 `Page()` 通过 `weapp-vite/runtime` 调用 `setPageLayout()` 时的运行时导出链路，避免仅为原生 layout 切换而额外命中 `wevu` 的 page-layout 运行时代码；同时补充 `github-issues` 的 issue #389 复现页与定向回归测试。** [`b9322fb`](https://github.com/weapp-vite/weapp-vite/commit/b9322fb99c7d7ff3a00060867b7ae076390b8782) by @sonofmagic

- 🐛 **修复开发态 watch 场景下主包多个入口共享模块的增量重建回归。现在当直接编辑其中一个共享入口时，`weapp-vite` 会同步发射同一 shared chunk 的其他 importer，避免原本应继续落在 `common.js` 的共享代码被错误内联进当前页面；同时补充 `github-issues` 的 issue #391 复现页与定向 watch 回归测试。** [#396](https://github.com/weapp-vite/weapp-vite/pull/396) by @sonofmagic

- 🐛 **修复 `chunks.sharedMode: 'path'` 命中 npm devDependency 共享模块时会把 chunk 输出到 `dist/node_modules/**`的问题。现在 path 模式会把`node_modules`依赖改写为包相对路径（例如`debounce/index.js`），同时补充 `github-issues` 的 issue #393 复现页与构建回归测试。\*\* [#395](https://github.com/weapp-vite/weapp-vite/pull/395) by @sonofmagic

- 🐛 **修复开发态 HMR 在页面编辑后可能遗漏 layout 和组件 shared chunk importer 的增量重建问题。现在当页面改动触发共享 chunk 重新生成时，`weapp-vite` 会一并重新发射同一 shared chunk 的 layout/component importer，避免 `onMounted` 等共享导出别名变化后仍被旧组件 chunk 继续引用，导致热更新后页面在 attached 阶段崩溃；同时补充 `github-issues` 的 issue #398 最小复现页与定向 watch 回归测试。** [#399](https://github.com/weapp-vite/weapp-vite/pull/399) by @sonofmagic
- 📦 **Dependencies** [`d2ea11e`](https://github.com/weapp-vite/weapp-vite/commit/d2ea11efc6b2248a9a5ee6e5e692646c0562a211)
  → `wevu@6.13.1`, `weapp-ide-cli@5.1.5`, `@weapp-vite/ast@6.13.1`

## 6.13.0

### Minor Changes

- ✨ **新增 `@wevu/web-apis` 包，用于承载小程序运行时中的 Web API 垫片与全局注入能力。`weapp-vite` 现在直接复用该包提供 `weapp-vite/web-apis` 入口，后续可以在独立包中持续扩展 `fetch`、`URL`、`Blob`、`FormData` 以及更多 Web 对象的维护与注入逻辑。** [`1b5a4f8`](https://github.com/weapp-vite/weapp-vite/commit/1b5a4f81e4035d00ce430214b9365ea0a7c2de32) by @sonofmagic

### Patch Changes

- 🐛 **修复 `injectRequestGlobals` 在 `.vue` 入口上的脚本注入方式：当 SFC 同时存在 `<script setup>` 与普通 `<script>` 时，`weapp-vite` 现在会把请求全局安装代码注入到现有脚本块内部，而不是额外拼接新的 `<script>`，从而避免触发 Vue 的 `Single file component can contain only one <script> element` 解析错误。与此同时补充回归测试，并让 `request-clients-real` 的 `app.vue` 以双脚本形态稳定通过构建与 IDE runtime e2e。** [`7a42c5e`](https://github.com/weapp-vite/weapp-vite/commit/7a42c5edb01d6d305f4b97f7f840a6df73d50005) by @sonofmagic

- 🐛 **修复小程序产物对 `fetch`、`graphql-request`、`axios` 等请求库的编译期 request globals 注入，在公共 chunk 与页面 chunk 中同时补齐 `fetch`、`AbortController`、`XMLHttpRequest` 及相关 Web 构造器绑定，避免微信开发者工具中因缺失全局对象导致请求永久 pending 或运行时报错。** [`e54adcf`](https://github.com/weapp-vite/weapp-vite/commit/e54adcf44e7dd9cc5d1412eb1d27a2ecc6d0e68e) by @sonofmagic

- 🐛 **修复 `app.vue` 中 `defineAppSetup()` 需要手动从 `wevu` 导入的问题。现在 `defineAppSetup` 会像其他 SFC 宏一样自动注入运行时导入，并同步补齐全局类型声明与编译测试，允许在 `<script setup lang="ts">` 中直接编写 `defineAppSetup((app) => app.use(...))`。** [`0bfdded`](https://github.com/weapp-vite/weapp-vite/commit/0bfdded627071e594f6b37d84d2e2f84103c5642) by @sonofmagic

- 🐛 **修复 `weapp-vite` request globals 在小程序多作用域运行时下的第三方请求兼容：请求相关全局对象现在会同时注入到 `App` 与页面入口，并补齐 `graphql-request` 所需的 `URL` / `URLSearchParams` 能力，同时增强 `fetch` 兼容以支持 `axios` 的 fetch adapter 在 GET/HEAD 场景下正常工作。** [`d5d7323`](https://github.com/weapp-vite/weapp-vite/commit/d5d732388e7c163fd6e448458c960396e84ebfcc) by @sonofmagic

- 🐛 **修复原生小程序页面在默认 layout 已经生效的情况下再次调用 `setPageLayout('default')` 仍会触发额外 layout 状态更新的问题，避免页面内容区域被重复挂载并导致子组件 `attached` 生命周期执行两次。** [#387](https://github.com/weapp-vite/weapp-vite/pull/387) by @sonofmagic

- 🐛 **将 `weapp-vite` 内置的 web API 注入入口正式调整为 `weapp-vite/web-apis`，并移除旧的 `weapp-vite/requestGlobals` 子路径导出。** [`7d67f0a`](https://github.com/weapp-vite/weapp-vite/commit/7d67f0a1af4fc2899869e86ec574c7b9a03ca8c8) by @sonofmagic

- 🐛 **为 `weapp-vite` 增加请求相关全局对象自动注入能力：当项目检测到 `axios`、`graphql-request` 等依赖时，会在小程序入口按需补齐 `fetch`、`Headers`、`Request`、`Response`、`AbortController`、`AbortSignal` 与 `XMLHttpRequest`，同时支持通过 `weapp.injectRequestGlobals` 显式开启、关闭或裁剪注入目标。** [`98fa0dd`](https://github.com/weapp-vite/weapp-vite/commit/98fa0dddca9897337dcd9689fe6e2aa18d0e62cf) by @sonofmagic

- 🐛 **新增 `wevu/vue-demi` 兼容入口，并让 `weapp-vite` 默认将 `vue-demi` 解析到该入口，降低 `@tanstack/vue-query` 等 Vue 生态库在小程序项目中的接入成本。** [`7e5680e`](https://github.com/weapp-vite/weapp-vite/commit/7e5680e146ab3cd3df6262f87a23ace97415d8ad) by @sonofmagic

- 🐛 **修复小程序请求兼容主路径：优先通过 `weapp-vite` 编译期按需向入口产物注入 `AbortController` / `AbortSignal`，并把 `wevu` 中原本默认执行的 runtime 中止控制器安装降级为显式 fallback。同时让 `weapp-vite` 的 request globals runtime 直接桥接小程序原生 `request`，使 `fetch` / `XMLHttpRequest` 兼容不再依赖 `wevu/fetch` 才能工作。** [`d2f406f`](https://github.com/weapp-vite/weapp-vite/commit/d2f406f25e88b9e7f787452978ece1f5d99a597f) by @sonofmagic

- 🐛 **修复 `injectRequestGlobals` 在 Vue 页面入口上的缺口：当页面在 `entriesMap` 建立前先进入编译链路时，`weapp-vite` 现在会基于已加载入口补齐请求全局对象注入，并为 Vue SFC 入口生成可编译的本地绑定代码。同时避免在产物后处理阶段对已带本地绑定的 chunk 重复注入，保证 `axios`、`graphql-request`、`fetch` 与 `@tanstack/vue-query` 在小程序运行时的请求兼容链路稳定生效。** [`e27f11a`](https://github.com/weapp-vite/weapp-vite/commit/e27f11ac273431224581d55b2d8493ad5ce9cf50) by @sonofmagic

- 🐛 **调整 `weapp-vite` 的 Web API 注入子路径导出，统一使用 `weapp-vite/web-apis` 入口，避免运行时注入模块解析与命名长期分叉。** [`9209aa2`](https://github.com/weapp-vite/weapp-vite/commit/9209aa2701113bac4ef526d856b2b15426ba053f) by @sonofmagic

- 🐛 **修复 `weapp-vite mcp` 在普通安装项目中的路径解析问题。现在 MCP 服务会优先识别 monorepo 布局，在用户项目里则回退到 `node_modules` 下已安装的 `weapp-vite` / `wevu` / `@wevu/compiler` 包路径，不再错误假设存在 `packages/weapp-vite/package.json`。同时补充安装态 CLI 入口与本地随包文档的回归覆盖，避免 `npx weapp-vite mcp` 启动时因 `ENOENT` 直接失败。** [#386](https://github.com/weapp-vite/weapp-vite/pull/386) by @sonofmagic

- 🐛 **修复 `app.json.ts` 中从 `weapp-vite/auto-routes` 使用具名导入时 `pages` 与 `subPackages` 未正确内联的问题。** [`05b584a`](https://github.com/weapp-vite/weapp-vite/commit/05b584a62233da5c1b5c3ec0c19e729d6a621b0c) by @sonofmagic

- 🐛 **修复 `app.vue` 中 `defineAppJson()` 在双 `<script>` 场景下对普通 `<script>` 绑定的读取缺陷。现在当普通 `<script>` 与 `<script setup>` 同时存在时，JSON 宏求值与 `auto-routes` 内联会一并覆盖普通 `<script>` 的顶层导入/声明，允许把 `import routes from 'weapp-vite/auto-routes'`、`import { pages, subPackages } from 'weapp-vite/auto-routes'` 这类写法放在普通 `<script lang="ts">` 中，再由 `<script setup lang="ts">` 里的 `defineAppJson()` 直接使用。** [`a9896b4`](https://github.com/weapp-vite/weapp-vite/commit/a9896b47e365ea94e9379936c50111d8b962ab78) by @sonofmagic
- 📦 Updated 4 dependencies [`140efee`](https://github.com/weapp-vite/weapp-vite/commit/140efeea1fa7b274bbe697962774d55c2b92bdec)
  <details><summary>Details</summary>

  `wevu@6.13.0`, `@wevu/web-apis@1.1.0`, `@weapp-vite/mcp@1.1.2`, `@weapp-vite/ast@6.13.0`

  </details>

## 6.12.4

### Patch Changes

- 🐛 **修复 `custom-tab-bar` 与 `app-bar` 被错误按页面入口处理的问题。现在它们会始终按组件入口参与构建，不会再命中 `layouts/default` 这类页面布局包裹逻辑；同时补充 `github-issues` 的 issue #380 构建回归用例，覆盖默认布局存在时的自定义 tab bar 场景。** [#381](https://github.com/weapp-vite/weapp-vite/pull/381) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.12.4`, `wevu@6.12.4`

## 6.12.3

### Patch Changes

- 🐛 **修复 `weapp.autoImportComponents: true` 的默认展开行为。现在该布尔开关除了启用组件目录扫描外，还会默认开启 `auto-import-components.json`、`typed-components.d.ts`、`mini-program.html-data.json` 和 `vueComponents` 等辅助产物输出，避免模板项目只写 `true` 时缺少 IDE 补全与清单文件。** [#378](https://github.com/weapp-vite/weapp-vite/pull/378) by @sonofmagic
- 📦 **Dependencies** [`b7c8bbf`](https://github.com/weapp-vite/weapp-vite/commit/b7c8bbfcc1784ed17d7623c5dfb44b3928d5ae9a)
  → `wevu@6.12.3`, `@weapp-vite/ast@6.12.3`

## 6.12.2

### Patch Changes

- 🐛 **修复 `weapp-vite` CLI 在读取 `vite.config.ts` / `weapp-vite.config.ts` 时因 Vite `bundle` 配置加载器误走 `require` 而无法解析纯 ESM `weapp-vite` 入口的问题，避免 `apps/plugin-demo` 这类示例项目在执行 `pnpm dev` 时出现配置加载失败。同时为 `plugin-demo` 示例补充 `"type": "module"` 声明，减少 Vite 8 下的模块类型歧义。** [`2b8bc78`](https://github.com/weapp-vite/weapp-vite/commit/2b8bc78215979c125916794f18c195d60ec0b909) by @sonofmagic
- 📦 **Dependencies**
  → `weapp-ide-cli@5.1.4`, `@weapp-vite/ast@6.12.2`, `wevu@6.12.2`

## 6.12.1

### Patch Changes

- 🐛 **增强 `weapp-vite` 随包发布的 `dist/docs` 文档包，新增面向 AI 与离线开发的本地文档入口，覆盖 CLI 快速开始、AI 工作流、项目结构、`weapp` 配置、wevu 编写约束、Vue SFC 约束与常见排障说明。** [`3a54e73`](https://github.com/weapp-vite/weapp-vite/commit/3a54e733aac632d96a00d75fb334c52f75572bb3) by @sonofmagic

- 🐛 **修复 `weapp-vite` 配置加载与测试夹具清理行为。现在 `loadViteConfigFile` 与 CLI 默认使用 Vite 的 `bundle` 配置加载器，以提升 `vite.config.*` / `weapp-vite.config.*` 在不同 ESM/CJS 场景下的兼容性；同时调整仓库级 Vitest 全局清理逻辑，只清理真实临时输出，避免在执行 `pnpm test` 时误删已跟踪的 fixture `dist-*` 快照产物，并为夹具目录补充局部 `.gitignore` 来消除未跟踪测试生成物噪音。** [`4a683ed`](https://github.com/weapp-vite/weapp-vite/commit/4a683edd0b218b8c7061414129ca63fc32ae7c2d) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在复杂测试并发场景下读取 `vite.config.*` / `weapp-vite.config.*` 时，对 `weapp-vite/config` 与 `weapp-vite/auto-import-components/resolvers` 的解析不稳定问题。现在会在加载配置时生成进程级临时 shim，避免依赖易被并发测试清理的 `dist` 产物，并统一覆盖显式配置路径与自动发现配置路径，确保 `pnpm test` 与真实 CLI / 运行时配置加载都能稳定工作。** [`26895f0`](https://github.com/weapp-vite/weapp-vite/commit/26895f09c5f15c8039c4bcf4574627b3ed11602f) by @sonofmagic

- 🐛 **修复 monorepo 并行构建时 npm 依赖共享缓存目录的竞争问题。此前部分 workspace fixture 会把 `node_modules/weapp-vite/.cache/npm-source` 解析到同一个 `packages/weapp-vite` 实体目录，导致不同项目同时构建时互相覆盖缓存。现在共享 npm source cache 改为写入各项目自己的 `.weapp-vite/npm-source` 目录，避免跨项目串扰，并补充对应单测覆盖新的缓存路径解析。** [#372](https://github.com/weapp-vite/weapp-vite/pull/372) by @Sun79

- 🐛 **移除 `loadViteConfigFile` 中把 `weapp-vite/*` 子路径导入重写到当前仓库 `packages/weapp-vite/dist/*` 的内部耦合逻辑，避免源码实现绑定 monorepo 目录结构。现在配置加载不再依赖仓库内绝对路径，行为更接近已发布包的真实解析方式。** [`ef0bb34`](https://github.com/weapp-vite/weapp-vite/commit/ef0bb3483bd2ec8ea36317938ea9ac25afa83d51) by @sonofmagic

- 🐛 **修复配置加载与仓库构建稳定性问题。`weapp-vite` 现在默认使用原生 ESM 方式加载 `vite.config.ts` / `weapp-vite.config.ts`，避免在配置阶段错误走到 `require` 链路；同时仓库内示例、模板与测试夹具统一改为从 `weapp-vite` 根入口导入 `defineConfig` 等导出。另一个修复是为测试夹具补齐唯一的 workspace 名称，避免 `turbo` 在 monorepo 构建时因重复包名直接中断。** [`270e7e4`](https://github.com/weapp-vite/weapp-vite/commit/270e7e4a2dd929182b6fc3392fd98b7a7e35591e) by @sonofmagic
- 📦 **Dependencies** [`d497011`](https://github.com/weapp-vite/weapp-vite/commit/d497011547136850c80f6d34492e75ede165bf9e)
  → `wevu@6.12.1`, `weapp-ide-cli@5.1.3`, `@weapp-vite/ast@6.12.1`

## 6.12.0

### Patch Changes

- 🐛 **修复 Windows 环境下的路径与包元数据兼容问题。`weapp-vite` 现在会将 watch file 路径统一规范化为 POSIX 形式，避免布局与依赖监听在 Windows 上产出反斜杠路径；`rolldown-require` 现在会在读取 `package.json` 时自动去除 UTF-8 BOM，避免部分环境下解析版本信息时报 JSON 语法错误。** [#367](https://github.com/weapp-vite/weapp-vite/pull/367) by @sonofmagic

- 🐛 **增强 `@weapp-vite/dashboard` 的应用壳子，新增工作台、活动流、设计令牌等页面骨架，并将现有 analyze 面板迁移为独立路由页面。现在 dashboard 具备统一导航、全局主题切换和可持续扩展的页面结构，后续接入真实 CLI 事件与诊断数据会更稳定。** [#368](https://github.com/weapp-vite/weapp-vite/pull/368) by @sonofmagic

- 🐛 **统一小程序全局 API 名称与路由运行时的跨平台能力映射。`weapp-vite/auto-routes` 及其内部生成代码现在会覆盖 `swan`、`jd`、`xhs` 等运行时全局对象回退，同时把平台到全局 API 名称的映射抽到共享 helper，减少重复判断并为后续多平台扩展提供一致入口。** [`931293e`](https://github.com/weapp-vite/weapp-vite/commit/931293ebfa0f5e6f884af24778e938e5fc41853b) by @sonofmagic

- 🐛 **修复托管 `.weapp-vite/tsconfig.app.json` 在未配置 `weapp.web` 时仍默认注入 `vite/client` 的问题。现在仅在显式启用 `weapp.web` 时才会加入该类型声明，避免 `create-weapp-vite` 生成的默认模板在 `pnpm install` 后因为未直接依赖 `vite` 而出现 TypeScript 类型报错。** [#370](https://github.com/weapp-vite/weapp-vite/pull/370) by @sonofmagic

- 🐛 **修复 `app.json.ts` 中直接 `import 'weapp-vite/auto-routes'` 时的构建失败问题。现在会在执行脚本化 app 配置前内联当前的自动路由快照，并兼容 `rolldown-require` 返回非 `default` 导出的结果，确保 `pages` 与 `subPackages` 可正常写入最终 `app.json`。** [`e593d55`](https://github.com/weapp-vite/weapp-vite/commit/e593d550f29d9b2c2956c2ccadaee4e8110f3a89) by @sonofmagic
- 📦 Updated 4 dependencies [`c46de52`](https://github.com/weapp-vite/weapp-vite/commit/c46de52e65ed10146784ab583580600daa4320bf)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.12.0`, `rolldown-require@2.0.12`, `@weapp-vite/web@1.3.10`, `wevu@6.12.0`

  </details>

## 6.11.9

### Patch Changes

- 🐛 **修复新建项目在使用 Yarn 安装依赖时的 `rolldown` peer dependency 警告。`weapp-vite` 现将 `rolldown-plugin-dts` 回退到与 `rolldown@1.0.0-rc.11` 兼容的 `0.22.5`，并同步重新发布 `rolldown-require` 与 `create-weapp-vite`，确保脚手架默认生成项目的依赖版本保持一致，减少安装期的误导性告警。** [`60487a4`](https://github.com/weapp-vite/weapp-vite/commit/60487a4e9ea8057c4b3b6952870ab94355a20cc8) by @sonofmagic
- 📦 Updated 4 dependencies [`0066308`](https://github.com/weapp-vite/weapp-vite/commit/0066308e1af282e9bc204143e685c54edd490f41)
  <details><summary>Details</summary>

  `rolldown-require@2.0.11`, `@weapp-vite/web@1.3.9`, `wevu@6.11.9`, `@weapp-vite/ast@6.11.9`

  </details>

## 6.11.8

### Patch Changes

- 🐛 **将 Vite 回退到 `8.0.2`，恢复其默认依赖的 `rolldown@1.0.0-rc.11`，临时规避小程序 `dev/watch` 模式下二次增量构建触发的 `[FILE_NAME_CONFLICT]` 告警。** [`56adc6b`](https://github.com/weapp-vite/weapp-vite/commit/56adc6b31fcc104b0f62be7a6c112e33232e7077) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.8`, `wevu@6.11.8`

## 6.11.7

### Patch Changes

- 🐛 **回退 Rolldown 到 `1.0.0-rc.11`，临时规避 `weapp-vite@6.11.6` 在小程序 `dev/watch` 模式下二次增量构建触发的 `[FILE_NAME_CONFLICT]` 告警，并同步模板 catalog 依赖版本。** [`60cb50f`](https://github.com/weapp-vite/weapp-vite/commit/60cb50ff0b0fd2973247efbd1db46e708fccb2bf) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.7`, `wevu@6.11.7`

## 6.11.6

### Patch Changes

- 🐛 **同步升级脚手架模板与构建链路使用的 catalog 依赖版本，包括 `weapp-tailwindcss`、`tdesign-miniprogram`、`rolldown` 与 `vite`，减少模板生成结果和仓库实际依赖之间的版本漂移。同时增强 `createProject` 的 `.gitignore` 相关测试，避免模板依赖版本正常升级后因为硬编码断言而产生误报。** [#355](https://github.com/weapp-vite/weapp-vite/pull/355) by @sonofmagic

- 🐛 **为 CLI 新增 `--platform all` 双目标运行模式，允许同时启动小程序构建链路与 Web 运行时；并同步完善模板应用的调试脚本，便于一边查看 UI 分析面板一边启动 Web 侧预览。** [`45fb197`](https://github.com/weapp-vite/weapp-vite/commit/45fb197281199dc9672437b109321e1f868c315d) by @sonofmagic

- 🐛 **修复 `wevu` Vue SFC 页面在 `<script setup>` 中通过默认 `@/` 别名导入组件时，自动生成的 `usingComponents` 路径被错误拼成页面相对路径的问题，避免构建时出现找不到组件入口文件的告警。** [`2545727`](https://github.com/weapp-vite/weapp-vite/commit/2545727d502a3d83fb7085e6dfd7c9372f493ea1) by @sonofmagic

- 🐛 **为 `weapp-vite` 新增 `--ui` 调试入口并保留 `--analyze` 兼容别名，同时将 dashboard 升级为单页多面板分析 UI，集中展示包体、分包、产物文件与跨包模块复用细节。** [`f278c9f`](https://github.com/weapp-vite/weapp-vite/commit/f278c9f04bb4b17138cbb3bb21f2f969585d08d3) by @sonofmagic

- 🐛 **同步升级 `weapp-vite` 与 `rolldown-require` 对 `rolldown@1.0.0-rc.11` 的依赖约束，并更新部分 Vue 3.5.31、`tsdown` 等构建链路依赖版本，减少脚手架与实际构建环境之间的版本漂移。** [`3094be8`](https://github.com/weapp-vite/weapp-vite/commit/3094be81a5c569237425602388b7a7a579cdbce0) by @sonofmagic
- 📦 Updated 4 dependencies [`3094be8`](https://github.com/weapp-vite/weapp-vite/commit/3094be81a5c569237425602388b7a7a579cdbce0)
  <details><summary>Details</summary>

  `rolldown-require@2.0.10`, `@weapp-vite/web@1.3.8`, `wevu@6.11.6`, `@weapp-vite/ast@6.11.6`

  </details>

## 6.11.5

### Patch Changes

- 🐛 **修复开发态增量构建里跨主包与分包共享 chunk 的入口补发策略。当 direct update 命中这种跨包共享模块时，HMR 现在会把同组入口一起重编，避免 shared chunk 落点漂移后出现 `node_modules/wevu/dist/index.js` 未定义、分包 runtime 失配等运行时报错。** [#353](https://github.com/weapp-vite/weapp-vite/pull/353) by @sonofmagic

- 🐛 **迁移 TypeScript 6 相关的 tsconfig 默认配置与受管生成逻辑。初始化模板和 `.weapp-vite/tsconfig.app.json` 不再生成已弃用的 `baseUrl` 与冗余的 `DOM.Iterable`，同时把别名路径统一改成对当前文件位置生效的显式相对路径，避免 `vue-tsc` / `tsc` 在 TypeScript 6 下因旧配置报错。** [`575f087`](https://github.com/weapp-vite/weapp-vite/commit/575f087e8f4e852736e7e0aafed1123e5371834e) by @sonofmagic

- 🐛 **新增 `weapp.forwardConsole` 开发态日志转发能力：在微信开发者工具连接成功后，可将小程序 `console` 日志与未捕获异常桥接到终端输出。默认在检测到 AI 终端时自动开启，并支持通过配置控制启用状态、日志级别与异常转发行为。** [`22897df`](https://github.com/weapp-vite/weapp-vite/commit/22897df1dbe8a460955bb41fa9147fbc33e0f81e) by @sonofmagic
- 📦 Updated 4 dependencies [`575f087`](https://github.com/weapp-vite/weapp-vite/commit/575f087e8f4e852736e7e0aafed1123e5371834e)
  <details><summary>Details</summary>

  `@weapp-core/init@6.0.5`, `weapp-ide-cli@5.1.2`, `@weapp-vite/ast@6.11.5`, `wevu@6.11.5`

  </details>

## 6.11.4

### Patch Changes

- 🐛 **优化 `weapp-vite` 的页面级 Vue transform 后处理：当页面脚本中不包含任何页面生命周期 hook 提示时，不再进入 `injectWevuPageFeaturesInJsWithViteResolver()` 的 AST 与模块依赖分析流程。这样可以减少普通页面在热更新与构建阶段的无效页面特性注入开销，同时保持真正使用页面 hook 的场景行为不变。** [`9ae1594`](https://github.com/weapp-vite/weapp-vite/commit/9ae1594d10f748d32ba3e11533f992e9c5f5b010) by @sonofmagic

- 🐛 **将 `weapp-vite` 构建输出清理逻辑中的 `rimraf` 替换为 Node 原生 `fs/promises` 实现。现在输出目录和外部插件产物目录的清理统一使用 `readdir` + `rm`，保留原有的 `miniprogram_npm` 目录保护与外部插件产物整理语义，同时移除 `rimraf` 的直接依赖并更新相关测试。** [`5362bd0`](https://github.com/weapp-vite/weapp-vite/commit/5362bd0f4795ca2917dece5efe4a2d56a592f9cc) by @sonofmagic

- 🐛 **优化 `weapp-vite` 的页面滚动性能诊断路径：当页面脚本中不包含 `onPageScroll` 提示时，不再进入 `collectOnPageScrollPerformanceWarnings()` 的 AST 分析流程。这样可以减少普通页面在热更新与构建阶段的无效性能诊断开销，同时保留真正使用 `onPageScroll` 场景下的诊断行为。** [`304adf6`](https://github.com/weapp-vite/weapp-vite/commit/304adf65f6472919d3537684b520ee358cd40959) by @sonofmagic

- 🐛 **优化 `weapp-vite` 在开发模式下的 `autoImportComponents` 热更新路径。此前 `autoImport` 插件在 dev 的后续 `buildStart` 中会重复全量扫描组件 globs；现在改为在首次扫描后通过 sidecar watcher 增量处理新增/删除组件文件，避免每次热更新都重新遍历整个组件目录，从而减少 `autoImportComponents` 对热更新耗时的影响。** [`7a8cc24`](https://github.com/weapp-vite/weapp-vite/commit/7a8cc244b04a489b8b64ae41f5c52bfb5a6f0f8d) by @sonofmagic

- 🐛 **优化 `weapp-vite` 在开发模式下 `autoImportComponents` 的 sidecar watcher 监听范围。现在当 globs 已能推导出明确基础目录时，sidecar watcher 不再额外监听整个 `src` 根目录，而是仅监听实际需要的组件目录，从而减少监听器覆盖面与潜在的文件监听压力。** [`32bef2d`](https://github.com/weapp-vite/weapp-vite/commit/32bef2d0f81810a60c5f6d701c1c6242c68b9b7a) by @sonofmagic

- 🐛 **优化 `weapp-vite` 的页面布局规划解析：当页面源码中既不包含 `definePageMeta()` 也不包含 `setPageLayout()` 提示时，`resolvePageLayoutPlan()` 不再额外做源码 AST 解析，而是直接进入默认 layout / routeRules 分支。这可以减少大量普通页面在热更新与构建阶段的布局元信息解析开销，同时保持默认布局行为不变。** [`afb08ec`](https://github.com/weapp-vite/weapp-vite/commit/afb08ec47c938b1f9a518711718c0ce3804a4614) by @sonofmagic

- 🐛 **收窄 `weapp-vite` 中 `autoRoutes` 在开发模式下的热更新重扫触发条件。此前位于 `src/pages/**` 下的普通文件更新也可能触发一次路由全量重扫；现在仅在结构性变化（如新增、删除）时才对未命中的 pages 路径触发重扫，而真正的路由入口文件更新仍保持增量处理，从而减少无关文件变更对热更新速度的影响。** [`43c552d`](https://github.com/weapp-vite/weapp-vite/commit/43c552d10ec7f50a246b974778d6df40d0b03b3a) by @sonofmagic

- 🐛 **为 `weapp-vite` 新增 `weapp.debug.vueTransformTiming` 调试回调，用于输出 Vue 文件在 transform 阶段的分段耗时。启用后可观察单次编译中 `readSource`、`preParseSfc`、`compile`、页面后处理等步骤的耗时分布，便于继续分析和优化热更新与构建性能。** [`4439fa7`](https://github.com/weapp-vite/weapp-vite/commit/4439fa7e9f963998935f025b29d09d6d2f5a19ac) by @sonofmagic

- 🐛 **修复动态页面布局模板在重复应用 layout transform 时可能被再次包裹的问题。此前同一个页面在经过多轮 transform / 构建后，`wx:if` 动态 layout 分支会整体再嵌套一层，导致切换到 `admin` 布局时出现重复的 `layouts/admin.vue` 页面壳。现在动态 layout 包裹逻辑已保持幂等，并补充对应测试，确保同一页面模板不会被重复注入 layout 分支。** [`1a5da11`](https://github.com/weapp-vite/weapp-vite/commit/1a5da1142ddae8362f9f46cc691a4f186cfa7811) by @sonofmagic

- 🐛 **为 `layout-host` 增加通用的编译期声明与运行时实例解析机制：layout 内组件可直接用 `layout-host="..."` 暴露宿主，`wevu` 会优先从运行时已解析的宿主实例读取能力，减少页面/组件侧对 `selector`、`id`、`useTemplateRef()` 和手动注册 bridge 的依赖。同步修复 `weapp-vite` 在 layout 构建时错误输出 scriptless stub 的问题，并更新 TDesign wevu 模板与 DevTools e2e，用例覆盖首页 toast、layout-feedback 页面 alert/confirm 以及无 `未找到组件` 警告的场景。** [`e52f7b1`](https://github.com/weapp-vite/weapp-vite/commit/e52f7b1f00b9007bd4a25b2414bc52f5a30890aa) by @sonofmagic

- 🐛 **为 `weapp-vite` 增加开发态输出目录清理开关 `weapp.cleanOutputsInDev`，并将开发态默认行为调整为“不在 `dev` / `dev -o` 启动前全量清空小程序输出目录”。这样模板和项目在默认配置下即可减少开发模式的磁盘清理开销；如果需要恢复旧行为，可显式设置 `cleanOutputsInDev: true`。** [`0dbdb30`](https://github.com/weapp-vite/weapp-vite/commit/0dbdb304cd3db1df579d0e828ae17beb29194bb2) by @sonofmagic

- 🐛 **修复 layout 文件热更新导致共享 `common.js` 被错误裁剪的问题。现在当 `src/layouts/**` 发生更新时，`weapp-vite`会对当前已解析入口执行更完整的失效传播，避免只重编译 layout 入口而产出残缺`common.js`。同时调整 wevu 的临时配置执行目录策略，避免在热更新期间因临时目录竞争导致编译失败，最终修复微信开发者工具里 `require_common.defineStore is not a function` 这一类报错。** [`8f66a85`](https://github.com/weapp-vite/weapp-vite/commit/8f66a85fd7dc4021409ff3fff26f8723d0bf967d) by @sonofmagic

- 🐛 **优化 `weapp-vite` 在入口装载阶段对 Vue layout 的 scriptless 判定。现在同一个 layout 文件在多页面共享时，会复用首次读取与 `parseSfc` 的判定结果，而不再为每个页面重复读取和解析该 layout，从而减少 `weapp-vite:pre` 阶段的重复工作。** [`3ef0a19`](https://github.com/weapp-vite/weapp-vite/commit/3ef0a19e2e27554459629f824ea6dc369c893eb5) by @sonofmagic

- 🐛 **恢复 `weapp-vite` 在开发模式下默认会先清空输出目录的行为，同时保留 `weapp.cleanOutputsInDev` 作为显式开关。现在只有当项目明确设置 `cleanOutputsInDev: false` 时，`dev` / `dev -o` 才会跳过启动前的输出目录清理，以兼顾既有语义与可选优化能力。** [`753a347`](https://github.com/weapp-vite/weapp-vite/commit/753a347023f24e31f67e9bef3351f421a21650d2) by @sonofmagic

- 🐛 **优化 `weapp-vite` 的页面布局解析路径：对 `src/layouts` 的扫描结果增加缓存，并在 layout 文件变更时自动失效。这样多页面项目在热更新与构建阶段不再为每个页面重复遍历布局目录，同时保持 layout 变更后的刷新行为正确。** [`70d8bd1`](https://github.com/weapp-vite/weapp-vite/commit/70d8bd180f96fffc1a289b0467f48a9822b4172b) by @sonofmagic

- 🐛 **优化 `weapp-vite` 的 Vue transform 路径：对于不包含 `<style>` 的 `.vue` 文件，不再额外做一次 SFC 预解析来收集样式块。这样可以减少无样式组件和页面在开发热更新与构建阶段的重复解析开销，同时保留带样式 SFC 的既有行为。** [`9cc1a87`](https://github.com/weapp-vite/weapp-vite/commit/9cc1a87e60089f034ee2c092c54d5808f0c04fef) by @sonofmagic
- 📦 Updated 4 dependencies [`3ca1671`](https://github.com/weapp-vite/weapp-vite/commit/3ca1671ba853cf859e8cbbb81e93c5ad186ee8aa)
  <details><summary>Details</summary>

  `wevu@6.11.4`, `rolldown-require@2.0.9`, `@weapp-vite/web@1.3.7`, `@weapp-vite/ast@6.11.4`

  </details>

## 6.11.3

### Patch Changes

- 🐛 **修复 native layout 构建回归测试对预构建产物的隐式依赖：测试临时项目现在会将 `weapp-vite/runtime` 显式映射到源码入口，避免在干净 CI 环境中因缺少 `dist/runtime.mjs` 而解析失败，从而稳定 release 流程中的 `layoutBuild.native.test.ts`。** [`adec1fc`](https://github.com/weapp-vite/weapp-vite/commit/adec1fc243e43c9603563148b70303c2a612a2ae) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.3`, `wevu@6.11.3`

## 6.11.2

### Patch Changes

- 🐛 **修复 `.weapp-vite` 托管 tsconfig 的 bootstrap 覆盖问题：当项目已经生成过带有实际 `vite.config.ts` 配置的支持文件时，启动 `weapp-vite dev` 不会再被轻量 bootstrap 回退成通用版本，也不会因此在每次启动时都误报“支持文件缺失或已过期”。** [`2d9338c`](https://github.com/weapp-vite/weapp-vite/commit/2d9338cd98d7203feac247b7828339e213bff9e4) by @sonofmagic

- 🐛 **修复 Vue layout 页面注入导致的运行时注册时机错误：页面布局转换不再为 Vue layout 额外注入副作用 import，避免 layout 组件被提前打进 `common.js` 并在应用初始化之后才调用构造函数；同时补充源码单测、模板构建集成测试与微信开发者工具运行时 e2e，覆盖 layout 资源产物与无错误启动场景。** [`35e49b3`](https://github.com/weapp-vite/weapp-vite/commit/35e49b33897e47af0847efe06164a2718168d9cd) by @sonofmagic

- 🐛 **修复 `.weapp-vite` 支持文件未及时更新时的体验问题：在运行时检测到受管 tsconfig 等支持文件缺失或过期后，会先输出 warning，再自动执行一次与 `weapp-vite prepare` 等价的同步流程，减少模板项目因忘记 prepare 导致的类型异常。** [`76ddfce`](https://github.com/weapp-vite/weapp-vite/commit/76ddfced53ebca3f841eebf5d7631c1c6568ed0c) by @sonofmagic

- 🐛 **修复 `.weapp-vite/tsconfig.app.json` 的默认类型与别名生成：现在会自动注入 `weapp-vite/client`，并让 `@/*` 跟随 `weapp.srcRoot`。同时清理 templates 中仍残留在根目录和 `src/` 下的旧支持文件，统一改由 `.weapp-vite` 托管生成。** [`94320d3`](https://github.com/weapp-vite/weapp-vite/commit/94320d3ec92e3803054e4d8f7dd8e60d7c1f7e12) by @sonofmagic

- 🐛 **修复默认 autoRoutes 对分包根目录的误扫描：当分包内已经存在 `pages/` 目录时，不再把分包入口脚本误识别为页面并写回 `subPackage.pages`；同时去重独立分包 `entry` 与 plugin export 重叠时生成的重复 entries，并补充对应回归测试。** [`cdfd282`](https://github.com/weapp-vite/weapp-vite/commit/cdfd282af1f52b8788a4bef8f113d61ac5633b00) by @sonofmagic
- 📦 **Dependencies** [`aef4a30`](https://github.com/weapp-vite/weapp-vite/commit/aef4a30c974c566dc181cc7152e04c96d0f6e41e)
  → `wevu@6.11.2`, `@weapp-vite/volar@2.0.8`, `@weapp-vite/ast@6.11.2`

## 6.11.1

### Patch Changes

- 🐛 **修复程序化调用 `createCompilerContext` 时在干净工作区中加载 `vite.config.ts` 可能因为缺少 `.weapp-vite/tsconfig.*.json` 而失败的问题。现在在传入 `cwd` 创建编译上下文前会先补齐托管 tsconfig 引导文件，并补充 Web 配置加载的回归测试，避免 CI 或新检出环境下出现 `Tsconfig not found`。** [`6088c6c`](https://github.com/weapp-vite/weapp-vite/commit/6088c6ca8c8f146472de06bded3ec6b66b970734) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.11.1`, `wevu@6.11.1`

## 6.11.0

### Minor Changes

- ✨ **为 `weapp-vite` 新增了接近 Nuxt `app/layouts` 的页面布局能力：支持在 `src/layouts` 目录中约定 `default` 或命名布局，并通过 `definePageMeta({ layout })` 为页面声明使用的布局，同时支持 `layout: false` 显式关闭默认布局。布局组件既可以使用 Vue SFC，也可以使用原生小程序组件；编译阶段会自动包裹页面模板、注入布局组件的 `usingComponents` 配置，并让页面内容通过布局内的 `<slot></slot>` 渲染，同时提供对应的宏类型声明。** [`35a6ee0`](https://github.com/weapp-vite/weapp-vite/commit/35a6ee06d7b8fa56435684011cc706ea5bf9f432) by @sonofmagic
  - 此外，`definePageMeta` 现已支持对象写法的布局配置，例如 `layout: { name: 'panel', props: { sidebar: true, title: 'Dashboard' } }`。当前会将静态字面量 `props` 编译为布局标签属性，并同时覆盖 Vue 布局与原生小程序布局场景。
  - 同时，`weapp-vite` 现在会将默认生成的 `components.d.ts`、`typed-components.d.ts`、`typed-router.d.ts`、`auto-import-components.json` 等支持文件统一输出到项目根目录下的 `.weapp-vite/` 中，并建议通过 `.gitignore` 忽略该目录，减少源码目录中的生成噪音。CLI 新增了 `weapp-vite prepare` 命令，可在开发、构建或类型检查前预先生成这批文件；相关模板与示例项目的 `tsconfig` 和脚本也已同步调整到新的输出目录。仓库模板与 `apps/*` 现在默认在 `postinstall` 阶段执行 `weapp-vite prepare`，Tailwind 场景会在 `weapp-tw patch` 之后继续生成 `.weapp-vite` 支持文件，行为上更接近 Nuxt 的 `nuxt prepare`；`e2e-apps/*` 仍保持轻量，不默认加入这一步以避免放大测试夹具安装成本。

### Patch Changes

- 🐛 **升级 `htmlparser2` 到 `^11.0.0`，同步刷新工作区锁文件与相关包的依赖解析结果，确保 `weapp-vite` 与 `@weapp-vite/web` 在后续发布时携带一致的解析器版本。由于本次发布包含 `weapp-vite`，按仓库发布约定同时补充 `create-weapp-vite` 的版本变更。** [`526c0db`](https://github.com/weapp-vite/weapp-vite/commit/526c0dbc3e415095a87b661fb26d9624ef6b4b5d) by @sonofmagic

- 🐛 **为 `weapp-vite` 增加了由 `.weapp-vite/tsconfig.app.json`、`.weapp-vite/tsconfig.server.json`、`.weapp-vite/tsconfig.node.json` 与 `.weapp-vite/tsconfig.shared.json` 组成的托管 TypeScript 配置输出。`weapp-vite prepare` 现在会同步生成这些文件，CLI 在加载 `vite.config.ts` 之前也会先做一次轻量 bootstrap，避免根 `tsconfig.json` 仅保留 references 后出现配置加载失败。** [`05784e8`](https://github.com/weapp-vite/weapp-vite/commit/05784e8e3b2c4848efa6de63624b1b90a979a1e5) by @sonofmagic
  - 同时，`create-weapp-vite` 模板与 `@weapp-core/init` 生成的根 `tsconfig.json` 现已统一收敛为 Nuxt 风格的轻量入口，只保留对 `.weapp-vite/*` 的 references；相关示例项目与模板的 `typecheck` 脚本也改为直接指向 `.weapp-vite/tsconfig.app.json`，从而将主要 TypeScript 配置的维护职责收拢到 `weapp-vite`。对于仍保留项目根目录 `tsconfig.app.json` / `tsconfig.node.json` / `tsconfig.server.json` / `tsconfig.shared.json` 的旧项目，`weapp-vite` 也会在生成 `.weapp-vite` 托管产物时自动合并这些手写配置，便于渐进迁移。模板中预置了 `tdesign-miniprogram` 与 `@vant/weapp` 等常见小程序 UI 库时，也会同步在托管的 app tsconfig 中带上对应 `paths` 别名，方便直接获取库内的 TypeScript/JavaScript 声明与实现入口。

- 🐛 **修复原生 Page 使用原生 `layouts/*` 时仅注入 `usingComponents` 但未同步发射布局产物的问题，确保模板与业务项目在构建后都能正确生成 `dist/layouts/**` 组件文件，避免开发者工具报出布局组件缺失错误。** [`e0cb064`](https://github.com/weapp-vite/weapp-vite/commit/e0cb064584838a1ec7c7ee04fcf0060caf91ffa3) by @sonofmagic

- 🐛 **升级 `htmlparser2` 到 `^12.0.0`，同步刷新 workspace catalog、脚手架生成 catalog 与锁文件，确保 `weapp-vite` 和 `@weapp-vite/web` 后续发布时解析器版本保持一致。考虑到 `create-weapp-vite` 会下发同一份 catalog 版本，本次也一并补充脚手架包的补丁版本变更。** [`84c227a`](https://github.com/weapp-vite/weapp-vite/commit/84c227a0b537a2f12bc512686970a0f63916366a) by @sonofmagic

- 🐛 **修复插件独立构建场景下的 npm 产物输出与依赖重写逻辑。现在 `weapp-vite build` 在存在 `pluginRoot` 时会同时为插件产物构建 `miniprogram_npm`，并将插件 chunk / JSON 中的 npm 引用改写到插件本地输出目录，避免插件构建后只有 npm 目录而运行时代码仍保留裸包名引用的问题。同时补充 `apps/plugin-demo` 的 dayjs 演示，以及对应的单元测试与构建 e2e 覆盖。** [`1539f2c`](https://github.com/weapp-vite/weapp-vite/commit/1539f2cecbe31bc0c8fcd861ccab76e2c4a9f6ab) by @sonofmagic

- 🐛 **修复原生 layout 目录下 `index.ts` 脚本不会被发射为输出 `js` 资源的问题。现在原生 layout 脚本支持以 TypeScript 编写，构建时会自动去除类型并生成对应的 `.js` 文件，避免出现跳过脚本发射的告警。** [`a6d9516`](https://github.com/weapp-vite/weapp-vite/commit/a6d95163b6f2f1765cb90f6d7004364a9cd28926) by @sonofmagic

- 🐛 **修复 Vue layout 在小程序构建输出中的脚本兜底与页面依赖发射逻辑，避免 `usingComponents` 指向的布局组件缺少 `.js` 产物时导致运行时空白。同时同步更新相关模板 e2e 快照与断言，覆盖默认布局包裹、布局页面入口和子包模板产物变化。** [`4a0966a`](https://github.com/weapp-vite/weapp-vite/commit/4a0966a978e8ef5565477923d8d575d640ef8fa2) by @sonofmagic

- 🐛 **增强了 `weapp-vite prepare` 在安装阶段的容错能力：现在会兼容 `pnpm exec` / `postinstall` 场景下可能出现的异常位置参数解析，显式传入 `weapp-vite prepare .` 也不会再被误判为未使用参数。即使 `packages/weapp-vite` 的 `dist/cli.mjs` 尚未构建，或项目配置、自动生成流程内部出现异常，`prepare` 也会统一降级为警告并跳过预生成，不再打断 `pnpm install`、`postinstall` 或其他串联命令。** [`bf447ae`](https://github.com/weapp-vite/weapp-vite/commit/bf447aef95f8def01c0fc10fc18f2f3da75c553b) by @sonofmagic

- 🐛 **修复安装链路中的稳定性问题：当前仓库在无交互环境下执行 `pnpm install` 可能因 `node_modules` 清理确认而直接中断，同时 `weapp-vite prepare` 在 `postinstall` 场景下遇到异常时不应打断用户的安装命令。现在仓库自身通过 `confirm-modules-purge=false` 规避无 TTY 中断，且 `prepare` 在 bin/CLI 两层都会降级为 warning 或强制保持成功退出，不再让 `pnpm i` 因该命令失败。** [`85e1af1`](https://github.com/weapp-vite/weapp-vite/commit/85e1af15b142669a1400d7349cafa08f4f7e8f12) by @sonofmagic

- 🐛 **修复原生 layout script 在 Vue 打包收尾阶段错误发射 chunk 导致的构建失败问题。现在会在允许的构建钩子中预注册 layout 脚本 chunk，并保留 generateBundle 阶段只处理布局 sidecar 资源，同时补充对应的 transform、fallback 与 bundle 回归测试。** [`cdb419d`](https://github.com/weapp-vite/weapp-vite/commit/cdb419d0e60a8def76330f88c046a8e28ac75c72) by @sonofmagic

- 🐛 **修复原生页面通过 `usingComponents` 引入组件时的入口类型传播错误。现在 `weapp-vite` 会将这类下游入口显式标记为组件，避免在构建阶段误按页面处理并套用默认 layout，从而消除首页嵌套组件重复渲染 layout 外壳的问题，并补充对应的回归测试覆盖。** [`a15b558`](https://github.com/weapp-vite/weapp-vite/commit/a15b5589cf2a55c93922923c718475ad4185d8dc) by @sonofmagic

- 🐛 **修复原生 layouts 相关文件在开发模式下的热更新链路，建立 `layout` 及其 `json/wxml/wxss/ts` sidecar 到页面入口的反向依赖追踪，确保布局脚本与配置变更能够正确触发关联页面重新发射。同时补充 `layouts` 的 HMR 用例矩阵，覆盖页面、default layout、admin layout 三组资源的 `wxml/wxss/ts/json` 场景。** [`929b814`](https://github.com/weapp-vite/weapp-vite/commit/929b814c5928f268423c2212852ec685e96b3a6a) by @sonofmagic

- 🐛 **修复了一组由类型产物路径迁移与 `defineOptions` 临时求值模块带来的回归问题。`auto-routes` 与模板相关 e2e 现已统一校准到 `.weapp-vite` 下的 `typed-router.d.ts`、`components.d.ts`、`typed-components.d.ts` 等托管产物路径，子包构建断言也改为基于稳定语义而不是压缩后的局部变量名，避免因为产物重命名导致误报。** [`36de3a6`](https://github.com/weapp-vite/weapp-vite/commit/36de3a69c5eab302bac1ea31b5cf974c4f14fa98) by @sonofmagic
  - 同时，`@wevu/compiler` 生成的 `defineOptions` 临时模块不再混用 default export 与 named export，消除了构建阶段的 `MIXED_EXPORTS` 警告；仓库根 `tsconfig.json` 里的 Volar 插件声明也改为使用 `weapp-vite/volar` 包名，避免子项目继承根配置后执行 `vue-tsc` 时出现插件相对路径错位告警。这些修复会同步改善 `weapp-vite` 模板与脚手架生成项目的类型检查体验，因此一并补充 `create-weapp-vite` 的版本变更。

- 🐛 **调整 `weapp-vite-lib-template` 的默认发布配置，使组件库模板更适合发布到 npm 并由宿主自行安装 `wevu`。现在模板会将 `wevu` 同时声明到 `peerDependencies` 与 `devDependencies`（模板源使用 `workspace:*`，脚手架生成项目时会落成具体版本），并在 lib 模式构建里将 `wevu` 及其子路径（如 `wevu/router`、`wevu/api`）统一 external，避免运行时包被打进组件库产物。** [`99ab5d5`](https://github.com/weapp-vite/weapp-vite/commit/99ab5d5e5b7cb89e14563d6e5ce294c5b003ca6e) by @sonofmagic

- 🐛 **修复在 macOS 临时目录等真实路径与符号链接路径不一致时，布局解析与输出路径计算可能失效的问题。现在会对 `srcRoot`、`layouts` 目录与布局入口路径做更稳健的 realpath 归一化，避免 `app.vue`、Vue layout 与 native layout 在构建阶段出现布局找不到或产物路径错位。** [`8048eef`](https://github.com/weapp-vite/weapp-vite/commit/8048eef419c05e3220117d204146c50ed28c8a51) by @sonofmagic

- 🐛 **为原生 `Page()` 页面补充 layout 运行时切换能力，并将 `setPageLayout` 从 `weapp-vite` 直接导出。`weapp-vite-lib-template` 现在也内置 `src/layouts` 与原生布局演示页，可在不使用 wevu 页面写法的前提下体验 default/admin/关闭布局三种模式。** [`072998a`](https://github.com/weapp-vite/weapp-vite/commit/072998acfe2a913fb2ecae2702cd3c0c0db4a8b9) by @sonofmagic

- 🐛 **修复 lib 模式下的声明生成回归。`weapp-vite` 现在在调用 `rolldown-plugin-dts` 时会自动识别带有 `references` 的 `tsconfig`，并切换到 build mode，避免 `templates/weapp-vite-lib-template` 执行 `pnpm build:lib` 时因 project references 直接失败；同时 `wevu` 补充导出 `defineComponent` 类型 props 重载相关的公开类型，避免 Vue SFC 声明生成时泄漏到不可命名的内部类型，导致组件库 dts 产物构建报错。** [`8e78ad0`](https://github.com/weapp-vite/weapp-vite/commit/8e78ad02dee3a36ec411fbcf2fa143bf9a3766df) by @sonofmagic

- 🐛 **修复 `prepare` 引导阶段对 `process.exitCode` 的守卫失效问题，避免支持文件预生成流程在可忽略场景下遗留非零退出码；同时补齐根 Vitest 覆盖率临时目录初始化，并同步更新 `import-umd` 测试快照，使 `pnpm test` 恢复稳定通过。** [`564eb93`](https://github.com/weapp-vite/weapp-vite/commit/564eb938d2d78352b18076b18fcd6aab988703f4) by @sonofmagic
- 📦 Updated 4 dependencies [`526c0db`](https://github.com/weapp-vite/weapp-vite/commit/526c0dbc3e415095a87b661fb26d9624ef6b4b5d)
  <details><summary>Details</summary>

  `@weapp-vite/web@1.3.6`, `@weapp-core/init@6.0.4`, `wevu@6.11.0`, `@weapp-vite/ast@6.11.0`

  </details>

## 6.10.2

### Patch Changes

- 🐛 **完善 plugin-demo 对小程序插件混合能力的演示，补充插件内 Vue SFC、TypeScript、SCSS、原生页面与公开组件组合示例；同时修复插件构建时插件内 `usingComponents` 绝对路径按主包根目录解析导致的误报告警，并补充对应构建回归测试。** [`3dc4ac2`](https://github.com/weapp-vite/weapp-vite/commit/3dc4ac25178678b85492ce235e9176dd7b635b23) by @sonofmagic
- 📦 **Dependencies** [`602143a`](https://github.com/weapp-vite/weapp-vite/commit/602143a906e2cdb04534cd9238ba7bcb438282c6)
  → `wevu@6.10.2`, `@weapp-vite/ast@6.10.2`

## 6.10.1

### Patch Changes

- 🐛 **优化 `weapp-vite` 在 `hmr.sharedChunks = 'auto'` 下的增量更新策略。现在直接编辑页面、组件、样式与模板时，会优先保持增量 emit，不再因为共享 chunk importer 信息暂时不完整就退化成全量重发；当共享依赖变更触发受影响 entry 失效时，再按已知 shared importer 关系扩散，并在局部构建后增量刷新 importer 映射。这样可以显著降低模板项目等多入口场景下的开发态热更新耗时，同时保留 `auto` 模式对共享 chunk 变更的安全兜底。** [`a5cc310`](https://github.com/weapp-vite/weapp-vite/commit/a5cc3105dd13c993b7905e65152c324c4d903d20) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.10.1`, `wevu@6.10.1`

## 6.10.0

### Minor Changes

- ✨ **将 `weapp-vite analyze` 的仪表盘资源从主包中拆分为独立的可选安装包 `@weapp-vite/dashboard`。未安装该包时，CLI 会提示对应的安装命令并自动降级为仅输出分析结果，不再要求主包默认携带大体积 dashboard 静态资源。** [`be412dd`](https://github.com/weapp-vite/weapp-vite/commit/be412dda3507e7c29cb25be0e90d5e5374f18fde) by @sonofmagic

### Patch Changes

- 🐛 **修复跨分包复制共享 chunk 时的 runtime 本地化遗漏问题。当子包 A 的 chunk 因被子包 B 引用而复制到子包 B 的 `weapp-shared` 目录后，构建流程现在会继续为子包 B 发出对应的 `rolldown-runtime.js`，避免运行时出现 `module 'subpackages/user/rolldown-runtime.js' is not defined` 一类错误。** [#342](https://github.com/weapp-vite/weapp-vite/pull/342) by @sonofmagic

- 🐛 **修复 `plugin-demo` 这类同时构建主小程序与插件的场景里，`app` 构建错误地把 `plugin.json` 里的插件入口纳入同一编译图、以及插件主入口导出在独立构建中被错误裁剪的问题。现在插件入口仅会在 `plugin` target 下单独解析与产出，`project.config.json` 指定的 `dist/` 与 `dist-plugin/` 会各自独立 emit 正确产物，不再共享不必要的 JS chunk，并且 `requirePlugin()` 可以正确拿到插件导出。** [`5a11167`](https://github.com/weapp-vite/weapp-vite/commit/5a111674cf4a19ca466e9453f8363a7eebe1c449) by @sonofmagic
- 📦 **Dependencies**
  → `@weapp-vite/ast@6.10.0`, `wevu@6.10.0`

## 6.9.1

### Patch Changes

- 🐛 **修复 `packages-runtime/web` 与仓库级构建中的声明打包 warning，减少 `pnpm build` 时的噪音日志，并为包含 Vue SFC 的 e2e 工程补齐 `wevu` 依赖声明，避免构建阶段出现误报警告。** [`2a6d379`](https://github.com/weapp-vite/weapp-vite/commit/2a6d3790d88224f17a26bfe1e0bc28532d0c6380) by @sonofmagic

- 🐛 **优化 `weapp-vite`、`@weapp-vite/mcp`、`@weapp-vite/web`、`@wevu/api` 与 `@weapp-core/schematics` 的构建产物体积与依赖边界：将可复用的 Node 侧运行时依赖改为走 `dependencies`，把 MCP SDK 相关实现和 transport 启动逻辑集中收敛到 `@weapp-vite/mcp`，让 `weapp-vite` 通过包内桥接复用 MCP 能力，同时继续抽取共享 chunk、移除重复声明产物，减少发布包中不必要的内联与重复代码。** [`43a68e2`](https://github.com/weapp-vite/weapp-vite/commit/43a68e28e7ffcc9c6e40fa033d2f346452157140) by @sonofmagic
- 📦 Updated 8 dependencies [`2a6d379`](https://github.com/weapp-vite/weapp-vite/commit/2a6d3790d88224f17a26bfe1e0bc28532d0c6380)
  <details><summary>Details</summary>

  `@weapp-core/init@6.0.3`, `@weapp-vite/web@1.3.5`, `@weapp-core/schematics@6.0.4`, `@weapp-vite/mcp@1.1.1`, `@wevu/api@0.2.2`, `@weapp-vite/volar@2.0.7`, `wevu@6.9.1`, `@weapp-vite/ast@6.9.1`

  </details>

## 6.9.0

### Minor Changes

- ✨ **为 `weapp-vite` 与 `@wevu/compiler` 新增统一的 AST 抽象层，默认继续使用 Babel，并允许在多条纯分析链路中通过配置切换到 Oxc。此次调整同时把组件 props 提取、`usingComponents` 推导、JSX 自动组件分析、`setData.pick` 模板 key 收集、re-export 解析、页面特性分析与部分 emit 阶段快判等能力逐步下沉到可复用的 `ast/operations`，并补充高层配置透传测试，确保 `weapp.ast.engine = 'oxc'` 能从真实插件入口传到对应分析逻辑。** [`3836235`](https://github.com/weapp-vite/weapp-vite/commit/3836235d8784ce0e5e1bd4c920f33a82d4c28844) by @sonofmagic

### Patch Changes

- 🐛 **将仓库内原先使用 `tsup` 的发布包统一迁移到 `tsdown` 构建链路，并按现有产物约定保留对应的 ESM/CJS 输出后缀、声明文件生成与多入口导出结构。其中 `@weapp-vite/web` 额外改为由 `tsdown` 负责 JavaScript 产物、`tsc --emitDeclarationOnly` 负责类型声明，以规避当前 `rolldown-plugin-dts` 在该包上的类型生成异常，确保迁移后各包的发布结果与现有消费方式保持兼容。** [`d49d790`](https://github.com/weapp-vite/weapp-vite/commit/d49d79011253552daf088695bb52d158816dfec8) by @sonofmagic

- 🐛 **新增 `@weapp-vite/ast` 共享 AST 分析包，统一封装 Babel/Oxc 解析能力以及平台 API、require、`<script setup>` 导入分析等通用操作，并让 `weapp-vite` 与 `@wevu/compiler` 复用这套内核，降低后续编译分析工具的维护分叉成本。** [`7bc7ecc`](https://github.com/weapp-vite/weapp-vite/commit/7bc7ecca2aef913b0751d18f9c0f586bd582dc01) by @sonofmagic

- 🐛 **修复 Windows 环境下 HMR 对侧车文件 `rename` 保存模式的识别问题。现在对于模板、样式、页面配置等文件的原子重命名保存以及连续快速修改，会在短暂 settle 后按已知文件状态正确判定为更新或删除，避免热更新丢失；同时补充了对应的 rename-save 与连续修改 CI 用例。** [#336](https://github.com/weapp-vite/weapp-vite/pull/336) by @sonofmagic

- 🐛 **修复 npm 依赖构建在 `exports.import`、`module` 与 `main` 并存时错误回退到 CommonJS 入口的问题。现在会优先选择 ESM 入口，避免把已经转译成 `_defineProperty` helper 的 CJS 产物错误带入小程序构建结果。** [#336](https://github.com/weapp-vite/weapp-vite/pull/336) by @sonofmagic
- 📦 Updated 10 dependencies [`3021847`](https://github.com/weapp-vite/weapp-vite/commit/302184760fc7680d7f57ec3ecd50664311652808)
  <details><summary>Details</summary>

  `@weapp-vite/ast@6.9.0`, `@weapp-core/schematics@6.0.3`, `@weapp-core/shared@3.0.2`, `@weapp-core/logger@3.1.1`, `@weapp-core/init@6.0.2`, `rolldown-require@2.0.8`, `weapp-ide-cli@5.1.1`, `@weapp-vite/web@1.3.4`, `@weapp-vite/volar@2.0.6`, `wevu@6.9.0`

  </details>

## 6.8.0

### Patch Changes

- 🐛 **修复 `autoRoutes` 在生产构建中的两个问题：普通 `build` 模式下不再错误注册 watch 目标，避免构建结束后进程无法退出；同时修复 `app.vue` 中通过 `defineAppJson` 引用 `weapp-vite/auto-routes` 时的递归解析问题，避免包含自动路由的项目在构建阶段卡死。** [`2ed7d3f`](https://github.com/weapp-vite/weapp-vite/commit/2ed7d3f01ac4fc6096351013a02e5f0d65cb8630) by @sonofmagic

- 🐛 **修复 `weapp.autoImportComponents: true` 在含有 `wevu` 依赖的项目里未自动扫描 `src/components/**/\*.vue`的问题。现在 wevu 项目会默认补上主包和分包下的 Vue SFC 组件扫描规则，生成的`auto-import-components.json`、`typed-components.d.ts`与`components.d.ts`能正确包含这些组件，而`typed-router.d.ts` 仍只负责页面路由类型。** [`934fb62`](https://github.com/weapp-vite/weapp-vite/commit/934fb62102dc39a7b9511426719db9bb07f71476) by @sonofmagic

- 🐛 **修复 `auto-routes` 在 dev watch 模式下的 sidecar watcher 启动时机，避免仅在虚拟模块加载后才开始监听，导致使用 `defineAppJson` 或运行时代码引用 auto-routes 时新增页面文件无法触发 typed-router、`app.json` 和 `app.js` 的 HMR 更新。** [`5433b5a`](https://github.com/weapp-vite/weapp-vite/commit/5433b5a8412d2c10f4ad4b148c08a2f0a23b0c2c) by @sonofmagic

- 🐛 **扩展 `weapp.autoRoutes.persistentCache` 配置，除了 `boolean` 之外也支持传入字符串来自定义自动路由缓存文件位置，并保持默认关闭持久化缓存。** [`ae76f35`](https://github.com/weapp-vite/weapp-vite/commit/ae76f3567dba591d98b804fa55fc1f88797767c6) by @sonofmagic

- 🐛 **将 `weapp` 平台默认 `build.target` 提升到 `es2020`，避免 `?.` / `??` 进入 Rolldown 的可选链降级分支；同时将历史上的 `weapp.es5` / `@swc/core` ES5 降级方案标记为已废弃，并统一将仓库内示例与 e2e 小程序的 `project.config.json` 打开 ES6 支持，配合开发者工具中的「将 JS 编译成 ES5」功能使用。** [`319ed39`](https://github.com/weapp-vite/weapp-vite/commit/319ed39e0312bec9ade9008a65d79877c83108a0) by @sonofmagic

- 🐛 **扩展 `weapp.autoImportComponents` 配置，支持直接写成 `true` 来启用增强默认值：自动使用默认组件扫描规则，并额外开启 `typedComponents`、`vueComponents`，在检测到 `wevu` 依赖时还会自动补上 `vueComponentsModule: 'wevu'`，从而简化 wevu 模板和常见项目配置。** [`f6ea730`](https://github.com/weapp-vite/weapp-vite/commit/f6ea7302ba247682600a532f20d3b094616a9dfc) by @sonofmagic

- 🐛 **将 `typed-router.d.ts`、`typed-components.d.ts` 与 `components.d.ts` 的默认生成位置统一调整到 `weapp.srcRoot` 下，减少模板与示例项目在 `tsconfig` 中对根目录生成文件的额外 `include` 与引用配置。** [`2eaebbb`](https://github.com/weapp-vite/weapp-vite/commit/2eaebbbd6e10ebcc0e29bb0a808cc38d90cf0bbb) by @sonofmagic

- 🐛 **修复 `autoRoutes` 对显式分包根目录的默认扫描回归，补齐源码 CLI 在 Node 22 下的 `createRequire` 绝对路径处理，并将 `tsconfig paths` 解析提升为 `weapp-vite` 默认行为。同步更新 wevu 模板与相关 e2e 断言，确保模板构建、分包输出和自动导入类型产物保持一致。** [`77aac93`](https://github.com/weapp-vite/weapp-vite/commit/77aac9340bcc1505aaecc3cd0ac1d569949e50fb) by @sonofmagic

- 🐛 **补充 `autoRoutes` 对 `app.json`/`defineAppJson` 中分包信息的读取，并同步更新 typed declaration 输出位置、配置类型提示与相关测试用例，确保自动路由、类型生成与配置智能提示行为保持一致。** [`d6e072a`](https://github.com/weapp-vite/weapp-vite/commit/d6e072af004daf9988255015e203f38a632ee089) by @sonofmagic

- 🐛 **修复 `weapp-vite` 在生成 DTS 时对 `@weapp-vite/web` 类型导出的解析问题：为 `@weapp-vite/web` 增加稳定的 `./plugin` 子路径导出，并让配置类型改为从该子路径引用 `WeappWebPluginOptions`，避免构建类型声明时出现缺失导出报错。** [`4b17371`](https://github.com/weapp-vite/weapp-vite/commit/4b17371069a13272d0e227c682a7d6cabaca9627) by @sonofmagic

- 🐛 **扩展 `weapp.autoRoutes.include` 配置，支持使用多个 glob 或正则来自定义页面扫描目录与深度，并允许配合 `weapp.subPackages` 识别非 `pages/**` 结构下的分包页面。** [`1dd8f07`](https://github.com/weapp-vite/weapp-vite/commit/1dd8f07b389af15d3b8536891b1b72bf0516b0d9) by @sonofmagic

- 🐛 **将 `weapp.autoRoutes` 的默认值恢复为关闭，避免项目在未显式声明时自动启用路由扫描；同时保留 `true` 和对象配置两种开启方式，方便在需要时再按需启用并细化控制。** [`d6ad5e1`](https://github.com/weapp-vite/weapp-vite/commit/d6ad5e1601161fd721e26730ef69e6bfe254f1f4) by @sonofmagic

- 🐛 **修正自动路由默认扫描规则，不再把任意 `**/pages/**`目录视为页面目录，而是只默认扫描主包`pages/**`与已声明分包 root 下的`pages/**`，避免误匹配 `components/pages/**` 等非页面目录。** [`db9befb`](https://github.com/weapp-vite/weapp-vite/commit/db9befbe8865c2583f39c26449636c8cbe010749) by @sonofmagic

- 🐛 **优化 `weapp.tsconfigPaths` 在 Vite 8 下的默认行为：自动探测或显式传入 `true` 时，改为优先启用原生 `resolve.tsconfigPaths`，不再默认注入 `vite-tsconfig-paths` 插件，从而避免构建时出现对应的提示信息。仅当传入对象形式的高级选项时，才继续回退到 `vite-tsconfig-paths` 以兼容多 `tsconfig`、`exclude` 等定制能力。** [`8d008fb`](https://github.com/weapp-vite/weapp-vite/commit/8d008fb07c25b638c03659517f3efc5a9efacb47) by @sonofmagic

- 🐛 **扩展 `weapp.autoRoutes` 配置，除了继续支持 `boolean` 快速开关外，也支持传入对象进行细粒度控制，可分别配置 `enabled`、`typedRouter`、`persistentCache` 和 `watch`，以便按项目需要调整自动路由的类型输出、持久缓存与开发期监听行为。** [`25cfee0`](https://github.com/weapp-vite/weapp-vite/commit/25cfee0384a1049d4cfb236deed90446199510e6) by @sonofmagic

- 🐛 **将 `weapp.autoRoutes.persistentCache` 的默认值调整为关闭。显式开启 `autoRoutes: true` 或对象配置后，不再默认生成 `.weapp-vite/auto-routes.cache.json`；只有在明确设置 `persistentCache: true` 时才会写入持久化缓存文件，减少仓库和示例应用中的本地状态产物。** [`871fba6`](https://github.com/weapp-vite/weapp-vite/commit/871fba60c48df171bb597294abd65ab58af6b3c8) by @sonofmagic

- 🐛 **默认开启 `weapp.autoRoutes`，并同步优化自动路由的初始化与增量扫描性能：仅在真正加载自动路由模块时才触发扫描与监听，优先遍历 `pages` 目录收集候选页面，同时增加基于文件时间戳的持久化缓存，减少冷启动和无变更场景下的重复全量扫描开销。** [`5c90833`](https://github.com/weapp-vite/weapp-vite/commit/5c90833970fe25c03efa254df31afa62b48e73d9) by @sonofmagic
- 📦 **Dependencies** [`319ed39`](https://github.com/weapp-vite/weapp-vite/commit/319ed39e0312bec9ade9008a65d79877c83108a0)
  → `wevu@6.8.0`, `@wevu/api@0.2.1`, `@weapp-vite/web@1.3.3`

## 6.7.7

### Patch Changes

- 🐛 **将 `rolldown-require` 的 `rolldown` peer 依赖最低版本提升到 `1.0.0-rc.9`，并为 `weapp-vite` 增加安装时的真实 rolldown 版本检查与运行时版本判断修复，避免工作区继续解析旧的 `1.0.0-rc.3`，同时同步 `create-weapp-vite` 的模板依赖目录版本。** [`88b2d31`](https://github.com/weapp-vite/weapp-vite/commit/88b2d316fe1238ea928abf7d63d0cb63ae29e1e8) by @sonofmagic

- 🐛 **为 `weapp-vite build` 增加主包与分包体积报告，并支持在包体积超过默认 2 MB 阈值时输出告警，便于在构建结束后直接发现包体积风险。** [`96f8e8e`](https://github.com/weapp-vite/weapp-vite/commit/96f8e8e0976eb6546025ad16162dccdbccd0e50a) by @sonofmagic
- 📦 **Dependencies** [`88b2d31`](https://github.com/weapp-vite/weapp-vite/commit/88b2d316fe1238ea928abf7d63d0cb63ae29e1e8)
  → `rolldown-require@2.0.7`, `@weapp-vite/web@1.3.2`, `wevu@6.7.7`

## 6.7.6

### Patch Changes

- 🐛 **修复分包 npm 依赖配置在构建阶段污染 `app.json` 的问题。现在 `weapp.npm.subPackages.<root>.dependencies` 与分包 `inlineConfig` 只会保留在内部构建元数据里，不会再被写回最终产物的 `subPackages` / `subpackages` 节点，从而避免生成包含无效字段的 `app.json`；同时补充单测与构建回归断言，继续覆盖 issue #327 相关的分包 npm 输出场景。** [`f141121`](https://github.com/weapp-vite/weapp-vite/commit/f141121d63b9c02172f551ffcfb5ca6e55ce7d80) by @sonofmagic
- 📦 **Dependencies** [`f9d685f`](https://github.com/weapp-vite/weapp-vite/commit/f9d685f58a6747b39e18da98a20de46e07e04f25)
  → `@weapp-vite/volar@2.0.5`, `wevu@6.7.6`

## 6.7.5

### Patch Changes

- 🐛 **修复自动路由 HMR 监听：新增 chokidar 文件监听补偿 Rolldown watcher 不触发新建文件的 watchChange 事件，同时在 `updateCandidateFromFile` 中对 `create` 和 `delete` 事件触发全量重扫，确保路由文件增删后 typed-router 和 app.json 能正确同步更新。** [`b127b5e`](https://github.com/weapp-vite/weapp-vite/commit/b127b5e0e54f223f6e019ece85c99a09e6862cab) by @sonofmagic

- 🐛 **修复 issue #327：补齐 `weapp.npm.mainPackage.dependencies` 与 `weapp.npm.subPackages.<root>.dependencies` 在分包场景下的依赖分配能力。现在可以显式让主包不输出 `miniprogram_npm`，再按分包根目录分别声明应落入各自分包的 npm 依赖，避免依赖串包或主包残留产物；同时补上主包禁用 npm 输出时的缓存兜底逻辑，即使缓存标记未失效但缓存目录已经不存在，也会自动重新构建分包依赖，避免构建阶段因为缺失缓存目录而直接报错。此次改动同步补充了对应单测与 `github-issues` e2e 回归用例。** [#329](https://github.com/weapp-vite/weapp-vite/pull/329) by @sonofmagic

- 🐛 **为 `weapp-vite` 的 npm 构建新增更直观的依赖范围配置：现在可以通过 `weapp.npm.mainPackage.dependencies` 明确控制主包 `miniprogram_npm` 的输出范围，再通过 `weapp.npm.subPackages.<root>.dependencies` 显式声明各分包自己的 npm 依赖集合，让主包和分包的 npm 构建目标一眼可见，也为后续扩展主包 npm 自定义配置预留出清晰结构。此次改动同时补齐了依赖范围变更时的缓存失效与输出目录清理，避免旧的主包或分包 `miniprogram_npm` 残留；普通分包的本地 npm 输出也不再依赖额外实验开关，只要声明 `weapp.npm.subPackages.<root>.dependencies`，就会生成对应分包的 `miniprogram_npm`，并把分包内的 JS `require` 与 JSON `usingComponents` 路径本地化到该分包目录。** [#329](https://github.com/weapp-vite/weapp-vite/pull/329) by @sonofmagic

- 🐛 **升级 `weapp-vite` 的构建链路依赖版本，包含 `rolldown`、`oxc-parser`、`@oxc-project/types` 与 `cac`，并同步更新 `create-weapp-vite` 模板 catalog 中的 `vite`、`vue`、`@vue/compiler-core`、`@types/node` 等依赖版本，使脚手架生成项目与当前工具链版本保持一致。** [`46c34e3`](https://github.com/weapp-vite/weapp-vite/commit/46c34e3ef3ff70f4162601b63825395d662cfec1) by @sonofmagic

- 🐛 **为 weapp-vite 创建的 Vite 实例注入 `config.weappVite` 宿主元信息，并提供配套的检测 helper。这样用户自定义的 Vite 插件可以在 `config` 与 `configResolved` 阶段可靠判断自己当前是运行在 weapp-vite 中，还是普通 Vite 中，同时还能区分 `miniprogram` 与 `web` 两种 weapp-vite 运行面。** [`ae7fb25`](https://github.com/weapp-vite/weapp-vite/commit/ae7fb25d0a557bbb15653ffff684f580c6a6feb4) by @sonofmagic
- 📦 **Dependencies** [`7dda40a`](https://github.com/weapp-vite/weapp-vite/commit/7dda40a4f4a9f0f5e76cfdd3a81bf2fbd5c3a163)
  → `wevu@6.7.5`

## 6.7.4

### Patch Changes

- 🐛 **整合仅影响 weapp-vite 与 create-weapp-vite 的 changeset。** [`3449921`](https://github.com/weapp-vite/weapp-vite/commit/3449921ee8d3ff327ccbbad114ad1984a858781e) by @sonofmagic

  ## 变更摘要
  1. **late-clocks-promise.md**：新增 `weapp.wevu.autoSetDataPick` 编译期开关。开启后会从模板表达式自动提取渲染相关顶层 key，并注入到页面/组件的 `setData.pick`，用于减少非渲染字段参与快照与下发；同时兼容已有 `setData.pick` 配置并进行去重合并。
  2. **six-rivers-cheer.md**：为 weapp-vite 新增 `onPageScroll` 静态性能诊断：在页面脚本编译阶段自动扫描 `onPageScroll` 回调，针对空回调、`setData` 调用以及 `wx.*Sync` 同步 API 调用输出构建期告警，帮助在开发阶段提前发现滚动卡顿风险。 诊断同时接入 wevu 页面特性注入链路与 Vue/JSX transform 链路，并补充对应单测覆盖，确保告警行为稳定且不影响既有注入逻辑。

- 🐛 **整合同时影响 weapp-vite、wevu 与 create-weapp-vite 的 changeset。** [`3449921`](https://github.com/weapp-vite/weapp-vite/commit/3449921ee8d3ff327ccbbad114ad1984a858781e) by @sonofmagic

  ## 变更摘要
  1. **eager-crews-cough.md**：为 `weapp-vite` 新增 `weapp.wevu.preset: 'performance'` 预设，并将 `autoSetDataPick` 与预设联动（可被显式布尔配置覆盖）；同时为 `wevu` 增加 `setData.highFrequencyWarning` 开发态高频调用告警能力（默认关闭，可按阈值开启与调优）。此外同步补充 website 配置与 runtime 文档，明确预设内容、覆盖规则与 FAQ。
  2. **odd-horns-repeat.md**：为 `wevu` 新增 `useUpdatePerformanceListener()` 组合式 API：可在 `setup()` 中注册 `setUpdatePerformanceListener`，并在 `onUnload/onDetached` 自动清理，返回 `stop` 句柄支持手动停止；同时补齐 `SetupContextNativeInstance` 的对应类型桥接与导出覆盖测试。 同时增强 `weapp-vite` 的 `weapp.wevu.preset: 'performance'` 默认值：在保留 `patch + suspendWhenHidden + highFrequencyWarning` 的基础上，默认追加 `diagnostics: 'fallback'`，便于开发态更快定位 `setData` 回退与体积问题，并补齐相关单测与配置注释。
  3. **quiet-donuts-wave.md**：修复 `wevu` 的 `props -> properties` 归一化能力缺口：新增对 `optionalTypes` 与 `observer` 的透传，数组类型会规范化为 `type + optionalTypes`，并在缺失 `type` 时回填 `null` 以贴近小程序 `properties` 语义。同时修复 `weapp-vite` 自动组件元数据提取逻辑，`json.properties` 现在会合并 `type` 与 `optionalTypes` 生成联合类型，避免 typed-components/html custom data 类型信息偏窄。
  4. **rich-foxes-walk.md**：为 `wevu` 新增 `useRouter()` 与 `usePageRouter()`：在 `setup()` 中可直接获取小程序 Router，并优先保持 `this.router / this.pageRouter` 的原生语义。针对基础库低于 `2.16.1` 或实例路由器缺失场景，运行时会自动回退到全局 `wx` 同名路由方法；同时补齐 `SetupContextNativeInstance` 的 `router/pageRouter` 类型声明，并引入可声明合并的 `WevuTypedRouterRouteMap`，支持按项目路由清单收窄 `url` 类型。 `weapp-vite` 的自动路由产物 `typed-router.d.ts` 现已自动注入对 `wevu` 的模块增强：当启用 `autoRoutes` 后，`useRouter()/usePageRouter()` 的 `navigateTo/redirectTo/reLaunch/switchTab` 会继承 `AutoRoutesEntries` 联合类型（并保留相对路径写法），降低路由字符串拼写错误风险。同时 `weapp-vite/auto-routes` 新增 `wxRouter` 导出，提供一组代理到全局路由 API 的类型化方法，便于在业务代码中直接获得路由参数约束。

- 🐛 **修复 `autoRoutes` 生成路由类型在 `defineAppJson` 场景下的 `subPackages` 类型兼容性问题：为 `AutoRoutesSubPackage` 增加字符串索引签名，并在 `typed-router.d.ts` 生成的分包对象字面量中同步注入 `[k: string]: unknown`。修复后，`routes.subPackages` 可直接用于 `defineAppJson({ subPackages })`，避免 `vue-tsc` 报告 TS2769 类型不匹配错误。** [#325](https://github.com/weapp-vite/weapp-vite/pull/325) by @sonofmagic

- 🐛 **修复 `autoRoutes` 生成的 `typed-router.d.ts` 在声明 `wevu/router` 时未先导入原模块的问题。此前 TypeScript 可能将其当作独立模块声明，导致 `useRouter` 等已导出成员在编辑器中被错误标记为不存在。现在生成文件会先 `import 'wevu/router'` 再做模块增强，确保路由类型扩展与原有导出可同时生效，并补充相应测试防回归。** [`0c5fec9`](https://github.com/weapp-vite/weapp-vite/commit/0c5fec972e3f659a19600610b35f31c5a9207f57) by @sonofmagic
- 📦 **Dependencies** [`3449921`](https://github.com/weapp-vite/weapp-vite/commit/3449921ee8d3ff327ccbbad114ad1984a858781e)
  → `@wevu/api@0.2.0`, `wevu@6.7.4`, `@weapp-vite/web@1.3.1`

## 6.7.3

### Patch Changes

- 🐛 **进一步优化小程序动态导入构建链路：在预处理阶段同时移除 `vite:build-import-analysis` 与 `native:import-analysis-build`，避免在小程序产物中注入 `__vitePreload` 包装逻辑。动态导入将直接输出为小程序可用的 `Promise.resolve().then(() => require(...))` 形式，减少运行时代码并规避浏览器预加载分支的潜在兼容性噪音。** [`98906c7`](https://github.com/weapp-vite/weapp-vite/commit/98906c7d418e4ae04173ad33e40bab07dac00ccb) by @sonofmagic

- 🐛 **修复小程序构建中动态导入预加载辅助代码导致的 `__VITE_IS_MODERN__ is not defined` 问题。现在在小程序配置合并阶段默认关闭 `build.modulePreload`，避免注入不适用于小程序运行时的预加载逻辑；若用户显式配置 `build.modulePreload`，仍保持用户配置优先。** [`2201c68`](https://github.com/weapp-vite/weapp-vite/commit/2201c689d263579bda25f5baefb2bfa25ed6c4cf) by @sonofmagic
- 📦 **Dependencies**
  → `wevu@6.7.3`

## 6.7.2

### Patch Changes

- 🐛 **修复 duplicate 分包共享 chunk 在 importer 识别阶段误判自身为主包引用的问题，避免错误回退到主包后出现 `common.js` 自引用与 `rolldown-runtime.js` 相对路径异常。同时补充 issue #317 的单元与 e2e 回归覆盖，确保双分包共享模块产物稳定落在各自分包目录。** [`4dde4fd`](https://github.com/weapp-vite/weapp-vite/commit/4dde4fdfff0a6416e07fef81348bbc30187500a2) by @sonofmagic

- 🐛 **为 `weapp.mcp.autoStart` 的自动启动日志补充了接近 Vite 风格的地址输出（`➜ URL`），便于在终端快速识别 MCP 服务入口；并将自动启动触发范围收敛到开发命令（`dev/serve` 与默认开发启动）。同时新增 `apps/mcp-demo` 的自动启动配置，使执行 `pnpm dev` 时可自动拉起 `http://127.0.0.1:3188/mcp`。** [`25e9cc2`](https://github.com/weapp-vite/weapp-vite/commit/25e9cc2b2c865e9a39f7515a24d8015abf5bba44) by @sonofmagic
- 📦 **Dependencies**
  → `wevu@6.7.2`

## 6.7.1

### Patch Changes

- 🐛 **本次变更主要修复了三类一致性与可维护性问题：一是 `wevu` 构建默认产物此前仅压缩且缺少 sourcemap，不利于排查线上问题，现调整为输出 sourcemap 以提升调试可观测性；二是 `weapp-vite` 侧 `oxc-parser` 与类型依赖升级到同一版本，降低 AST 解析与类型不匹配带来的潜在风险；三是同步更新 workspace catalog 与 `create-weapp-vite` 生成 catalog，避免模板初始化时依赖版本与仓库主线不一致。** [`17f30b1`](https://github.com/weapp-vite/weapp-vite/commit/17f30b169337d5bc015a46841807f964cc1e140f) by @sonofmagic

- 🐛 **修复 `weapp-vite` 包内多处 TypeScript 类型问题，并收敛包级 `tsc` 检查范围到发布源码：** [`3740446`](https://github.com/weapp-vite/weapp-vite/commit/3740446500162e10495ed087e8c6f5c89bbd0f85) by @sonofmagic
  - 修正 npm 打包器中 Babel 导出节点与支付宝 npm 模式的类型不匹配；
  - 修正路由监听事件分支、lib 入口类型回退、作用域插槽平台配置空值判断与共享构建输出回调参数类型；
  - 修正自动导入产物同步时 `outputPath` 缩窄后的可空类型告警；
  - `packages/weapp-vite/tsconfig.json` 排除 `*.test.ts` 与 `test/`，避免测试夹具类型噪音干扰包级 typecheck。

- 🐛 **调整 npm 构建默认压缩策略：`weapp-vite` 的 npm 打包产物默认不再压缩（`build.minify` 默认值从 `true` 改为 `false`），以便在小程序端更容易排查依赖代码问题。若有体积优化需求，仍可通过 `weapp.npm.buildOptions` 显式覆盖为 `minify: true`。** [`e621560`](https://github.com/weapp-vite/weapp-vite/commit/e6215606f17d67a8f6f524c963d35531f184d94e) by @sonofmagic

- 🐛 **修复 npm 重打包场景 sourcemap 错位问题：对于会被 `weapp-vite` 二次打包的普通依赖，不再复制上游入口自带的 sourcemap 到 `miniprogram_npm`，避免出现 `index.js` 与 `index.js.map` 映射不一致。若需要调试 map，应通过 `weapp.npm.buildOptions` 为最终产物显式开启 `build.sourcemap` 生成。** [`e065c65`](https://github.com/weapp-vite/weapp-vite/commit/e065c6579defdb89a81231b97847d2f09c02d0e1) by @sonofmagic
- 📦 **Dependencies** [`8b76120`](https://github.com/weapp-vite/weapp-vite/commit/8b761206940c4e99c1f65b3663898660f448714d)
  → `wevu@6.7.1`

## 6.7.0

### Minor Changes

- ✨ **在 `weapp-vite` 中集成 `@weapp-vite/mcp`：新增 `weapp-vite mcp` CLI 命令用于直接启动 MCP stdio 服务，新增 `weapp-vite/mcp` 程序化导出入口，并补充详细的 MCP 使用文档（启动方式、客户端接入、工具与资源说明、安全边界与排障）。** [`2530a6f`](https://github.com/weapp-vite/weapp-vite/commit/2530a6fb262d106cdfefdd9a36062e9030400f05) by @sonofmagic

- ✨ **为 `weapp-vite` 增加 MCP 自动启动能力并调整默认策略：新增 `weapp.mcp` 配置，默认不自动拉起 MCP 服务（可通过 `autoStart: true` 开启）；同时扩展 `weapp-vite mcp` 命令支持 `streamable-http` 启动参数（host/port/endpoint）。** [`d8050a9`](https://github.com/weapp-vite/weapp-vite/commit/d8050a967743cfa70b7c818ac6fb726a86697282) by @sonofmagic

### Patch Changes

- 🐛 **修复 `weapp-vite/auto-routes` 在页面运行时代码中被别名解析到源码入口时可能触发 Rolldown 崩溃的问题。现在无论通过包名还是别名路径导入，都会统一走 auto-routes 虚拟模块；同时补充相关单测与 `auto-routes-define-app-json` 运行时 e2e 覆盖，确保首页导航链接可稳定渲染。** [`4912425`](https://github.com/weapp-vite/weapp-vite/commit/491242587cd1c15c9fba68eb2b3ec6bcb34b6269) by @sonofmagic
- 📦 **Dependencies** [`a7768a3`](https://github.com/weapp-vite/weapp-vite/commit/a7768a31befe085638950e1dd54bb9da85f2ee50)
  → `@weapp-vite/mcp@1.1.0`, `wevu@6.7.0`

## 6.6.16

### Patch Changes

- 🐛 **修复 auto-routes 在开发模式下对新增页面与目录变更的热更新同步问题：补齐 pages 相关路径变更的兜底重扫逻辑，并修正全量重扫时的候选扫描范围，避免 typed-router 与构建产物在增删改场景下出现漏更新。同步新增并加固 auto-routes HMR 的 e2e 覆盖，验证新增、删除、修改、重建等核心路径。** [`f0dda62`](https://github.com/weapp-vite/weapp-vite/commit/f0dda629ebd785aba358483bae7eeab228102206) by @sonofmagic

- 🐛 **修复 `app.vue` 中 `<script setup>` 的 `defineOptions` 不能引用局部变量或导入变量的问题，并统一增强宏配置提取体验：** [`a1ae4a6`](https://github.com/weapp-vite/weapp-vite/commit/a1ae4a6abe0374644a32d0078085bd662faae641) by @sonofmagic
  - 新增 `defineOptions` 参数静态内联能力，支持引用本地声明与跨文件导入（包含 `weapp-vite/auto-routes` 顶部静态引入场景）。
  - `auto-routes-define-app-json` 示例改为单 `script setup`，同一份 `routes` 同时用于 `defineAppJson` 与运行时 `globalData`。
  - 补充单元测试与 e2e 测试，覆盖 JSON 宏和 `defineOptions` 对局部/导入变量的兼容性与热更新回归。
- 📦 **Dependencies**
  → `wevu@6.6.16`

## 6.6.15

### Patch Changes

- 🐛 **增强 `weapp-vite` CLI 对 `weapp-ide-cli` 的能力复用：现在可直接在 `weapp-vite` 中调用 `preview`、`upload`、`config`、automator 等命令，并新增 `weapp-vite ide <args...>` 命名空间透传入口，方便在脚本与 CI 中统一命令入口。** [`648e2ba`](https://github.com/weapp-vite/weapp-vite/commit/648e2ba893373dc04ac45cc627ca260cfaa9d9a6) by @sonofmagic

- 🐛 **在 `weapp-ide-cli` 中整理并导出了完整命令目录（官方 CLI、automator、config、minidev），新增 `isWeappIdeTopLevelCommand` 判断函数。`weapp-vite` 的 IDE 透传逻辑改为基于该目录判断，仅在命令未被 `weapp-vite` 自身注册且命中 `weapp-ide-cli` 命令目录时才透传执行。** [`83a3e18`](https://github.com/weapp-vite/weapp-vite/commit/83a3e18c07bf9780e1b012a106f217af51cd2123) by @sonofmagic
- 📦 **Dependencies** [`02dc3e8`](https://github.com/weapp-vite/weapp-vite/commit/02dc3e84674222e6769b975a96c8943dc33d4b52)
  → `weapp-ide-cli@5.1.0`, `wevu@6.6.15`

## 6.6.14

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.6.14`

## 6.6.13

### Patch Changes

- 🐛 **upgrade "vite": "8.0.0-beta.16" and "rolldown": "1.0.0-rc.6"** [`dfb47d7`](https://github.com/weapp-vite/weapp-vite/commit/dfb47d7c8b5699fe25c066803890e6611d8e6d68) by @sonofmagic
- 📦 **Dependencies** [`6742994`](https://github.com/weapp-vite/weapp-vite/commit/6742994ffd0a3c522d1e527e0d90e4863a2d853c)
  → `wevu@6.6.13`

## 6.6.12

### Patch Changes

- 📦 **Dependencies** [`788a4e0`](https://github.com/weapp-vite/weapp-vite/commit/788a4e080a95524207754bd29316a1504c26b195)
  → `wevu@6.6.12`

## 6.6.11

### Patch Changes

- 📦 **Dependencies** [`75121bd`](https://github.com/weapp-vite/weapp-vite/commit/75121bd3642c5b916d7f7e45094f365c7a834509)
  → `wevu@6.6.11`

## 6.6.10

### Patch Changes

- 🐛 **修复 `wevu` 运行时的多平台条件裁剪链路：统一通过 `import.meta.env.PLATFORM` 选择小程序全局对象（`tt/my/wx`），并将相关 runtime 入口（组件定义、App 注册、hooks、template refs、页面生命周期）改为走平台适配层，避免非目标平台分支进入最终产物。同时补充 `weapp-vite` npm 构建 define 透传与 e2e 覆盖，分别验证 `wevu` 位于 `devDependencies` 与 `dependencies` 时的构建行为与平台输出。** [`b248a4a`](https://github.com/weapp-vite/weapp-vite/commit/b248a4a6e04dc12dd190fa1b29b615191ed3be87) by @sonofmagic
- 📦 **Dependencies** [`b248a4a`](https://github.com/weapp-vite/weapp-vite/commit/b248a4a6e04dc12dd190fa1b29b615191ed3be87)
  → `wevu@6.6.10`

## 6.6.9

### Patch Changes

- 📦 **Dependencies**
  → `wevu@6.6.9`

## 6.6.8

### Patch Changes

- 🐛 **修复 `weapp-vite` 在 Vue SFC 模板中引用外部 `wxs` 文件时的产物缺失问题：调整 `wxs` 资源收集与发射时机，补充对 `generateBundle` 阶段 `wxml` 资产的依赖扫描，并兼容 `wxs` / `sjs` / `import-sjs` 标签，确保 `<wxs ... />` 与 `<wxs ...></wxs>` 两种写法均可自动输出到 `dist`。** [`8af1a5d`](https://github.com/weapp-vite/weapp-vite/commit/8af1a5defdb8fe0f662c0d203032867d4500eee0) by @sonofmagic
  - 同时移除 `weapp-vite-wevu-tailwindcss-tdesign-retail-template` 中的 `copy-wxs-sidecar` 构建兜底插件，改为完全依赖 `weapp-vite` 核心链路自动处理 `wxml` 引入的 `wxs` 文件，避免模板侧重复拷贝逻辑。
- 📦 **Dependencies** [`94a3deb`](https://github.com/weapp-vite/weapp-vite/commit/94a3deb91ab05006a54d7562b6262f0e4f7f67de)
  → `wevu@6.6.8`

## 6.6.7

### Patch Changes

- 🐛 **修复了 dev 模式下新增 SFC 组件可能无法被自动引入及时识别的问题，并补充自动引入与热更新的多平台集成测试覆盖（weapp、alipay、tt），确保页面首次引用新增组件时 `usingComponents` 能稳定更新。与此同时在 CI 中新增对应的平台矩阵任务，持续防止该类回归。** [`69bc2a2`](https://github.com/weapp-vite/weapp-vite/commit/69bc2a20a13a1752e245938d32c8cdd7040e2dbc) by @sonofmagic

- 🐛 **修复分包之间共享 chunk 的跨包引用问题：当分包 `common.js` 被其他分包引用时，构建阶段会在目标分包生成本地副本并重写 `rolldown-runtime.js` 与其他静态依赖路径，避免微信开发者工具运行时报出 `module is not defined`。** [`972cc30`](https://github.com/weapp-vite/weapp-vite/commit/972cc3006f35383d61e0df444c4890495a7fcef8) by @sonofmagic
  - 同时补充 `tdesign-miniprogram-starter-retail` 全页面可访问的 IDE E2E 用例，并增强分类侧栏组件在子组件解绑场景下的方法调用容错，确保默认配置下页面访问更稳定。

- 🐛 **修复分包页面在微信开发者工具中可能出现 `rolldown-runtime.js` 跨包引用失败的问题。构建时会为相关分包生成本地 runtime 并重写引用路径，避免出现“module is not defined”类报错，提升分包项目在真机与开发者工具中的运行稳定性。** [`d945975`](https://github.com/weapp-vite/weapp-vite/commit/d945975553c443054a2e5fae8881d7337705abd8) by @sonofmagic

- 🐛 **upgrade vite and rolldown** [`8c74c6f`](https://github.com/weapp-vite/weapp-vite/commit/8c74c6f44e0f9b22c89f7b067a1c6a37172b94e2) by @sonofmagic
- 📦 **Dependencies**
  → `wevu@6.6.7`

## 6.6.6

### Patch Changes

- 🐛 **修复 wevu 与 weapp-vite 在 `v-for` 场景下内联事件对象参数的响应式丢失问题：`@tap="updateQuantity(item, -1)"` 传入的 `item` 会恢复为源列表引用，方法内直接修改对象字段可正确触发视图更新。同时补齐 patch 模式下对 ref/reactive 子根变更的调度与回退映射，避免事件逻辑执行但 UI 不刷新的情况。** [`cfcb6b9`](https://github.com/weapp-vite/weapp-vite/commit/cfcb6b9e6a869f038033a2240e2d9a073fc0a903) by @sonofmagic
- 📦 **Dependencies** [`cfcb6b9`](https://github.com/weapp-vite/weapp-vite/commit/cfcb6b9e6a869f038033a2240e2d9a073fc0a903)
  → `wevu@6.6.6`

## 6.6.5

### Patch Changes

- 🐛 **修复 `auto-routes` 生成类型与 `defineAppJson` 的兼容性问题：`AutoRoutesPages`、`AutoRoutesEntries`、`AutoRoutesSubPackages` 改为非 `readonly` tuple，同时保持路由字面量推断精度，确保 `defineAppJson({ pages: routes.pages })` 在 TypeScript 下无需 `as string[]` 即可通过类型检查。** [`093a939`](https://github.com/weapp-vite/weapp-vite/commit/093a93932ff4424e30f4a8c4c100ccafba41aa09) by @sonofmagic
  补充对应回归测试：
  - 新增 `auto-routes` d.ts 生成器单元测试，覆盖 tuple 输出与 `readonly` 回归。
  - 新增 `tsd` 用例，覆盖默认导入与具名导入，并校验非法 `pages` 类型报错。
  - 新增 e2e fixture 与构建/类型检查用例，验证 `weapp-vite build`、`vue-tsc --noEmit` 及产物 `app.json` 路由内容。

- 🐛 **修复 issue #297：模板插值与部分指令中的函数调用表达式不再直接下放到 WXML，而是自动回退为 JS 运行时绑定计算，避免 `{{ sayHello() }}` 在小程序中渲染为空。** [`6f72327`](https://github.com/weapp-vite/weapp-vite/commit/6f72327548f3defdaee6ff6fd395a793ccb16a2d) by @sonofmagic
  - 同时补充单元、集成与 e2e 测试，覆盖插值、`v-text`、`v-bind`、`v-if`、`v-for` 等调用表达式场景，确保回归稳定。
- 📦 **Dependencies** [`67d333e`](https://github.com/weapp-vite/weapp-vite/commit/67d333e05fa999e9bc15595b30987859c4f10621)
  → `@weapp-vite/web@1.3.0`, `wevu@6.6.5`

## 6.6.4

### Patch Changes

- 🐛 **chore(依赖)：升级 rolldown 到 1.0.0-rc.4，升级 vite 到 8.0.0-beta.14。** [`5aae454`](https://github.com/weapp-vite/weapp-vite/commit/5aae454c219bbbb5f0ef206f63c9a7d6d42c8248) by @sonofmagic
- 📦 **Dependencies** [`8d2d7f7`](https://github.com/weapp-vite/weapp-vite/commit/8d2d7f7e72d3da5a10fa14e5b66370f739eaf752)
  → `wevu@6.6.4`, `weapp-ide-cli@5.0.4`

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

- 📦 **Dependencies** [`d84b693`](https://github.com/weapp-vite/weapp-vite/commit/d84b6937e2fd8189070348733f198bf3cc20017a)
  → `wevu@6.6.3`

## 6.6.2

### Patch Changes

- 📦 **Dependencies**
  → `wevu@2.1.11`

## 6.6.1

### Patch Changes

- 🐛 **fix class/style runtime stability for dynamic class expressions and scoped-slot v-for cases** [`2be2749`](https://github.com/weapp-vite/weapp-vite/commit/2be27498a498fb1e85c5533cc521eb42bdad2ba8) by @sonofmagic
  - 为 class/style 的 JS 运行时计算增加表达式异常保护，避免在 `v-if` 守卫与列表项暂不可用时中断渲染
  - 修复 scoped slot 虚拟模块在 class 计算代码中缺失 `unref` 导入的问题
  - 补充相关单元测试与 e2e 回归用例，覆盖 `v-for` 动态 class 与 `root.a` 这类场景
- 📦 **Dependencies**
  → `wevu@2.1.10`

## 6.6.0

### Minor Changes

- ✨ **将 Vue 模板 `:class` / `:style` 的默认运行时从 `auto` 调整为 `js`，减少“WXS 模式下表达式级回退到 JS”带来的行为分岔，提升不同表达式形态下的一致性与可预期性。** [`65f9f13`](https://github.com/weapp-vite/weapp-vite/commit/65f9f131549181dcb23ac3f2767970663bd6c3c7) by @sonofmagic
  同时保留 `auto` / `wxs` 可选策略：
  - `auto` 仍会在平台支持 WXS 时优先使用 WXS，否则回退 JS。
  - `wxs` 在平台不支持时仍会回退 JS 并输出告警。

  更新了对应的配置类型注释与文档示例，明确默认值为 `js`。

### Patch Changes

- 📦 **Dependencies**
  → `wevu@2.1.9`

## 6.5.4

### Patch Changes

- 🐛 **fix: weapp-vite open 场景在微信登录失效时增加友好提示与按键重试。** [`0e27865`](https://github.com/weapp-vite/weapp-vite/commit/0e2786529c0b3280d1682a0707d131c2ec65fb23) by @sonofmagic
  - `weapp-vite dev -o` / `weapp-vite open` 调用 IDE 时，命中 `code: 10` 或 `需要重新登录` 会给出明确提示。
  - 支持按 `r` 重试，按 `q`、`Esc` 或 `Ctrl+C` 取消。
  - 补充 `openIde` 与重试辅助函数单元测试，覆盖重试成功、取消和非登录错误分支。

- 🐛 **refactor: 提炼微信 IDE 登录失效重试逻辑，减少跨包重复实现。** [`ff78c39`](https://github.com/weapp-vite/weapp-vite/commit/ff78c394a29766497a7da57f46a2b394fbfc82d6) by @sonofmagic
  - `weapp-ide-cli` 对外导出登录失效识别与按键重试 helper。
  - `weapp-vite` 的 `open/dev -o` 逻辑改为复用 `weapp-ide-cli` helper，不再维护重复副本。
  - 清理 `weapp-vite` 本地重复重试模块，并更新单测 mock 到统一导出入口。

- 🐛 **feat: 统一 CLI 终端染色入口到 logger colors。** [`f7f936f`](https://github.com/weapp-vite/weapp-vite/commit/f7f936f1884cf0e588764132bf7f280d5d22bf41) by @sonofmagic
  - `@weapp-core/logger` 新增 `colors` 导出（基于 `picocolors`），作为统一终端染色能力。
  - 对齐 `packages/*/src/logger.ts` 适配层，统一通过本地 `logger` 入口透传 `colors`。
  - 后续 CLI 代码可统一使用 `from '../logger'`（或 `@weapp-core/logger`）进行染色，避免分散依赖与手写 ANSI。
  - 本次发布包含 `weapp-vite`，同步 bump `create-weapp-vite` 以保持脚手架依赖一致性。

- 🐛 **fix: 支持小程序事件修饰符 `.stop` 并完善修饰符校验与测试矩阵。** [`eef1eec`](https://github.com/weapp-vite/weapp-vite/commit/eef1eec1a5d73feaa8e82a74ebf4b5d7270159aa) by @sonofmagic
  - 模板编译器将 `@tap.stop` 视为阻止冒泡语义，输出 `catchtap`（含捕获组合输出 `capture-catch:tap`）。
  - WXML 扫描链路同步支持 `.stop`，与 `.catch/.capture/.mut` 前缀决策保持一致。
  - ESLint `vue/valid-v-on` 放行 weapp 场景常用修饰符，避免 `@tap.catch/@tap.mut/@tap.capture` 误报。
  - 补充编译与扫描单元测试矩阵，覆盖 `stop/catch/capture/mut` 及与 Vue 常见修饰符组合场景。

- 🐛 **chore: 统一 CLI 中优先级输出风格与终端染色。** [`51735d0`](https://github.com/weapp-vite/weapp-vite/commit/51735d05925951eb9dc99a5f88a555178f845021) by @sonofmagic
  - `weapp-ide-cli`：补齐 `colors` 相关测试 mock，确保配置解析与 `minidev` 安装提示在新增染色后行为稳定。
  - `weapp-vite`：对齐 `openIde` 重试提示日志级别（`error/warn/info`），并统一通过 `logger.colors` 做重点信息高亮。
  - `weapp-vite`：优化运行目标、构建完成、分析结果写入等高频输出，统一命令/路径/URL 的染色展示。
  - 包含 `weapp-vite` 变更，按仓库约定同步 bump `create-weapp-vite`。

- 🐛 **fix: 优化 CLI 高优先级输出一致性与机器可读性。** [`5bc7afb`](https://github.com/weapp-vite/weapp-vite/commit/5bc7afb8ad3a425334f3d348bd86162184bbdfcf) by @sonofmagic
  - `weapp-vite analyze --json` 在 JSON 输出模式下默认静默平台提示，避免污染标准输出。
  - `weapp-vite open` 登录失效重试提示改为复用 `weapp-ide-cli` 的统一格式化 helper。
  - `create-weapp-vite` CLI 错误输出改为统一 logger，并区分“取消创建”和“创建失败”。
- 📦 **Dependencies** [`ff78c39`](https://github.com/weapp-vite/weapp-vite/commit/ff78c394a29766497a7da57f46a2b394fbfc82d6)
  → `weapp-ide-cli@5.0.3`, `@weapp-core/logger@3.1.0`, `wevu@2.1.8`

## 6.5.3

### Patch Changes

- 🐛 **fix(alipay): 兼容 antd-mini 文档的 `antd-mini/es/*` 组件路径。** [`fcb33fb`](https://github.com/weapp-vite/weapp-vite/commit/fcb33fbfaea80fb590427a56e5111b3e67fe7112) by @sonofmagic
  - 支付宝 `node_modules` npm 模式下，miniprogram 包构建时会同步复制包内 `es/` 目录到产物，避免 `usingComponents` 指向 `antd-mini/es/*` 时找不到组件文件。
  - 修复支付宝 npm 缓存命中时的重建判定：当源包存在 `es/` 但缓存产物缺失时，会自动触发重建，避免继续复用旧产物。
  - `alipay-antd-mini-demo` 示例切换为 antd-mini 文档一致写法：`usingComponents` 使用 `antd-mini/es/Button/index`。

- 🐛 **fix: 修复多平台（尤其支付宝）编译兼容与 `wpi` 注入问题。** [`89acadd`](https://github.com/weapp-vite/weapp-vite/commit/89acadd1016f14b1df249a13989ae2791fa4e43e) by @sonofmagic
  - 模板转换增强：支付宝产物支持 `wx:* -> a:*`、`bind/catch` 事件映射到 `on*/catch*`，并将 PascalCase 组件标签与 `usingComponents` key 归一化为 kebab-case。
  - JS 目标兼容增强：支付宝在未显式配置 `build.target` 时默认降级到 `es2015`，避免可选链等语法在开发者工具中报错。
  - `injectWeapi` 注入增强：在显式开启 `replaceWx: true` 时，编译阶段自动把 `wx/my` API 调用重写为统一 `wpi` 访问，且运行时不再依赖 `globalThis`，兼容支付宝环境。
  - 默认行为保持不变：`injectWeapi.replaceWx` 仍默认关闭，需要在项目中显式开启。

- 🐛 **fix: 修复 class/style helper 在微信与支付宝脚本模块语法差异下的兼容回归。** [`6e7c559`](https://github.com/weapp-vite/weapp-vite/commit/6e7c55998303f0c50857f439becae8e30e3615d6) by @sonofmagic
  - `@wevu/compiler` 的 class/style helper 改为按脚本扩展名分支生成：
    - `.wxs` 保持 `module.exports`、`Array.isArray` 与 `String.fromCharCode` 路径，恢复微信端行为。
    - `.sjs` 继续使用 `export default`，并避免 `Array` / `String.fromCharCode` 等在支付宝 SJS 下受限的标识符。
  - `weapp-vite` 补充对应单测断言，分别覆盖 `wxs` 与 `sjs` helper 输出约束。
  - 在 `e2e-apps/wevu-runtime-e2e` 新增 `pages/class-style/index.vue`，补充 class/style 多形态绑定示例，并同步 `weapp/alipay/tt` e2e 快照，防止后续回归。

- 🐛 **fix: `injectWeapi` 不再生成 `weapp-vite.weapi.d.ts`，并将 `wpi` 全局类型并入 `weapp-vite/client`，避免用户手动修改 `tsconfig` include。** [`685cd70`](https://github.com/weapp-vite/weapp-vite/commit/685cd70a59c05f6054ee61d81b814b7cdc57c48a) by @sonofmagic

- 🐛 **fix: 修复支付宝平台 npm 构建与 scoped slot 兼容问题。** [`2cf1f5c`](https://github.com/weapp-vite/weapp-vite/commit/2cf1f5c73a80c5d2f9c1c22aa396a1c47f599e02) by @sonofmagic
  - 支付宝平台下对小程序 npm 包增加稳定转换：模板后缀/语法映射、ESM 到 CJS 转换、嵌套依赖提升与缓存自修复，避免 `cannot resolve module`、`unknown is outside of the project` 等报错。
  - 支付宝平台下为 `componentGenerics` 自动补齐默认占位组件，并在构建产物中自动发出占位组件文件，修复 `componentGenerics ... 必须配置默认自定义组件`。
  - 优化 scoped slot 子组件 `usingComponents` 收敛逻辑，仅保留模板实际依赖，减少无效引用与平台差异问题。

- 🐛 **feat: 支持支付宝平台 npm 目录策略切换，并默认使用 `node_modules`。** [`28123ac`](https://github.com/weapp-vite/weapp-vite/commit/28123acad176ced6ea6ace113ac0161a2bf49115) by @sonofmagic
  - 新增 `weapp.npm.alipayNpmMode` 配置，支持 `node_modules` 与 `miniprogram_npm` 两种模式。
  - 默认策略切换为 `node_modules`，更贴近支付宝小程序 npm 管理语义。
  - 统一支付宝平台 `usingComponents` 与 JS `require` 的 npm 引用改写逻辑，确保与目录策略一致。
  - npm 构建与输出清理流程按策略保留对应目录，避免缓存与产物目录错配。

- 🐛 **fix(alipay): 按脚本扩展名生成 class/style helper 导出语法。** [`ba941e7`](https://github.com/weapp-vite/weapp-vite/commit/ba941e77e8dceaba9ba8acc9ecec0acc348604b1) by @sonofmagic
  - 当 helper 输出为 `.sjs` 时，使用 `export default` 导出，避免支付宝 SJS 对 `module` 标识符限制导致的编译错误。
  - 当 helper 输出为 `.wxs` 时，继续使用 `module.exports`，保持微信等平台兼容行为不变。
  - weapp-vite 在发出 class/style helper 时，改为显式传入当前脚本扩展名，确保不同平台走对应导出策略。

- 🐛 **feat: 支持支付宝平台一键打开 IDE，并优化 lib-mode 测试产物稳定性。** [`f46e69c`](https://github.com/weapp-vite/weapp-vite/commit/f46e69cbb7c6aef720d1ace6aa58916e0d28dc1a) by @sonofmagic
  - `weapp-ide-cli` 新增 `open --platform alipay` 分流能力，自动转发到 `minidev ide`。
  - `weapp-vite` 新增 `open --platform <platform>`，且在 `dev/build --open -p alipay` 场景自动走支付宝 IDE 打开链路。
  - `weapp-vite` 的 `injectWeapi` 在 app 注入阶段新增原生平台 API 兜底探测，避免支付宝环境下 `wpi` 未绑定原生 `my` 导致 `setClipboardData:fail method not supported`。
  - `weapp-vite` 在多平台模式下针对支付宝平台优化 npm 输出目录推导：若未手动配置 `packNpmRelationList`，会基于 `mini.project.json` 的 `miniprogramRoot` 计算 npm 输出目录，避免 npm 产物错误写入项目根目录。
  - `weapp-vite` 的 `lib-mode` 测试改为写入临时输出目录，避免每次单测改写 fixture 内的 `.d.ts` 文件。

- 🐛 **feat: 完善支付宝示例与模板脚本模块兼容。** [`b474b9a`](https://github.com/weapp-vite/weapp-vite/commit/b474b9ade95d3430c11256f41d665bc14e268875) by @sonofmagic
  - 在 `apps/alipay-antd-mini-demo` 新增 wevu SFC 页面示例，并补充首页跳转入口。
  - 修复支付宝模板脚本模块标签转换，统一输出 `import-sjs` 并映射 `from/name` 属性，避免开发者工具报 `<sjs>` 不存在。
  - 同步完善 wxml/nmp builder 相关测试，覆盖支付宝脚本模块转换链路。
- 📦 Updated 5 dependencies [`6e7c559`](https://github.com/weapp-vite/weapp-vite/commit/6e7c55998303f0c50857f439becae8e30e3615d6)

## 6.5.2

### Patch Changes

- 🐛 **支持在 App 入口可选注入 @wevu/api 的 wpi，且仅在启用时生成全局类型提示与可选 wx 替换配置（默认关闭，需显式开启）。** [`21e2d6f`](https://github.com/weapp-vite/weapp-vite/commit/21e2d6f2eec95502a0eb6e4f0d911a327e180478) by @sonofmagic

- 🐛 **lib 模式默认生成 dts，支持 .vue/wevu SFC，并修复 rolldown dts 输出命名冲突；新增 internal 模式生成 Vue SFC dts（vue-tsc 作为可选后备），同时导出 WevuComponentConstructor 以保障声明生成。** [`7ac4a68`](https://github.com/weapp-vite/weapp-vite/commit/7ac4a688e88e21192cf0806ca041db0773ac3506) by @sonofmagic
- 📦 Updated 4 dependencies [`caa9ca5`](https://github.com/weapp-vite/weapp-vite/commit/caa9ca54f2453357a56cf2a433404498bacbd206)

## 6.5.1

### Patch Changes

- 🐛 **完善中文 JSDoc 与类型提示，提升 dts 智能提示体验。** [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f) by @sonofmagic
- 📦 Updated 10 dependencies [`f2d613f`](https://github.com/weapp-vite/weapp-vite/commit/f2d613fcdafd5de6bd145619f03d12b0b465688f)

## 6.5.0

### Minor Changes

- ✨ **Miscellaneous improvements** [`c4d3abb`](https://github.com/weapp-vite/weapp-vite/commit/c4d3abb8e4642dc38fa9a47efc7ac26b41703db1) by @sonofmagic
  - 新增共享 chunk 的配置能力，并在构建阶段仅使用 rolldown（忽略 rollupOptions）。
  - web 插件在未扫描模板列表时也可直接转换 wxml。

- ✨ **Miscellaneous improvements** [`737cc22`](https://github.com/weapp-vite/weapp-vite/commit/737cc220cd44cd0cf1ec6597fc80d1efbf47b9a1) by @sonofmagic
  - 新增 weapp.lib 库模式，用于按入口打包组件/模块，并支持自动生成组件 JSON。

### Patch Changes

- 🐛 **升级多处依赖版本（Babel 7.29、oxc-parser 0.112、@vitejs/plugin-vue 6.0.4 等）。** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628) by @sonofmagic
  - 同步模板与示例的 tdesign-miniprogram、weapp-tailwindcss、autoprefixer 等版本，确保脚手架默认依赖一致。
- 📦 **Dependencies** [`8143b97`](https://github.com/weapp-vite/weapp-vite/commit/8143b978cc1bbc41457411ffab007ef20a01f628)
  → `@weapp-vite/web@1.2.1`, `rolldown-require@2.0.3`, `wevu@2.1.4`

## 6.4.7

### Patch Changes

- 🐛 **修复 Vue SFC `<style>` 中 `@import` 相对路径解析基准错误，确保按当前 SFC 目录解析。** [`2e218e6`](https://github.com/weapp-vite/weapp-vite/commit/2e218e69812a5795231b6e718daed585cd37f29f) by @sonofmagic

## 6.4.6

### Patch Changes

- 🐛 **修复 Windows 下 Vue `<style>` 请求带 `?query` 导致的路径读取错误，改用虚拟 ID 并在解析时还原真实路径。** [`eed307c`](https://github.com/weapp-vite/weapp-vite/commit/eed307c73c431809284a6515f1ee4fe977af2863) by @sonofmagic

## 6.4.5

### Patch Changes

- 🐛 **修复 Windows 下 .vue 样式虚拟请求解析导致的构建报错，并改进 /@fs 与路径分隔符处理（含 WXS/WXML 与缓存 key）以提升跨平台兼容性。** [`0d7f854`](https://github.com/weapp-vite/weapp-vite/commit/0d7f854d4bbcb544ada423137747a0a898e21308) by @sonofmagic
- 📦 **Dependencies** [`0f4dcbf`](https://github.com/weapp-vite/weapp-vite/commit/0f4dcbf91630b3c0222ac5602b148ee5d500dd17)
  → `rolldown-require@2.0.2`, `wevu@2.1.3`

## 6.4.4

### Patch Changes

- 🐛 **升级依赖版本：rolldown 至 1.0.0-rc.2、vite 至 8.0.0-beta.10。** [`aca8b62`](https://github.com/weapp-vite/weapp-vite/commit/aca8b62241f1e735bb159c13c26d925718e81a3f) by @sonofmagic

- 🐛 **将 Vue SFC 与 wevu 编译逻辑迁移到 `@wevu/compiler`，由 `wevu/compiler` 统一导出，`weapp-vite` 改为使用新编译器入口并清理重复实现。** [`5b1b6c3`](https://github.com/weapp-vite/weapp-vite/commit/5b1b6c33746417911cc4490ce47967fb510171ce) by @sonofmagic
- 📦 **Dependencies** [`5b1b6c3`](https://github.com/weapp-vite/weapp-vite/commit/5b1b6c33746417911cc4490ce47967fb510171ce)
  → `wevu@2.1.2`

## 6.4.3

### Patch Changes

- 🐛 **支持内联事件参数使用动态表达式，并兼容小程序侧数组参数传递。** [`8940c7f`](https://github.com/weapp-vite/weapp-vite/commit/8940c7fd87b6153137ca9b33b8d0925a4b592c4e) by @sonofmagic

- 🐛 **支持内联事件表达式在编译期生成执行器，保证复杂参数调用在小程序运行时可用。** [`9c90f7b`](https://github.com/weapp-vite/weapp-vite/commit/9c90f7b6777374aaf54ee4b5955a4b01209acc0f) by @sonofmagic

- 🐛 **修复作用域插槽生成规则与样式隔离默认值，更新 e2e 运行与展示配置并补齐小程序类型定义。** [`53c2b8a`](https://github.com/weapp-vite/weapp-vite/commit/53c2b8a5f25e59d621d6dac5018b56352aaa785f) by @sonofmagic
- 📦 **Dependencies** [`8940c7f`](https://github.com/weapp-vite/weapp-vite/commit/8940c7fd87b6153137ca9b33b8d0925a4b592c4e)
  → `wevu@2.1.1`

## 6.4.2

### Patch Changes

- 🐛 **scoped slot 组件生成的 JSON 现在会应用 json.defaults.component 并遵循 mergeStrategy，方便统一设置 styleIsolation。** [`a5b96ae`](https://github.com/weapp-vite/weapp-vite/commit/a5b96aef3fc7fa6ecc719ab6adc2e374f1f74e3a) by @sonofmagic

- 🐛 **仅在 v-slot 传递作用域参数时生成 scoped slot 组件，普通具名插槽回退为原生 slot；新增 weapp.vue.template.scopedSlotsRequireProps 配置以切换旧行为。** [`a97099c`](https://github.com/weapp-vite/weapp-vite/commit/a97099cdfa28362b13481758405cda8961858b39) by @sonofmagic

- 🐛 **新增组件选项 `setupLifecycle`（`created` / `attached`），并将默认执行时机改为 `attached`，以便 setup 拿到外部传入的 props；同时 weapp-vite 类型对齐该配置。** [`5c42bd3`](https://github.com/weapp-vite/weapp-vite/commit/5c42bd34cac020dc6d6bd094b6b45e78cdb6a53c) by @sonofmagic
- 📦 **Dependencies** [`5c42bd3`](https://github.com/weapp-vite/weapp-vite/commit/5c42bd34cac020dc6d6bd094b6b45e78cdb6a53c)
  → `wevu@2.1.0`

## 6.4.1

### Patch Changes

- 🐛 **修复路径规范化处理，增强 Windows/Linux/macOS 的兼容性。** [`ef8b0a6`](https://github.com/weapp-vite/weapp-vite/commit/ef8b0a6dfa934c43fb218b3479426070afac8acc) by @sonofmagic

- 🐛 **稳定模板 watch rebuild 测试，避免复制 node_modules 触发随机失败，并补齐测试类型定义。** [`556d45d`](https://github.com/weapp-vite/weapp-vite/commit/556d45dc74a646da65046ad8dae4043ff53a6f26) by @sonofmagic

- 🐛 **修复 Windows 下脚本改动不触发热更新的问题，并补充模板 watch rebuild 测试。** [`50cae1b`](https://github.com/weapp-vite/weapp-vite/commit/50cae1b62e63d24cf7cdb2babf185a283af81b29) by @sonofmagic
- 📦 **Dependencies** [`a6e3ba8`](https://github.com/weapp-vite/weapp-vite/commit/a6e3ba8be6c22dcfbf2edbfa9c977f8a39aef119)
  → `wevu@2.0.2`

## 6.4.0

### Minor Changes

- ✨ **multiPlatform 改为使用 `config/<platform>/project.config.json` 目录约定，禁用 `--project-config` 覆盖，并在构建时同步复制平台配置目录到产物根目录。** [`3c9113d`](https://github.com/weapp-vite/weapp-vite/commit/3c9113d2945c1ebbece9f85b5b914ca975d2e837) by @sonofmagic

- ✨ **新增 multiPlatform 多平台配置支持，允许按平台加载 `project.config` 并支持 `--project-config` 覆盖路径。** [`763e936`](https://github.com/weapp-vite/weapp-vite/commit/763e9366831f17042592230d7f0d09af9df53373) by @sonofmagic
  - 补充 `LoggerConfig`/`WeappWebConfig` 的 JSDoc 示例，提升 IDE 提示体验。 避免 rolldown-require 在配置 `codeSplitting` 时触发 `inlineDynamicImports` 的警告。

### Patch Changes

- 🐛 **支持按平台读取对应的项目配置文件名（如 `mini.project.json`、`project.swan.json`），并同步多平台示例配置目录结构。** [`e56da93`](https://github.com/weapp-vite/weapp-vite/commit/e56da9360230735055c513f1e6b5a8bd99ad892e) by @sonofmagic

- 🐛 **修复多平台构建时 `dist` 输出与 `project.config` 同步路径不一致的问题，统一将 `miniprogramRoot=dist` 映射为 `dist/<platform>/dist` 并自动复制平台 `project.config`。** [`9a99f4c`](https://github.com/weapp-vite/weapp-vite/commit/9a99f4c4b249c97bf76733027307028f9c5c5d68) by @sonofmagic
  - 显式禁用 `inlineDynamicImports` 以避免 `codeSplitting` 下的警告。

- 🐛 **开发态构建结束后可自动 touch `app.wxss` 以触发微信开发者工具热重载（检测 weapp-tailwindcss）。** [`f428178`](https://github.com/weapp-vite/weapp-vite/commit/f428178aa44a07e48f33f5aaa9f5e875440bd6db) by @sonofmagic

- 🐛 **调整 Web 默认输出目录为 `dist/web`，并确保 Web 构建 `outDir` 不被小程序构建配置覆盖。** [`742eb8f`](https://github.com/weapp-vite/weapp-vite/commit/742eb8f321aa02cadac4ec3b91753d7cf8d653ce) by @sonofmagic
- 📦 **Dependencies** [`763e936`](https://github.com/weapp-vite/weapp-vite/commit/763e9366831f17042592230d7f0d09af9df53373)
  → `@weapp-core/logger@3.0.2`, `rolldown-require@2.0.1`, `wevu@2.0.1`

## 6.3.6

### Patch Changes

- 🐛 **完善多平台模板与脚本模块的输出后缀适配，并同步 JSON 产物扩展名处理。** [`31e4d25`](https://github.com/weapp-vite/weapp-vite/commit/31e4d2520f89e57bc1e06561c57351aa18f635bb) by @sonofmagic

- 🐛 **chore: 升级 rolldown -> 1.0.0-rc.1, vite -> 8.0.0-beta.9** [`4b58db7`](https://github.com/weapp-vite/weapp-vite/commit/4b58db76983ca19a8aa232e7b35d88e6ef2896ce) by @sonofmagic

## 6.3.5

### Patch Changes

- 📦 **Dependencies** [`158306b`](https://github.com/weapp-vite/weapp-vite/commit/158306b75191040ecbdef846e66e9f6e49036d19)
  → `wevu@2.0.0`

## 6.3.4

### Patch Changes

- 📦 **Dependencies** [`ecf7436`](https://github.com/weapp-vite/weapp-vite/commit/ecf7436d8c22a4827cbb26410eb6153156cfc796)
  → `wevu@1.3.0`

## 6.3.3

### Patch Changes

- 📦 **Dependencies** [`775e89d`](https://github.com/weapp-vite/weapp-vite/commit/775e89d64484bc3052204c1ed73a9549d7359093)
  → `wevu@1.2.1`, `@weapp-vite/web@1.2.0`

## 6.3.2

### Patch Changes

- 📦 **Dependencies** [`e592907`](https://github.com/weapp-vite/weapp-vite/commit/e59290771ae1f152b421b10e5960d486023ccbb6)
  → `wevu@1.2.0`

## 6.3.1

### Patch Changes

- 📦 **Dependencies** [`ff5930b`](https://github.com/weapp-vite/weapp-vite/commit/ff5930b162f79436e74430f2820fa3b7e27a4eed)
  → `wevu@1.1.4`

## 6.3.0

### Minor Changes

- ✨ **新增 Web 模式的 --host CLI 参数，并增强 Web 编译期组件标签映射与属性绑定，提升 H5 运行时的交互兼容性。** [`f38965c`](https://github.com/weapp-vite/weapp-vite/commit/f38965c654802dfb5a415d7f85e88c079bdb85b9) by @sonofmagic

### Patch Changes

- 🐛 **新增日志配置能力：支持全局 `logger.level` 与按 tag 的 `logger.tags` 过滤，并在 weapp-vite 配置中暴露 `weapp.logger`（npm 日志改由 tag 控制）。** [`13703f5`](https://github.com/weapp-vite/weapp-vite/commit/13703f5ca6010df78f5d08a2a9d4dbed4c5ccea4) by @sonofmagic
- 📦 **Dependencies** [`13703f5`](https://github.com/weapp-vite/weapp-vite/commit/13703f5ca6010df78f5d08a2a9d4dbed4c5ccea4)
  → `@weapp-core/logger@3.0.1`, `@weapp-vite/web@1.1.0`, `wevu@1.1.3`

## 6.2.4

### Patch Changes

- 🐛 **完善 Node.js 版本要求的提示：文档明确支持 `^20.19.0 || >=22.12.0`，CLI 在低于该范围时给出警告。** [`a887b51`](https://github.com/weapp-vite/weapp-vite/commit/a887b516cd0b14f22cc39e9f46be2ab5934d53e4) by @sonofmagic

- 🐛 **chore(deps): upgrade** [`382c18f`](https://github.com/weapp-vite/weapp-vite/commit/382c18f98b6b015b0f4daedc3f44d235685669dd) by @sonofmagic
- 📦 **Dependencies** [`dd2b69d`](https://github.com/weapp-vite/weapp-vite/commit/dd2b69d81b8b0aa530654b349be304c6081b8500)
  → `@weapp-vite/web@1.0.1`

## 6.2.3

### Patch Changes

- 🐛 **修复 vue-tsc 加载 weapp-vite/volar 的 CJS 兼容问题，并补充 schematics 的 CJS 产物。** [`d6bd490`](https://github.com/weapp-vite/weapp-vite/commit/d6bd490eb22cbc97614e7f0343c520b288ddc27c) by @sonofmagic
- 📦 **Dependencies** [`d6bd490`](https://github.com/weapp-vite/weapp-vite/commit/d6bd490eb22cbc97614e7f0343c520b288ddc27c)
  → `@weapp-core/schematics@6.0.1`, `@weapp-vite/volar@2.0.3`

## 6.2.2

### Patch Changes

- 🐛 **修复组件模板 ref 返回值，优先返回 expose/公开实例并自动识别组件 ref。** [`9d32d9b`](https://github.com/weapp-vite/weapp-vite/commit/9d32d9b1996b750917a1baf7478373f1463d207f) by @sonofmagic

- 🐛 **新增 useTemplateRef 支持并同步模板 ref 更新逻辑。** [`5eed670`](https://github.com/weapp-vite/weapp-vite/commit/5eed670c559d9d8fd5a5a3f3c963a3e08be75559) by @sonofmagic

- 🐛 **修复 script transform 未剥离 TypeScript satisfies 表达式，导致构建时报错的问题。** [`208cf31`](https://github.com/weapp-vite/weapp-vite/commit/208cf3195aa09d92ad198d3b45623d0dd78ac1a8) by @sonofmagic
- 📦 **Dependencies** [`9d32d9b`](https://github.com/weapp-vite/weapp-vite/commit/9d32d9b1996b750917a1baf7478373f1463d207f)
  → `wevu@1.1.2`, `@weapp-vite/volar@2.0.2`

## 6.2.1

### Patch Changes

- 🐛 **新增：SFC 的 <template>/<script>/<script setup>/<style> 支持 src 引用路径（含 alias/绝对路径与扩展名推断）。** [`504bc67`](https://github.com/weapp-vite/weapp-vite/commit/504bc67af9444ed36d5b5bd62fedaa33ac72d874) by @sonofmagic

- 🐛 **新增 Vue SFC 模板 ref 支持，编译期注入 ref 元数据与标记，运行时通过 selectorQuery 绑定与更新。** [`60f19f8`](https://github.com/weapp-vite/weapp-vite/commit/60f19f8bceff0ffdd8668e54b00f6864999e4c5a) by @sonofmagic

- 🐛 **补充 volar 插件的 CJS 产物与 require 导出，修复 vue-tsc 解析 weapp-vite/volar 的报错。** [`8ff60aa`](https://github.com/weapp-vite/weapp-vite/commit/8ff60aab1097a28c7218b8b18624ac9deca9206d) by @sonofmagic

- 🐛 **修复：调整 SFC src 与打包产物相关的测试断言，避免误判。** [`8e4a739`](https://github.com/weapp-vite/weapp-vite/commit/8e4a73904061f9a774955342a8566ae56b9eb7ce) by @sonofmagic
- 📦 **Dependencies** [`60f19f8`](https://github.com/weapp-vite/weapp-vite/commit/60f19f8bceff0ffdd8668e54b00f6864999e4c5a)
  → `wevu@1.1.1`, `@weapp-vite/volar@2.0.1`

## 6.2.0

### Minor Changes

- ✨ **改为纯 ESM 产物，移除 CJS 导出，并将 Node 引擎版本提升至 ^20.19.0 || >=22.12.0。** [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda) by @sonofmagic
  - `vite.config.ts` 等配置请统一使用 ESM 写法，避免 `__dirname`/`require` 这类 CJS 语法。
  - `loadConfigFromFile` 在遇到 CJS 写法导致加载失败时，应提示：`XXX` 为 CJS 格式，需要改为 ESM 写法（可参考 `import.meta.dirname` 等用法）。

### Patch Changes

- 🐛 **优化 dev 热更新：** [`93df41a`](https://github.com/weapp-vite/weapp-vite/commit/93df41acb8db2848c7cea1e6264281530254e0f0) by @sonofmagic
  - 默认启用 hmr.sharedChunks=auto，减少全量发射。
  - 缓存 JSON 宏配置与依赖，避免重复 bundleRequire。
  - 缓存 app 入口/共享 chunk 命名，减少重复解析与计算。
  - 为 app 配置引入 auto-routes 签名缓存，并减少无关页面更新时的 app 入口解析。

- 🐛 **chore(deps): upgrade** [`bd978cb`](https://github.com/weapp-vite/weapp-vite/commit/bd978cbbc9438eab0040f1a12ac1a6fd976f5200) by @sonofmagic
- 📦 Updated 10 dependencies [`eeca173`](https://github.com/weapp-vite/weapp-vite/commit/eeca1733e3074d878560abdb5b3378021dc02eda)

## 6.1.11

### Patch Changes

- 🐛 **在 `client.d.ts` 中统一引入 wevu 类型，并移除 apps/templates 中冗余的 wevu 引用。** [`89de9c6`](https://github.com/weapp-vite/weapp-vite/commit/89de9c6e5a28e14dc45607db7f9bdf8839532666) by @sonofmagic
- 📦 **Dependencies** [`be9cdec`](https://github.com/weapp-vite/weapp-vite/commit/be9cdece9b680178b8f1e57d0b945251c9c4fe82)
  → `wevu@1.0.7`

## 6.1.10

### Patch Changes

- 🐛 **统一 weapp-vite 内用户可见的警告、错误与注释为中文。** [`4f571bb`](https://github.com/weapp-vite/weapp-vite/commit/4f571bbab6707905497c7d370c0b562eb0e51af1) by @sonofmagic
- 📦 **Dependencies** [`dc9fcc0`](https://github.com/weapp-vite/weapp-vite/commit/dc9fcc044af51c4d39439064717864f51a1f7aad)
  → `wevu@1.0.6`

## 6.1.9

### Patch Changes

- 🐛 **补齐 class/style 绑定对象/数组在小程序中的 WXS/JS 运行时支持，JS 侧改为编译期 AST 注入以避免 eval/with，并新增相关单测覆盖。** [`4d53674`](https://github.com/weapp-vite/weapp-vite/commit/4d536749f1dfb6c4d54093df78f643057c4deb74) by @sonofmagic

- 🐛 **新增 `vue.template.classStyleWxsShared` 配置，用于控制 class/style WXS 运行时是否按包根复用（默认开启），降低重复产物。** [`c0297d2`](https://github.com/weapp-vite/weapp-vite/commit/c0297d2c0d4bafc9f17d22cd61e47e6a366aa43f) by @sonofmagic

- 🐛 **修复 dev 下模板/样式/配置侧车文件变更未触发热更新的问题，补齐 wxml/wxss/scss/json/js/ts 的增量构建单测覆盖。** [`69d6483`](https://github.com/weapp-vite/weapp-vite/commit/69d6483a236769a4b22ffce117f0a8e63139b6e7) by @sonofmagic
- 📦 **Dependencies** [`4d53674`](https://github.com/weapp-vite/weapp-vite/commit/4d536749f1dfb6c4d54093df78f643057c4deb74)
  → `wevu@1.0.5`

## 6.1.8

### Patch Changes

- 🐛 **chore(deps): upgrade** [`b6d5f0e`](https://github.com/weapp-vite/weapp-vite/commit/b6d5f0e6e26c76b78462d0a335d4da7341b8d969) by @sonofmagic

- 🐛 **修复 autoImportComponents 生成的导航路径优先指向 `.d.ts`，避免组件类型在 Volar 中退化为 `any`。** [`fe23c0e`](https://github.com/weapp-vite/weapp-vite/commit/fe23c0e2f191f3b7b2043cd3e30afe07c0b7df69) by @sonofmagic
  - 补充 wevu 宏指令的中文说明与示例，完善类型提示使用说明。 调整 wevu `jsx-runtime` 的 `IntrinsicElements` 以继承 `GlobalComponents`，让小程序组件标签能正确推断属性类型。

- 🐛 **chore: 升级 rolldown 和 vite 的版本** [`2d01415`](https://github.com/weapp-vite/weapp-vite/commit/2d014157b409d3a854d89957602fa5a541736077) by @sonofmagic
- 📦 **Dependencies** [`fcb8d6a`](https://github.com/weapp-vite/weapp-vite/commit/fcb8d6a13e501880cc976409f372518002f3229e)
  → `wevu@1.0.4`

## 6.1.7

### Patch Changes

- 🐛 **优化 dev/watch 构建性能：** [`6a098f7`](https://github.com/weapp-vite/weapp-vite/commit/6a098f74307a2da524599c22fe29fcbad0e72058) by @sonofmagic
  - dev 默认关闭 `sourcemap`（需要时可在 `vite.config.ts` 显式开启）
  - 缓存 Vue SFC 解析结果，减少热更新时重复解析
  - `pathExists` 查询加入 TTL 缓存，并在文件 create/delete 时失效，提升 sidecar 样式处理效率
  - dev watch 时收到文件变更事件会主动失效文件读取缓存，避免极端情况下 mtime/size 未变化导致的“变更不生效”
  - 无 `baseUrl/paths` 时默认不注入 `vite-tsconfig-paths`（或可 `weapp.tsconfigPaths=false` 强制关闭）
  - watch 场景下避免每次 rebuild 主动 `load` 所有入口模块（仅首次预热），减少全量重编译倾向
- 📦 **Dependencies** [`4f5b4d4`](https://github.com/weapp-vite/weapp-vite/commit/4f5b4d43b0a604f901b27eb143b2a63ed7049f11)
  → `wevu@1.0.3`

## 6.1.6

### Patch Changes

- 🐛 **chore(deps): upgrade** [`9260af8`](https://github.com/weapp-vite/weapp-vite/commit/9260af8561ad47b55f2b6084be7f2b039c5d523c) by @sonofmagic

- 🐛 **修复：支持在 Vue 模板中使用 PascalCase（如 `TButton`）触发小程序组件 `usingComponents` 自动导入。** [`40e51e4`](https://github.com/weapp-vite/weapp-vite/commit/40e51e401be28c0057c8fe23a334b0546d2c8151) by @sonofmagic
- 📦 **Dependencies** [`29d8996`](https://github.com/weapp-vite/weapp-vite/commit/29d899694f0166ffce5d93b8c278ab53d86ced1e)
  → `wevu@1.0.2`

## 6.1.5

### Patch Changes

- 📦 **Dependencies** [`e1e1db3`](https://github.com/weapp-vite/weapp-vite/commit/e1e1db36bcbd7f450473825a999a5976bc8015b8)
  → `@weapp-core/init@5.0.1`

## 6.1.4

### Patch Changes

- 🐛 **## 变更说明** [`efa28eb`](https://github.com/weapp-vite/weapp-vite/commit/efa28ebddba79c054f98f594181b5844a0042eaa) by @sonofmagic
  - `weapp-vite` CLI 移除 `create` 命令；新项目创建请使用 `create-weapp-vite`（例如 `pnpm create weapp-vite`）。
  - `@weapp-core/init` 仅保留“初始化配置文件”相关能力（如 `initConfig`），不再包含模板项目创建能力。
  - 模板同步与模板创建逻辑迁移到 `create-weapp-vite`，并对外导出 `createProject` / `TemplateName`。
- 📦 **Dependencies** [`efa28eb`](https://github.com/weapp-vite/weapp-vite/commit/efa28ebddba79c054f98f594181b5844a0042eaa)
  → `@weapp-core/init@5.0.0`

## 6.1.3

### Patch Changes

- 🐛 **修复 Vue SFC 模板中 kebab-case 组件标签（如 `t-cell-group`/`t-cell`）未能通过 `autoImportComponents` 自动写入 `usingComponents` 的问题；同时修复模板表达式生成时中文被转为 `\\uXXXX` 导致 WXML 直接显示转义序列的问题。** [`75a9e1f`](https://github.com/weapp-vite/weapp-vite/commit/75a9e1fc14234bc2f0df265e1a1ed822c74170d8) by @sonofmagic
- 📦 **Dependencies** [`c02b412`](https://github.com/weapp-vite/weapp-vite/commit/c02b41283cb4862891e85750b72c9937a339f4fe)
  → `@weapp-core/init@4.1.1`

## 6.1.2

### Patch Changes

- 🐛 **修复 Vue SFC 的 `<style lang="scss">` 等样式块未交给 Vite CSS 流水线处理的问题：现在会正确走 Sass 预处理与 PostCSS（含 Tailwind）等插件链，并输出对应 `.wxss`。** [`0350a93`](https://github.com/weapp-vite/weapp-vite/commit/0350a936481e9f3a743b3366c1f5b433f37ecd3e) by @sonofmagic
- 📦 **Dependencies** [`802a189`](https://github.com/weapp-vite/weapp-vite/commit/802a1891a555b95d0efc4f0e6393758d536aad76)
  → `@weapp-core/init@4.1.0`

## 6.1.1

### Patch Changes

- 🐛 **优化 `autoImportComponents` 生成的 `components.d.ts`：支持在 VSCode 中对第三方组件（如 `@vant/weapp`、`tdesign-miniprogram`）`Cmd/Ctrl+Click` 直接跳转到源码，同时保留 props 智能提示。** [`8205860`](https://github.com/weapp-vite/weapp-vite/commit/8205860fe29e2dd7bb8f7bad8c4fc7a31aca751b) by @sonofmagic

## 6.1.0

### Minor Changes

- ✨ **### weapp-vite** [`78e8ab8`](https://github.com/weapp-vite/weapp-vite/commit/78e8ab8c4f923a138c4216933186853fd8b81f63) by @sonofmagic
  - `autoImportComponents.resolvers` 新增支持 **对象写法**（推荐），同时保持对历史 **函数写法** 的兼容。
  - 内置 `VantResolver` / `TDesignResolver` / `WeuiResolver` 已切换为对象 resolver：优先走 `resolve()` / `components`，再回退到函数 resolver。
  - 第三方组件库 props 元数据解析从硬编码迁移为 resolver 自描述（`resolveExternalMetadataCandidates`），并加入候选路径的启发式兜底。

  > 注意：如果你此前在业务代码里直接调用内置 resolver（例如 `VantResolver()('van-button', ...)`），现在应改为交给 weapp-vite 处理，或自行调用 `resolver.resolve(...)`。

  ### @weapp-core/init
  - 修复单测依赖：在测试启动阶段同步生成 `templates/`，并加入锁防止并发同步导致的偶发失败。

### Patch Changes

- 🐛 **### weapp-vite** [`4bce0d4`](https://github.com/weapp-vite/weapp-vite/commit/4bce0d4374b1419bd05b710428db968898a6cae9) by @sonofmagic
  - dev 模式默认排除 `.wevu-config`，避免临时文件触发无意义的重编译。
  - `.wevu-config` 临时文件改为写入 `node_modules/.cache/weapp-vite/wevu-config`（可用 `WEAPP_VITE_WEVU_CONFIG_DIR` 覆盖），减少源码目录噪音。
  - 入口依赖的 `resolve()` 结果做跨次构建缓存，并在 create/delete 事件时自动失效，加快热更新耗时。
- 📦 **Dependencies** [`78e8ab8`](https://github.com/weapp-vite/weapp-vite/commit/78e8ab8c4f923a138c4216933186853fd8b81f63)
  → `@weapp-core/init@4.0.1`

## 6.0.1

### Patch Changes

- 📦 **Dependencies** [`6f1c4ca`](https://github.com/weapp-vite/weapp-vite/commit/6f1c4cabb30a03f0dc51b11c3aff6fdcbf0e09c9)
  → `wevu@1.0.1`

## 6.0.0

### Major Changes

- 🚀 **## disable-auto-routes-when-off** [`488f8c4`](https://github.com/weapp-vite/weapp-vite/commit/488f8c4e62dcbd58a5b6823d97992680d077e4f7) by @sonofmagic
  修复在未开启 `weapp.autoRoutes` 时仍注册 auto-routes 插件导致的性能占比统计，并补充示例页的 `<json>` JS 写法使编译通过。

  ## ensure-build-exits

  修复构建完成后进程仍然驻留的问题：显式关闭编译上下文的 watcher，并在退出时终止遗留的 sass-embedded 子进程，避免 pnpm build 卡住。

  ## fix-define-expose-transform

  修复 `<script setup>` 中 `defineExpose` 的编译产物处理：不再错误移除 `__expose({ ... })`，并将其对齐为 wevu `setup(_, { expose })` 的 `expose(...)` 调用，确保公开成员可被正确暴露。

  ## fix-setup-ref-ui-update

  修复小程序端 `script setup` 返回 `ref` 时更新不触发 UI 的问题：
  - wevu：运行时更新追踪补齐对 `setup` 返回 `ref/computedRef` 的依赖收集，`ref.value` 变化会触发 diff + `setData` 更新。
  - wevu：`ref/customRef` 默认 `markRaw`，避免被 `reactive()` 代理后影响内部依赖集合。
  - weapp-vite：npm 依赖缓存逻辑增强（非小程序包时对比入口文件时间戳），避免本地 workspace 包变更后仍复用旧的 `miniprogram_npm` 产物。

  ## fix-vmodel-and-props-sync-zh

  修复 weapp-vite + wevu 在微信小程序中的两类常见问题：
  - `v-model`：不再生成 `bind:input="message = $event.detail.value"` 这类非法方法名，改为通过运行时方法 `__weapp_vite_model` 完成双向绑定。
  - `props`：补齐小程序 `properties` → `setup(props)` 绑定的同步与更新触发，避免模板里出现 `props.xxx` 为 `undefined`（尤其在 observer 回调时 `this.properties` 尚未更新的场景）。

  ## fix-vue-json-macro-hmr-zh

  修复 Vue SFC `<script setup>` JSON 宏（`definePageJson/defineComponentJson/defineAppJson`）在 dev 下热更新不稳定、以及把配置从 `xxx1` 改回 `xxx` 时产物 `.json` 字段偶发丢失的问题：
  - 避免直接修改 `@vue/compiler-sfc` 的 `descriptor`（其内部存在 `parseCache`），防止缓存对象被污染导致宏被“永久剥离”。
  - 让宏内容变化能够稳定影响最终 JS 产物，从而触发增量构建与微信开发者工具刷新。

  ## remove-plugin-wevu

  ## 重构 Vue 支持架构

  将 Vue SFC 支持完全集成到 `weapp-vite` 内部。

  ### 主要变更
  - ✅ **删除外置的 Vue 编译插件包**
    - 核心功能已完全迁移到 weapp-vite
    - 不再需要单独的 Vue 插件

  - ✅ **weapp-vite 内置 Vue 支持**
    - 自动处理 `.vue` 文件
    - 支持完整的 Vue SFC 编译
    - 支持 JS/TS 配置块
    - 更健壮的 Babel AST 转换

  - ✅ **Runtime API 导出**
    - `createWevuComponent` 可从 `weapp-vite` 和 `weapp-vite/runtime` 导入
    - 完整的 TypeScript 类型支持

  ### 迁移指南

  **之前（使用外置插件）：**

  ```typescript
  export default defineConfig({
    plugins: [/* 旧 Vue 插件 */],
  });
  ```

  **现在（内置支持）：**

  ```typescript
  import { defineConfig } from "weapp-vite/config";

  export default defineConfig({
    weapp: {
      srcRoot: "src",
    },
    // Vue 文件自动处理，无需额外配置
  });
  ```

  ### Breaking Changes
  - 移除了外置 Vue 编译插件
  - demo 项目不再需要 pre 脚本来构建依赖
  - 依赖简化：`demo → weapp-vite → wevu`

  ### 测试

  所有 81 个测试通过 ✅

  ## remove-take-query-plugin

  移除未使用的 `weapp-vite:pre:take-query` 插件（及 `take:` 前缀解析）以降低构建插件开销，并同步示例特性文案。

  ## six-eyes-tan

  chore: 升级 rolldown -> 1.0.0-beta.57 , vite -> 8.0.0-beta.5

  ## support-script-setup-model-slots

  补齐 Vue `<script setup>` 宏与运行时兼容能力：
  - 支持 `defineModel()` / `defineSlots()`（将 Vue 编译产物中的 `useModel/mergeModels/useSlots/useAttrs` 迁移到 `wevu`）。
  - wevu 新增并导出 `useModel` / `mergeModels` / `useSlots` / `useAttrs` 兼容 API（用于承接 Vue SFC 编译产物）。
  - 模板事件绑定支持带 `:` 的事件名（如 `update:modelValue` 生成 `bind:update:modelValue`），确保 `defineModel` 的更新事件可在小程序端正常派发/监听。

  ## unify-json-schema-source

  统一 JSON Schema 定义来源，消除重复维护；移除编译产物中的 `$schema` 字段；修复 Vue SFC TypeScript 转换和运行时模块问题

  ### weapp-vite
  - Vue SFC `<json>` 块编译时自动移除 `$schema` 字段
  - `$schema` 字段仅用于编辑器智能提示，不应出现在编译产物中
  - 修复 TypeScript `as` 类型断言移除逻辑
  - 修复正则表达式错误删除属性值的问题
  - 修复运行时模块解析问题：将 `createWevuComponent` 代码内联到每个页面文件

  ## volar-config-enhancements

  增强 Volar 插件配置块支持，完整实现 JSONC/JS/TS 配置模式

  ### weapp-vite
  - **集成 volar 插件**：通过 `weapp-vite/volar` 重新导出 volar 插件，无需单独安装
  - **自动依赖管理**：安装 weapp-vite 时自动获取 volar 智能提示功能
  - **构建时执行**：使用 rolldown-require 执行 JS/TS 配置块，支持异步函数

  ### 配置模式对比

  | 模式           | 语法        | 智能提示       | 异步支持 | 适用场景                   |
  | -------------- | ----------- | -------------- | -------- | -------------------------- |
  | `lang="json"`  | JSON        | ✅ Schema      | ❌       | 简单静态配置               |
  | `lang="jsonc"` | JSON + 注释 | ✅ Schema      | ❌       | 带注释的静态配置           |
  | `lang="js"`    | JavaScript  | ✅ 类型        | ✅       | 动态配置、简单逻辑         |
  | `lang="ts"`    | TypeScript  | ✅ 类型 + 检查 | ✅       | 复杂动态配置、需要类型检查 |
  | 无 lang        | TypeScript  | ✅ 类型 + 检查 | ✅       | 默认模式，完整类型检查     |

  ## vue-key-fix-and-volar-enhance

  修复 Vue 模板编译与 Volar 配置提示
  - 修正 v-for 场景下 :key 生成逻辑：当 :key 绑定循环项对象属性（如 item.id）时输出 `wx:key="id"`，当 :key 绑定 item 或 key 别名时输出 `wx:key="*this"`，避免小程序端 key 语义错误
  - 为 Vue 配置块（<json>）补充完整 TS/JS 智能提示：解析 default export 并注入带类型的辅助函数，规范语言解析（含 json/jsonc 降级），提升写配置时的补全与类型检查体验
  - 更新综合示例及构建输出，确保 demo 使用最新编译/提示行为

  ## vue-sfc-support

  完整的 Vue SFC 单文件组件支持
  - 模板编译：使用 Vue compiler-core 替代正则表达式解析，支持完整的 Vue 3 模板语法
  - v-model 增强：支持所有输入类型（text、checkbox、radio、textarea、select、switch、slider、picker）
  - 样式处理：实现 CSS 到 WXSS 的转换，支持 Scoped CSS 和 CSS Modules
  - 插槽系统：支持默认插槽、具名插槽、作用域插槽和 fallback 内容
  - 高级特性：支持动态组件 `<component :is>`、过渡动画 `<transition>`、KeepAlive
  - 测试覆盖：新增 73 个测试用例，代码覆盖率达到 85%

  ## vue-transform-tests

  为 Vue transform 模块添加完整的单元测试覆盖
  - 新增 57 个单元测试用例，覆盖 transform.ts 的所有核心函数
  - 测试内容包括：
    - transformScript：TypeScript 类型注解剥离、export default 转换
    - compileVueFile：完整 Vue SFC 编译（template、script、style、config）
    - compileConfigBlocks：JSON/JSONC/JSON5 配置块解析和合并
    - generateScopedId：Scoped ID 一致性和唯一性生成
    - 配置语言辅助函数：normalizeConfigLang、isJsonLikeLang、resolveJsLikeLang
  - 导出核心函数以支持单元测试
  - 添加边界值和错误场景测试（空文件、多个块、复杂类型等）
  - 所有测试均通过，核心函数代码覆盖率显著提升

  ## zh-auto-wevu-page-features

  weapp-vite 在编译阶段自动根据页面中使用的 wevu hooks（如 `onPageScroll` / `onShareAppMessage` 等）推断并注入对应 `features.enableOnXxx = true`，降低手动维护 `PageFeatures` 标志位的成本。
  - 同时支持 `.vue` SFC 页面与手写 `.ts/.js` 页面（仅在识别到 wevu 相关调用时才处理，不影响未使用 wevu 的页面）。
  - 显式写入的 `features` 不会被覆盖（可用 `false` 显式禁用）。

  ## zh-fix-template-cache-types

  修复 Vue 模板编译器的 TS 类型问题：调整 `lru-cache` 缓存的值类型以兼容 `lru-cache@11` 的泛型约束（不再使用 `null` 作为缓存值）。

  ## zh-perf-cache-wxml-and-asset

  优化编译阶段的性能与内存占用：
  - 修复 `FileCache` 在 LRU 淘汰/手动删除时未同步清理元数据导致的潜在内存增长。
  - `wxmlService.scan` 优先基于 `stat` 信息判断是否需要重新扫描，命中缓存时避免无意义的文件读取。
  - 静态资源收集改为延迟读取并增加并发上限，降低 `buildStart` 阶段的峰值内存与 I/O 压力。

  ## zh-perf-plugins-cache

  优化编译阶段插件性能：为文件读取/存在性检查增加轻量缓存，减少重复 I/O；同时修复带 query 的模块 id 在核心插件中导致部分页面模板未正确扫描的问题。
  - 补充 `plugins/utils/cache` 的单元测试与性能基准测试（`bench/cache.bench.ts`）。

  ## zh-slot-template-blocks-and-multiple-slots

  优化插槽/条件渲染兼容性：模板编译时，纯占位的 `<template>` 自动展开内容，带 `v-if/v-else(-if)` 等指令的 `<template>` 统一转换为 `<block>`（符合小程序条件语法），保留 `name/is/data` 或 `v-slot` 的模板实体；运行时组件默认开启 `multipleSlots`，仍支持用户显式覆盖。事件增强：内联 `@click="fn('ok', $event)"` 等表达式会编译为通用处理器并透传原生事件，常规事件默认仅接收原生事件参数。

  ## zh-wevu-component-only-pages

  wevu 页面/组件注册统一走小程序 `Component()`：移除 `definePage` 与 `defineComponent({ type: 'page' })` 写法，页面能力通过 `features` 声明（滚动/分享/收藏等）；同时 weapp-vite 默认处理 `.vue` 时会生成/合并 `json` 并强制写入 `"component": true`（即使未提供 `<json>`）；同步更新文档与 demo，并删除 `createApp().mount()` 相关文档描述。

### Patch Changes

- 📦 Updated 4 dependencies [`488f8c4`](https://github.com/weapp-vite/weapp-vite/commit/488f8c4e62dcbd58a5b6823d97992680d077e4f7)

## 6.0.0-alpha.7

### Patch Changes

- 🐛 **修复 weapp-vite + wevu 在微信小程序中的两类常见问题：** [`a855a60`](https://github.com/weapp-vite/weapp-vite/commit/a855a601f40f4ae369ba35e2a1ec7ee78516f6f9) by @sonofmagic
  - `v-model`：不再生成 `bind:input="message = $event.detail.value"` 这类非法方法名，改为通过运行时方法 `__weapp_vite_model` 完成双向绑定。
  - `props`：补齐小程序 `properties` → `setup(props)` 绑定的同步与更新触发，避免模板里出现 `props.xxx` 为 `undefined`（尤其在 observer 回调时 `this.properties` 尚未更新的场景）。

- 🐛 **修复 Vue SFC `<script setup>` JSON 宏（`definePageJson/defineComponentJson/defineAppJson`）在 dev 下热更新不稳定、以及把配置从 `xxx1` 改回 `xxx` 时产物 `.json` 字段偶发丢失的问题：** [`8f6d11c`](https://github.com/weapp-vite/weapp-vite/commit/8f6d11cdd39011cac8008489238384b3480e330d) by @sonofmagic
  - 避免直接修改 `@vue/compiler-sfc` 的 `descriptor`（其内部存在 `parseCache`），防止缓存对象被污染导致宏被“永久剥离”。
  - 让宏内容变化能够稳定影响最终 JS 产物，从而触发增量构建与微信开发者工具刷新。

- 🐛 **优化编译阶段的性能与内存占用：** [`cfe2ca8`](https://github.com/weapp-vite/weapp-vite/commit/cfe2ca81dc7e5ba163a96ec6bc75bd0d08a7c1d3) by @sonofmagic
  - 修复 `FileCache` 在 LRU 淘汰/手动删除时未同步清理元数据导致的潜在内存增长。
  - `wxmlService.scan` 优先基于 `stat` 信息判断是否需要重新扫描，命中缓存时避免无意义的文件读取。
  - 静态资源收集改为延迟读取并增加并发上限，降低 `buildStart` 阶段的峰值内存与 I/O 压力。
- 📦 **Dependencies** [`a855a60`](https://github.com/weapp-vite/weapp-vite/commit/a855a601f40f4ae369ba35e2a1ec7ee78516f6f9)
  → `wevu@1.0.0-alpha.5`, `@weapp-core/init@3.0.8-alpha.1`

## 6.0.0-alpha.6

### Patch Changes

- 🐛 **修复 `<script setup>` 中 `defineExpose` 的编译产物处理：不再错误移除 `__expose({ ... })`，并将其对齐为 wevu `setup(_, { expose })` 的 `expose(...)` 调用，确保公开成员可被正确暴露。** [`e484974`](https://github.com/weapp-vite/weapp-vite/commit/e4849749f7a9d809f2740f120d5831990ec8482f) by @sonofmagic

- 🐛 **补齐 Vue `<script setup>` 宏与运行时兼容能力：** [`58bfb77`](https://github.com/weapp-vite/weapp-vite/commit/58bfb7703683f7908c81b6ee463a58075afe5472) by @sonofmagic
  - 支持 `defineModel()` / `defineSlots()`（将 Vue 编译产物中的 `useModel/mergeModels/useSlots/useAttrs` 迁移到 `wevu`）。
  - wevu 新增并导出 `useModel` / `mergeModels` / `useSlots` / `useAttrs` 兼容 API（用于承接 Vue SFC 编译产物）。
  - 模板事件绑定支持带 `:` 的事件名（如 `update:modelValue` 生成 `bind:update:modelValue`），确保 `defineModel` 的更新事件可在小程序端正常派发/监听。
- 📦 **Dependencies** [`58bfb77`](https://github.com/weapp-vite/weapp-vite/commit/58bfb7703683f7908c81b6ee463a58075afe5472)
  → `wevu@1.0.0-alpha.4`

## 6.0.0-alpha.5

### Patch Changes

- 🐛 **优化编译阶段插件性能：为文件读取/存在性检查增加轻量缓存，减少重复 I/O；同时修复带 query 的模块 id 在核心插件中导致部分页面模板未正确扫描的问题。** [`7cd5d89`](https://github.com/weapp-vite/weapp-vite/commit/7cd5d894b161839db97b02956e24bfdbef502200) by @sonofmagic
  - 补充 `plugins/utils/cache` 的单元测试与性能基准测试（`bench/cache.bench.ts`）。

## 6.0.0-alpha.4

### Minor Changes

- [`25bb59e`](https://github.com/weapp-vite/weapp-vite/commit/25bb59ef81b5c5e85a54919e874b720a7f4d558b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - weapp-vite 在编译阶段自动根据页面中使用的 wevu hooks（如 `onPageScroll` / `onShareAppMessage` 等）推断并注入对应 `features.enableOnXxx = true`，降低手动维护 `PageFeatures` 标志位的成本。
  - 同时支持 `.vue` SFC 页面与手写 `.ts/.js` 页面（仅在识别到 wevu 相关调用时才处理，不影响未使用 wevu 的页面）。
  - 显式写入的 `features` 不会被覆盖（可用 `false` 显式禁用）。

### Patch Changes

- [`c89c1cf`](https://github.com/weapp-vite/weapp-vite/commit/c89c1cfd65bf1c3f886305a4ff73a172e52dcc56) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复 Vue 模板编译器的 TS 类型问题：调整 `lru-cache` 缓存的值类型以兼容 `lru-cache@11` 的泛型约束（不再使用 `null` 作为缓存值）。

- Updated dependencies [[`32b44ae`](https://github.com/weapp-vite/weapp-vite/commit/32b44aef543b981f74389ee23e8ae2b7d4ecd2af), [`25bb59e`](https://github.com/weapp-vite/weapp-vite/commit/25bb59ef81b5c5e85a54919e874b720a7f4d558b), [`7af6104`](https://github.com/weapp-vite/weapp-vite/commit/7af6104c5a4ddec0808f7336766adadae3c3801e)]:
  - wevu@1.0.0-alpha.3

## 6.0.0-alpha.3

### Patch Changes

- [`23bcc73`](https://github.com/weapp-vite/weapp-vite/commit/23bcc73282976463754f87ab1436481bbebb32c1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复小程序端 `script setup` 返回 `ref` 时更新不触发 UI 的问题：
  - wevu：运行时更新追踪补齐对 `setup` 返回 `ref/computedRef` 的依赖收集，`ref.value` 变化会触发 diff + `setData` 更新。
  - wevu：`ref/customRef` 默认 `markRaw`，避免被 `reactive()` 代理后影响内部依赖集合。
  - weapp-vite：npm 依赖缓存逻辑增强（非小程序包时对比入口文件时间戳），避免本地 workspace 包变更后仍复用旧的 `miniprogram_npm` 产物。

- Updated dependencies [[`e2fdc64`](https://github.com/weapp-vite/weapp-vite/commit/e2fdc643dc7224f398b4a21e2d3f55dec310dd8a), [`23bcc73`](https://github.com/weapp-vite/weapp-vite/commit/23bcc73282976463754f87ab1436481bbebb32c1), [`96a5161`](https://github.com/weapp-vite/weapp-vite/commit/96a516176d98344b4c1d5d9b70504b0032d138c9)]:
  - wevu@1.0.0-alpha.2

## 6.0.0-alpha.2

### Patch Changes

- [`aaed262`](https://github.com/weapp-vite/weapp-vite/commit/aaed2625429950566cde7ddbbe976af8db801dcb) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 优化插槽/条件渲染兼容性：模板编译时，纯占位的 `<template>` 自动展开内容，带 `v-if/v-else(-if)` 等指令的 `<template>` 统一转换为 `<block>`（符合小程序条件语法），保留 `name/is/data` 或 `v-slot` 的模板实体；运行时组件默认开启 `multipleSlots`，仍支持用户显式覆盖。事件增强：内联 `@click="fn('ok', $event)"` 等表达式会编译为通用处理器并透传原生事件，常规事件默认仅接收原生事件参数。

- [`e9545a0`](https://github.com/weapp-vite/weapp-vite/commit/e9545a0120ca4183cb956395a53cea0e1d0f5f51) Thanks [@sonofmagic](https://github.com/sonofmagic)! - wevu 页面/组件注册统一走小程序 `Component()`：移除 `definePage` 与 `defineComponent({ type: 'page' })` 写法，页面能力通过 `features` 声明（滚动/分享/收藏等）；同时 weapp-vite 默认处理 `.vue` 时会生成/合并 `json` 并强制写入 `"component": true`（即使未提供 `<json>`）；同步更新文档与 demo，并删除 `createApp().mount()` 相关文档描述。

- Updated dependencies [[`aaed262`](https://github.com/weapp-vite/weapp-vite/commit/aaed2625429950566cde7ddbbe976af8db801dcb), [`e9545a0`](https://github.com/weapp-vite/weapp-vite/commit/e9545a0120ca4183cb956395a53cea0e1d0f5f51)]:
  - wevu@1.0.0-alpha.1

## 6.0.0-alpha.1

### Patch Changes

- Updated dependencies [[`a6b5bfb`](https://github.com/weapp-vite/weapp-vite/commit/a6b5bfb4b79da73cf29dc64d987248fac7832b26), [`a6b5bfb`](https://github.com/weapp-vite/weapp-vite/commit/a6b5bfb4b79da73cf29dc64d987248fac7832b26)]:
  - wevu@0.0.2-alpha.0

## 6.0.0-alpha.0

### Major Changes

- [`dcf920d`](https://github.com/weapp-vite/weapp-vite/commit/dcf920dda85bd4c74a7216bea81956126050f7b2) Thanks [@sonofmagic](https://github.com/sonofmagic)! - ## 重构 Vue 支持架构

  将 Vue SFC 支持完全集成到 `weapp-vite` 内部。

  ### 主要变更
  - ✅ **删除外置的 Vue 编译插件包**
    - 核心功能已完全迁移到 weapp-vite
    - 不再需要单独的 Vue 插件
  - ✅ **weapp-vite 内置 Vue 支持**
    - 自动处理 `.vue` 文件
    - 支持完整的 Vue SFC 编译
    - 支持 JS/TS 配置块
    - 更健壮的 Babel AST 转换
  - ✅ **Runtime API 导出**
    - `createWevuComponent` 可从 `weapp-vite` 和 `weapp-vite/runtime` 导入
    - 完整的 TypeScript 类型支持

  ### 迁移指南

  **之前（使用外置插件）：**

  ```typescript
  export default defineConfig({
    plugins: [/* 旧 Vue 插件 */],
  });
  ```

  **现在（内置支持）：**

  ```typescript
  import { defineConfig } from "weapp-vite/config";

  export default defineConfig({
    weapp: {
      srcRoot: "src",
    },
    // Vue 文件自动处理，无需额外配置
  });
  ```

  ### Breaking Changes
  - 移除了外置 Vue 编译插件
  - demo 项目不再需要 pre 脚本来构建依赖
  - 依赖简化：`demo → weapp-vite → wevu`

  ### 测试

  所有 81 个测试通过 ✅

### Minor Changes

- [`91525a4`](https://github.com/weapp-vite/weapp-vite/commit/91525a42fd90c7813745ca4db04121fc2e7866cd) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 完整的 Vue SFC 单文件组件支持
  - 模板编译：使用 Vue compiler-core 替代正则表达式解析，支持完整的 Vue 3 模板语法
  - v-model 增强：支持所有输入类型（text、checkbox、radio、textarea、select、switch、slider、picker）
  - 样式处理：实现 CSS 到 WXSS 的转换，支持 Scoped CSS 和 CSS Modules
  - 插槽系统：支持默认插槽、具名插槽、作用域插槽和 fallback 内容
  - 高级特性：支持动态组件 `<component :is>`、过渡动画 `<transition>`、KeepAlive
  - 测试覆盖：新增 73 个测试用例，代码覆盖率达到 85%

### Patch Changes

- [`a2cbcc1`](https://github.com/weapp-vite/weapp-vite/commit/a2cbcc1f9e2360687a7ae585134882f9bd5d5265) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复在未开启 `weapp.autoRoutes` 时仍注册 auto-routes 插件导致的性能占比统计，并补充示例页的 `<json>` JS 写法使编译通过。

- [`ed25507`](https://github.com/weapp-vite/weapp-vite/commit/ed25507b3e97fcd2e0d7041dbaa3c3fb702847a0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复构建完成后进程仍然驻留的问题：显式关闭编译上下文的 watcher，并在退出时终止遗留的 sass-embedded 子进程，避免 pnpm build 卡住。

- [`b0863a5`](https://github.com/weapp-vite/weapp-vite/commit/b0863a581d87a6b77b87e3f82cac47af829e8002) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 移除未使用的 `weapp-vite:pre:take-query` 插件（及 `take:` 前缀解析）以降低构建插件开销，并同步示例特性文案。

- [`3919f14`](https://github.com/weapp-vite/weapp-vite/commit/3919f146b17b131ab25f3f18002324db2f6ba85e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown -> 1.0.0-beta.57 , vite -> 8.0.0-beta.5

- [`01d0ded`](https://github.com/weapp-vite/weapp-vite/commit/01d0dedec1ab85c0b7e5db0e87e82884f035ca15) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 统一 JSON Schema 定义来源，消除重复维护；移除编译产物中的 `$schema` 字段；修复 Vue SFC TypeScript 转换和运行时模块问题

  ### @weapp-core/schematics
  - 导出 `JSON_SCHEMA_DEFINITIONS`，供其他包使用
  - JSON Schema 现在只通过 Zod 在 `scripts/json.ts` 中维护单一数据源

  ### @weapp-vite/volar
  - 删除手写的 JSON Schema 定义（约 230 行）
  - 改为从 `@weapp-core/schematics` 导入 `JSON_SCHEMA_DEFINITIONS`
  - 确保与 schematics 包的 schema 定义始终同步

  ### weapp-vite
  - Vue SFC `<json>` 块编译时自动移除 `$schema` 字段
  - `$schema` 字段仅用于编辑器智能提示，不应出现在编译产物中
  - 修复 TypeScript `as` 类型断言移除逻辑
  - 修复正则表达式错误删除属性值的问题
  - 修复运行时模块解析问题：将 `createWevuComponent` 代码内联到每个页面文件

- [`d64e8ff`](https://github.com/weapp-vite/weapp-vite/commit/d64e8ff8f717bf1d51a918b1154218f589b217da) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 增强 Volar 插件配置块支持，完整实现 JSONC/JS/TS 配置模式

  ### @weapp-vite/volar
  - **新增 jsonc 支持**：`lang="jsonc"` 支持 JSON with Comments，可在配置中添加注释
  - **新增 js/ts 支持**：`lang="js"` 和 `lang="ts"` 支持使用 JavaScript/TypeScript 编写配置
  - **异步配置支持**：支持 `async` 函数动态生成配置，可使用 `await` 调用异步 API
  - **完整类型检查**：JS/TS 配置提供完整的 TypeScript 类型检查和智能提示
  - **类型推断**：根据文件路径自动推断配置类型（App/Page/Component）
  - **Schema 注入**：JSON/JSONC 模式下自动注入 `$schema` 字段

  ### weapp-vite
  - **集成 volar 插件**：通过 `weapp-vite/volar` 重新导出 volar 插件，无需单独安装
  - **自动依赖管理**：安装 weapp-vite 时自动获取 volar 智能提示功能
  - **构建时执行**：使用 rolldown-require 执行 JS/TS 配置块，支持异步函数

  ### wevu-comprehensive-demo
  - **添加配置示例**：更新 demo 页面展示各种配置模式的使用
    - `pages/basic` - jsonc 配置（带注释）
    - `pages/computed` - jsonc 配置（带 schema）
    - `pages/component` - jsonc 配置
    - `pages/watch` - js 配置
    - `pages/lifecycle` - ts 配置（带类型）
    - `pages/advanced` - 异步 ts 配置
  - **VSCode 配置**：添加 `.vscode/settings.json` 和 `.vscode/extensions.json`

  ### 配置模式对比

  | 模式           | 语法        | 智能提示       | 异步支持 | 适用场景                   |
  | -------------- | ----------- | -------------- | -------- | -------------------------- |
  | `lang="json"`  | JSON        | ✅ Schema      | ❌       | 简单静态配置               |
  | `lang="jsonc"` | JSON + 注释 | ✅ Schema      | ❌       | 带注释的静态配置           |
  | `lang="js"`    | JavaScript  | ✅ 类型        | ✅       | 动态配置、简单逻辑         |
  | `lang="ts"`    | TypeScript  | ✅ 类型 + 检查 | ✅       | 复杂动态配置、需要类型检查 |
  | 无 lang        | TypeScript  | ✅ 类型 + 检查 | ✅       | 默认模式，完整类型检查     |

- [`9d4a8bd`](https://github.com/weapp-vite/weapp-vite/commit/9d4a8bd8b9d29274f9d3a75eaa20bfec27593e59) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复 Vue 模板编译与 Volar 配置提示
  - 修正 v-for 场景下 :key 生成逻辑：当 :key 绑定循环项对象属性（如 item.id）时输出 `wx:key="id"`，当 :key 绑定 item 或 key 别名时输出 `wx:key="*this"`，避免小程序端 key 语义错误
  - 为 Vue 配置块（<json>）补充完整 TS/JS 智能提示：解析 default export 并注入带类型的辅助函数，规范语言解析（含 json/jsonc 降级），提升写配置时的补全与类型检查体验
  - 更新综合示例及构建输出，确保 demo 使用最新编译/提示行为

- [`abcd08a`](https://github.com/weapp-vite/weapp-vite/commit/abcd08ab146bd374e6aded8c7775f52dcc7d75de) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 为 Vue transform 模块添加完整的单元测试覆盖
  - 新增 57 个单元测试用例，覆盖 transform.ts 的所有核心函数
  - 测试内容包括：
    - transformScript：TypeScript 类型注解剥离、export default 转换
    - compileVueFile：完整 Vue SFC 编译（template、script、style、config）
    - compileConfigBlocks：JSON/JSONC/JSON5 配置块解析和合并
    - generateScopedId：Scoped ID 一致性和唯一性生成
    - 配置语言辅助函数：normalizeConfigLang、isJsonLikeLang、resolveJsLikeLang
  - 导出核心函数以支持单元测试
  - 添加边界值和错误场景测试（空文件、多个块、复杂类型等）
  - 所有测试均通过，核心函数代码覆盖率显著提升

- Updated dependencies [[`01d0ded`](https://github.com/weapp-vite/weapp-vite/commit/01d0dedec1ab85c0b7e5db0e87e82884f035ca15), [`d64e8ff`](https://github.com/weapp-vite/weapp-vite/commit/d64e8ff8f717bf1d51a918b1154218f589b217da), [`9d4a8bd`](https://github.com/weapp-vite/weapp-vite/commit/9d4a8bd8b9d29274f9d3a75eaa20bfec27593e59), [`9d4a8bd`](https://github.com/weapp-vite/weapp-vite/commit/9d4a8bd8b9d29274f9d3a75eaa20bfec27593e59)]:
  - @weapp-core/schematics@4.0.1-alpha.0
  - @weapp-vite/volar@0.1.0-alpha.0
  - @weapp-core/init@3.0.8-alpha.0

## 5.12.0

### Minor Changes

- [`84ec536`](https://github.com/weapp-vite/weapp-vite/commit/84ec536b29498a2b64d0c5a75a5f3d233b121279) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 重构 npm 构建：改用 Vite 库模式替代 tsdown，移除相关依赖并同步配置类型/文档说明。

### Patch Changes

- [`ba9496f`](https://github.com/weapp-vite/weapp-vite/commit/ba9496fd274b9a70468f83830373c7e7abd04332) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 5.11.4

### Patch Changes

- [`a876ddb`](https://github.com/weapp-vite/weapp-vite/commit/a876ddb9f35757093f2d349c2a9c70648c278c44) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`a876ddb`](https://github.com/weapp-vite/weapp-vite/commit/a876ddb9f35757093f2d349c2a9c70648c278c44)]:
  - weapp-ide-cli@4.1.2
  - @weapp-core/init@3.0.7
  - @weapp-vite/web@0.0.3

## 5.11.3

### Patch Changes

- [`fe93e13`](https://github.com/weapp-vite/weapp-vite/commit/fe93e13467c8a0db1fc7a24f438bcf7777862c82) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade deps

- [`6e4dd84`](https://github.com/weapp-vite/weapp-vite/commit/6e4dd8483e6ec7b42cbcd9c8ea067fbc07969506) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`fe93e13`](https://github.com/weapp-vite/weapp-vite/commit/fe93e13467c8a0db1fc7a24f438bcf7777862c82)]:
  - @weapp-core/init@3.0.6

## 5.11.2

### Patch Changes

- [`9a0fc27`](https://github.com/weapp-vite/weapp-vite/commit/9a0fc27488d46fab165d6bb8a6a75071224921e3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: use OIDC for ci publish

## 5.11.1

### Patch Changes

- [`98f7d7e`](https://github.com/weapp-vite/weapp-vite/commit/98f7d7e94766cdd05a08168c6f91c1e5bf059bba) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修正分包共享模块提升到主包时的日志，使用源码路径展示被提炼的模块，避免输出虚拟目录名，精简 `node_modules` 依赖显示。

- [`2c1b5d2`](https://github.com/weapp-vite/weapp-vite/commit/2c1b5d236992877a9efc2794585db236c74cf442) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade tsdown to 0.17.1 and vite to 8.0.0-beta.1

## 5.11.0

### Minor Changes

- [`43d79cc`](https://github.com/weapp-vite/weapp-vite/commit/43d79ccb9645fed733be9a034bd3e1d40832491b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade to vite@8.0.0-beta and tsdown 0.17.0

### Patch Changes

- [`3e379e4`](https://github.com/weapp-vite/weapp-vite/commit/3e379e4cedc1e6ae4a63850da4231534b2928367) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`1a71186`](https://github.com/weapp-vite/weapp-vite/commit/1a711865b415a0197e1b7017b98fb22a573bb8a6), [`3e379e4`](https://github.com/weapp-vite/weapp-vite/commit/3e379e4cedc1e6ae4a63850da4231534b2928367), [`adec557`](https://github.com/weapp-vite/weapp-vite/commit/adec557eaf08d9d0c05e55e5be20f05d4b3a8941), [`fa4bce0`](https://github.com/weapp-vite/weapp-vite/commit/fa4bce0dfd628a791f49f9249e0e05f54f76b6d7), [`fa4bce0`](https://github.com/weapp-vite/weapp-vite/commit/fa4bce0dfd628a791f49f9249e0e05f54f76b6d7), [`a560261`](https://github.com/weapp-vite/weapp-vite/commit/a5602611084a55c09ada38c7b5eafd8e376a44b5)]:
  - rolldown-require@1.0.6
  - weapp-ide-cli@4.1.1

## 5.10.0

### Minor Changes

- [`7a9b2e8`](https://github.com/weapp-vite/weapp-vite/commit/7a9b2e868bd06a7acb929ca0167fd3ae472e55ef) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 构建插件时自动读取 `project.config.json.pluginRoot`，并为插件与主小程序分别启动独立的 rolldown-vite 构建上下文，确保产物写入各自目录且互不干扰。

### Patch Changes

- [`835d07a`](https://github.com/weapp-vite/weapp-vite/commit/835d07a2a0bbd26a968ef11658977cbfed576354) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`ec736cd`](https://github.com/weapp-vite/weapp-vite/commit/ec736cd433fa344c7d10a96efe8af4ee899ba36b)]:
  - @weapp-core/init@3.0.5

## 5.9.5

### Patch Changes

- [`547f380`](https://github.com/weapp-vite/weapp-vite/commit/547f380a10af46a3c693957fd12878c76e2afb2b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 为自动导入新增 WeUI 解析器，默认生成 `mp-` 前缀映射（如 `mp-form` -> `weui-miniprogram/form/form`），并在生成脚本中忽略非组件目录。

- [`5932476`](https://github.com/weapp-vite/weapp-vite/commit/59324763fe05e99182b43614c947fb349d4179a4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 为侧车 watcher 增加默认忽略目录并补充测试，减少无意义的文件监听负担。

## 5.9.4

### Patch Changes

- [`d3811f5`](https://github.com/weapp-vite/weapp-vite/commit/d3811f55016d8acef11a28b3515486ee9036d9b8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复共享 chunk 在降级回主包或被保留在主包时，入口脚本仍引用已删除的 `weapp_shared_virtual/*` 路径的问题，确保导入被重写为实际落盘的 `common.js` 文件。

- [`965f0c8`](https://github.com/weapp-vite/weapp-vite/commit/965f0c899e42af7fab45a6f5e3a6a64c946d72ec) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- [`274bdfe`](https://github.com/weapp-vite/weapp-vite/commit/274bdfeaa5f9b727cccce65adc016eaa8fd4d800) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 增强 `useExtendedLib.weui` 的处理逻辑，使全局启用后会默认允许 `weui-miniprogram` 组件并抑制无效的入口警告。

  link: https://github.com/weapp-vite/weapp-vite/issues/204

- Updated dependencies [[`965f0c8`](https://github.com/weapp-vite/weapp-vite/commit/965f0c899e42af7fab45a6f5e3a6a64c946d72ec)]:
  - @weapp-core/init@3.0.4

## 5.9.3

### Patch Changes

- [`fbc1e43`](https://github.com/weapp-vite/weapp-vite/commit/fbc1e438add0e230b439de38d9aa71a133c74321) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: refresh auto-import-components/builtin.auto.ts

- [`0259a17`](https://github.com/weapp-vite/weapp-vite/commit/0259a17018527d52df727c098045e208c048f476) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade tsdown

- [`6c0cbe2`](https://github.com/weapp-vite/weapp-vite/commit/6c0cbe2facf0a5537b8e0fcf23a1ae14b3b131df) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade rolldown-vite

- Updated dependencies [[`8bdcc85`](https://github.com/weapp-vite/weapp-vite/commit/8bdcc858b2f967c4b96ec997536c0ad5c8157aa7)]:
  - @weapp-core/init@3.0.3

## 5.9.2

### Patch Changes

- [`9ccf688`](https://github.com/weapp-vite/weapp-vite/commit/9ccf68806b487f1c1fbe30f3659b73c40fe774d8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复 rolldown 在 CJS 输出里对页面入口的隐式 `require()` 注入，确保 `app.js` 不会抢先执行页面脚本。

## 5.9.1

### Patch Changes

- [`4e4972f`](https://github.com/weapp-vite/weapp-vite/commit/4e4972f7531270c02b30a5032b1f7e1ce33b9daf) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 5.9.0

### Minor Changes

- [`1a96aed`](https://github.com/weapp-vite/weapp-vite/commit/1a96aed4c4eb0f9224cf5e1a058805d4bcb97aa7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 自动导入组件改为默认开启，自动扫描主包与各分包的 `components/` 目录，同时支持通过 `autoImportComponents: false` 或 `subPackages.<root>.autoImportComponents = false` 完全禁用该能力；同步更新示例与文档，方便分包独立维护自动导入策略。

### Patch Changes

- Updated dependencies [[`6a289f3`](https://github.com/weapp-vite/weapp-vite/commit/6a289f3d4ebe3dbc874f3f2650cfab1f330b5626)]:
  - weapp-ide-cli@4.1.0

## 5.8.0

### Minor Changes

- [`cdfe7a6`](https://github.com/weapp-vite/weapp-vite/commit/cdfe7a68bdd2a2c06fa5015cb88796af6bd7b8e1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 tsdown 到 0.16 升级 rolldown-vite 到 7.2.0

## 5.7.2

### Patch Changes

- [`9be5689`](https://github.com/weapp-vite/weapp-vite/commit/9be5689befeda4935296ebe58e2fcbfbf801fdec) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增 `take:` 指令：在分包中通过 `import 'take:xxx'` 使用模块时，会强制将该模块复制到对应分包的 `weapp-shared/common.js`，即便全局共享策略为 `hoist`；若仍存在普通导入，构建日志会提示该模块同时保留在主包与相关分包中，便于后续重构。旧版 `?take` 语法仍兼容但会提示迁移。

## 5.7.1

### Patch Changes

- 默认将 `weapp.chunks.sharedStrategy` 切回 `hoist`，保持跨分包共享模块统一落到主包；若需要按分包复制，请在配置中显式设置 `sharedStrategy: 'duplicate'`。
- `hoist` 策略会根据源码所在目录决定共享产物位置：位于主包根目录的模块统一落到主包 `common.js`，位于分包目录的模块固定在对应分包，若被其它分包引用会直接报错，提示将共享代码移动到主包/公共目录。

<!--
- 支持在导入语句前加上 `take:` 指令强制将模块复制到当前分包：只要分包使用 `import 'take:foo'`，`foo` 就会复制到该分包的 `weapp-shared/common.js`，允许 `hoist` 策略下的按需复制；若同时存在普通导入，构建日志会提示代码既保留在主包也会复制到使用 `take:` 的分包。
- 模板项目默认在 `tsconfig.json` 中新增 `paths.take:@/*`，TypeScript 会自动把 `import 'take:foo'` 映射回原始模块，恢复类型提示。
  -->

- [`2ece3b4`](https://github.com/weapp-vite/weapp-vite/commit/2ece3b4cefce0f4e8e9af5ad16ad56328d71c6ef) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复共享 chunk duplicate 后仍指向 `weapp_shared_virtual` 的路径问题，确保入口脚本与 sourcemap 一并重写到各自分包的 `weapp-shared/common.js`。

## 5.7.0

### Minor Changes

- [`229a095`](https://github.com/weapp-vite/weapp-vite/commit/229a095a833f5118d81bb5b0ece17c89411690a5) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 优化共享 chunk 拆分：当模块仅被分包间接引用时不再强制回退主包，并新增 `weapp.chunks.forceDuplicatePatterns` 配置，支持以 glob/正则声明可复制到分包的共享目录，同时在构建日志中提示已忽略的伪主包引用；复制完成后会移除主包的虚拟共享产物，避免额外的 `weapp_shared_virtual/*` 文件膨胀主包体积。

- [`24975d8`](https://github.com/weapp-vite/weapp-vite/commit/24975d829cc39e524978c301253670d5ff1539b1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增 `weapp-vite analyze` 命令，读取当前配置构建主包与各分包的产物映射，可输出 JSON 或写入指定文件，便于排查跨包复用的源码。

### Patch Changes

- [`c339914`](https://github.com/weapp-vite/weapp-vite/commit/c3399141671bdd34cc873a4aed7a85f47a9dc32b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 重构 CLI 结构，拆分子命令与工具模块，提升可维护性与可读性。

- Updated dependencies [[`40c5dec`](https://github.com/weapp-vite/weapp-vite/commit/40c5dec63f8d1320d56849c7b1132fc33b788e98)]:
  - @weapp-vite/volar@0.0.2

## 5.6.3

### Patch Changes

- [`0e29cdd`](https://github.com/weapp-vite/weapp-vite/commit/0e29cdd3429eb222c0de764f2820b58028862845) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`352554a`](https://github.com/weapp-vite/weapp-vite/commit/352554ad802d1e5a1f4802a55dd257a9b32d1d18)]:
  - rolldown-require@1.0.5

## 5.6.2

### Patch Changes

- [`e001ba3`](https://github.com/weapp-vite/weapp-vite/commit/e001ba319ff954d9ca32dfca3145c1ade0f8e544) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade tsdown

## 5.6.1

### Patch Changes

- [`5e5497a`](https://github.com/weapp-vite/weapp-vite/commit/5e5497ac9cd4ba7aa659dc018c8fb87c498a5a2c) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade rolldown-vite

- [`492fb95`](https://github.com/weapp-vite/weapp-vite/commit/492fb95e758872fce17beb318c2935114fec8bac) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复侧车样式新增/导入无法触发热更新的问题，补充 @import/@wv-keep-import 依赖追踪与日志输出。

- [`e138483`](https://github.com/weapp-vite/weapp-vite/commit/e138483964a5288517abe98d77d02b7a56ea4d0c) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade tsdown

## 5.6.0

### Minor Changes

- [`e902fae`](https://github.com/weapp-vite/weapp-vite/commit/e902faefd4da777dc80a38619163d893d0b6e9cf) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 优化 weapp-vite 构建与 npm 流程

- [`51a403a`](https://github.com/weapp-vite/weapp-vite/commit/51a403a40f7346c2c52349f6c249cc31fe2c8e3f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 允许 `weapp.subPackages[*].styles` 支持 Sass/Less/Stylus 等多种格式，并落到共享样式注入流程。
  - 新增 include/exclude 精准控制分包共享样式范围，可脱离 `scope` 单独配置。
  - 若分包根目录存在 `index.*`、`pages.*`、`components.*` 样式文件，自动推导共享样式的作用范围（默认扫描 `.wxss`/`.css`）。
  - 在 bundle 阶段自动为页面 chunk 注入共享样式 import，确保生成的 `.wxss` 与 `.js` 同步落盘。
  - Sass 预处理默认使用 `sass`，迁移到 Vite `preprocessCSS` 管线，可选安装 `sass-embedded` 获得原生性能，避免构建环境缺少依赖时抛错。
  - 自动路由服务复用候选缓存与增量更新，监听性能更好，并兼容 `rename` 事件的同步。
  - 演示项目新增 Tailwind 分包案例，覆盖共享样式与多格式混合的实战场景。
  - 文档补充完整签名与复杂示例，说明多格式及 `sass-embedded` 支持。

### Patch Changes

- [`38b486d`](https://github.com/weapp-vite/weapp-vite/commit/38b486d05d81fc5635a449f611fa2e6131af7823) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 使用 `fdir` 扫描自动路由候选并缓存共享样式结果，减少多余 IO 和重复预处理。
  - 优化模板创建时的文件读写路径检测，避免额外的文件状态查询。

- [`0cafd50`](https://github.com/weapp-vite/weapp-vite/commit/0cafd500ac4fed4d88b337d597441bf1bd2d4533) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 修复 macOS Finder / VS Code 删除样式文件后不触发热更新的问题，侧车监听会及时触发入口刷新。
  - 即便样式文件暂时缺失，入口加载器也会持续监听对应路径，恢复文件时能重新注入样式并触发 HMR。

- [`a9f7df9`](https://github.com/weapp-vite/weapp-vite/commit/a9f7df95603d7919d946ce5989b56d43d0e9540e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复独立分包在 IDE 中被误判为保留目录的问题，统一将共享目录重命名为 `weapp-shared`，确保 rolldown 独立构建与微信开发者工具兼容。

  新增分包配置 `watchSharedStyles`（默认开启），在 TailwindCSS 等按需生成样式的场景下，独立分包改动可立即刷新共享样式产物，无需重新全量构建。

  重置 Tailwind JIT 缓存以兼容 v3/v4，在共享样式热更新时自动清除 `sharedState` 上下文，确保新增原子类即时生效。

- Updated dependencies [[`38b486d`](https://github.com/weapp-vite/weapp-vite/commit/38b486d05d81fc5635a449f611fa2e6131af7823)]:
  - @weapp-core/init@3.0.2

## 5.5.1

### Patch Changes

- [`f9355da`](https://github.com/weapp-vite/weapp-vite/commit/f9355dabc3696fe27db3e0b12e061b4c9f7018ac) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 拆分配置服务的实现，将 `configPlugin` 内部逻辑移动到 `createConfigService` 与多文件协作并补充文档说明新的模块职责。

- [`3674faf`](https://github.com/weapp-vite/weapp-vite/commit/3674faf03a40f140603b4c0fd64eb30637fad7f4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 默认在构建日志里提示分包共享代码的复制与回退情况，并提供 `weapp.chunks.logOptimization` 开关以便按需关闭。

- [`989ce80`](https://github.com/weapp-vite/weapp-vite/commit/989ce807f1985050491024badba207c9eb287786) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 支持通过 `weapp.pluginRoot` 启用微信小程序插件编译链路，修复插件 WXSS 路径导致的源目录污染，并补充插件开发示例与中文指引。\*\*\*

## 5.5.0

### Minor Changes

- [`7e208dd`](https://github.com/weapp-vite/weapp-vite/commit/7e208dd613583e02bd740480979888e72e862287) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 默认分包共享模块的拆分策略由提炼到主包(`hoist`) 调整为按分包复制(`duplicate`)，跨分包复用的 `common.js` 将输出到各自分包的 `__shared__` 目录。若需要保持旧行为，请在 `vite.config.ts` 中设置 `weapp.chunks.sharedStrategy = 'hoist'`。

### Patch Changes

- [`ebd4035`](https://github.com/weapp-vite/weapp-vite/commit/ebd40358e2b5738b93fb70349d442f5853de9ede) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复开发与生产构建中透传到 Rolldown 的配置类型，使其保持与新版类型系统兼容。

## 5.4.0

### Minor Changes

- [`64f1955`](https://github.com/weapp-vite/weapp-vite/commit/64f19550b0cfcda9d2acb530e8345a98a891404a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增 `typed-components.d.ts` 生成能力（需配置 `weapp.autoImportComponents.typedComponents`），并完善 `typed-router.d.ts` 输出，便于 WXML 补全与路由智能提示。

- [`18c8c66`](https://github.com/weapp-vite/weapp-vite/commit/18c8c66db5f49dbc1f413209c1bbca90e0777545) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 新增 `weapp.wxml`、`weapp.wxs` 与 `weapp.autoImportComponents` 顶层配置，并保留 `weapp.enhance` 作为兼容用法，发出废弃提示
  - 更新自动导入与 WXML 运行时代码，以优先读取新字段并兼容旧配置，确保增强能力行为一致
  - 修正相关测试与工具脚本的日志和排序规则，使 ESLint 与 TypeScript 校验在当前变更上通过

- [`252b807`](https://github.com/weapp-vite/weapp-vite/commit/252b80772508ef57a0dc533febddc1a1e69aa4c2) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 新增 autoImportComponents.htmlCustomData 选项，支持在 VS Code 等编辑器中生成小程序组件的 HTML Custom Data；同时扩展 H5 运行时对多种模板后缀的识别能力，使 `.html` 等模板与小程序组件共用自动导入机制。

### Patch Changes

- [`84fc3cc`](https://github.com/weapp-vite/weapp-vite/commit/84fc3cc1e04169e49878f85825a3c02c057337fb) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本

- Updated dependencies [[`32949af`](https://github.com/weapp-vite/weapp-vite/commit/32949afff0c5cd4f410062209e504fef4cc56a4a), [`252b807`](https://github.com/weapp-vite/weapp-vite/commit/252b80772508ef57a0dc533febddc1a1e69aa4c2)]:
  - rolldown-require@1.0.4
  - @weapp-vite/web@0.0.2

## 5.3.0

### Minor Changes

- [`3d5c3bc`](https://github.com/weapp-vite/weapp-vite/commit/3d5c3bcbd1607afe0454c382e483810b8df05415) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持在项目中提供 `weapp-vite.config.ts`（等同扩展名）并与现有 `vite.config.*` 的 `weapp` 配置自动合并，同时导出 `WeappViteConfig` 类型

### Patch Changes

- [`465f5c1`](https://github.com/weapp-vite/weapp-vite/commit/465f5c155199049fb5033cc94b583d0a4e3aba2a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 为 `weapp.enhance.autoImportComponents` 新增自动生成 `auto-import-components.json` 清单功能，支持通过 `output` 字段配置输出路径或关闭生成，同时内置解析器会将所有可自动导入的第三方组件写入清单，便于 IDE 补全及调试。

## 5.2.3

### Patch Changes

- [`5e8afee`](https://github.com/weapp-vite/weapp-vite/commit/5e8afee94c681c18efd2faeb5320713a5849b9b0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 优化 weapp-vite 的构建缓存与 WXML 处理路径，降低重复 I/O 与解析成本。

## 5.2.2

### Patch Changes

- [`ff57f89`](https://github.com/weapp-vite/weapp-vite/commit/ff57f89fc7de90aad2c7429d0be19d5044bb2b76) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 整理 `configPlugin` 的内置别名逻辑，提取 @oxc-project/runtime 与 class-variance-authority 的处理，修复类型声明并避免外部构建解析报错。

## 5.2.1

### Patch Changes

- [`2d86964`](https://github.com/weapp-vite/weapp-vite/commit/2d869640ad9775c48e07e905b92088bc7c7e1a2f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 修复在新增或删除 JSON/JSON.ts/JSONC 以及 WXSS 等 sidecar 文件时热更新失效的问题，通过触发所属脚本的重新构建，并补充相关单元测试覆盖 watcher 行为。

- Updated dependencies [[`2d86964`](https://github.com/weapp-vite/weapp-vite/commit/2d869640ad9775c48e07e905b92088bc7c7e1a2f)]:
  - @weapp-core/init@3.0.1

## 5.2.0

### Minor Changes

- [`6e18aff`](https://github.com/weapp-vite/weapp-vite/commit/6e18aff6143db9f604589c76b9ad511be070b669) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat(weapp-vite): 新增可配置的 generate 模板，支持内联字符串、外部文件以及工厂函数；同步导出相关类型，并在文档站补充使用说明，同时扩充脚手架测试覆盖共享与按类型自定义的模板场景。

  https://github.com/weapp-vite/weapp-vite/discussions/178

- [`12ae777`](https://github.com/weapp-vite/weapp-vite/commit/12ae777ecc390f0a3f16d055a2a83e3e79e3ccf8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 重构：移除 Inversify 容器，改由运行时 Vite 插件在编译上下文中注册共享服务
  - 新增：从 `@weapp-vite/context` 导出新的运行时服务接口，并在 CLI 与上下文初始化流程中接入
  - 清理：删除依赖装饰器与 Inversify 的旧版 IoC/Chokidar 测试与样例

- [`5998367`](https://github.com/weapp-vite/weapp-vite/commit/599836741acc1a30dda9f67ba6a0868cb8c77b0b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - feat(weapp-vite): 在解析 `app.json` 时将 `plugins.export` 识别为构建入口，主包与分包插件均生效，复用统一的入口收集逻辑并适配 `.ts`/`.js` 查找
  - test(weapp-vite): 增补 analyze 与 scan 服务的插件导出用例，覆盖子包场景
  - chore(weapp-vite): CSS 插件使用 rolldown 导出的 Output 类型，保持运行时与类型来源一致

### Patch Changes

- [`9f6a432`](https://github.com/weapp-vite/weapp-vite/commit/9f6a43229af6b6f57a05c35216660a025a83a547) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本

- [`96c205d`](https://github.com/weapp-vite/weapp-vite/commit/96c205dd463b3e3c7190c386bf06211a473c32ae) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 导出 vite 相关类型

  https://github.com/weapp-vite/weapp-vite/discussions/179

- Updated dependencies [[`fcf0e75`](https://github.com/weapp-vite/weapp-vite/commit/fcf0e75cb4ce73d4841676353a0b95d1d044db91), [`eda9720`](https://github.com/weapp-vite/weapp-vite/commit/eda97203171f116783181483600cc82dd27ae102), [`9f6a432`](https://github.com/weapp-vite/weapp-vite/commit/9f6a43229af6b6f57a05c35216660a025a83a547), [`284e0a2`](https://github.com/weapp-vite/weapp-vite/commit/284e0a29ea3fa3e66b8c2659eba40aea6ee893e0), [`896e5b9`](https://github.com/weapp-vite/weapp-vite/commit/896e5b95069c8f430467a8b5bd4f9d50a26517e2)]:
  - @weapp-core/init@3.0.0
  - weapp-ide-cli@4.0.0
  - @weapp-core/schematics@4.0.0
  - vite-plugin-performance@1.0.0

## 5.2.0-alpha.0

### Minor Changes

- [`6e18aff`](https://github.com/weapp-vite/weapp-vite/commit/6e18aff6143db9f604589c76b9ad511be070b669) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat(weapp-vite): 新增可配置的 generate 模板，支持内联字符串、外部文件以及工厂函数；同步导出相关类型，并在文档站补充使用说明，同时扩充脚手架测试覆盖共享与按类型自定义的模板场景。

  https://github.com/weapp-vite/weapp-vite/discussions/178

- [`12ae777`](https://github.com/weapp-vite/weapp-vite/commit/12ae777ecc390f0a3f16d055a2a83e3e79e3ccf8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - 重构：移除 Inversify 容器，改由运行时 Vite 插件在编译上下文中注册共享服务
  - 新增：从 `@weapp-vite/context` 导出新的运行时服务接口，并在 CLI 与上下文初始化流程中接入
  - 清理：删除依赖装饰器与 Inversify 的旧版 IoC/Chokidar 测试与样例

- [`5998367`](https://github.com/weapp-vite/weapp-vite/commit/599836741acc1a30dda9f67ba6a0868cb8c77b0b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - feat(weapp-vite): 在解析 `app.json` 时将 `plugins.export` 识别为构建入口，主包与分包插件均生效，复用统一的入口收集逻辑并适配 `.ts`/`.js` 查找
  - test(weapp-vite): 增补 analyze 与 scan 服务的插件导出用例，覆盖子包场景
  - chore(weapp-vite): CSS 插件使用 rolldown 导出的 Output 类型，保持运行时与类型来源一致

### Patch Changes

- [`9f6a432`](https://github.com/weapp-vite/weapp-vite/commit/9f6a43229af6b6f57a05c35216660a025a83a547) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本

- [`96c205d`](https://github.com/weapp-vite/weapp-vite/commit/96c205dd463b3e3c7190c386bf06211a473c32ae) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 导出 vite 相关类型

  https://github.com/weapp-vite/weapp-vite/discussions/179

- Updated dependencies [[`fcf0e75`](https://github.com/weapp-vite/weapp-vite/commit/fcf0e75cb4ce73d4841676353a0b95d1d044db91), [`eda9720`](https://github.com/weapp-vite/weapp-vite/commit/eda97203171f116783181483600cc82dd27ae102), [`9f6a432`](https://github.com/weapp-vite/weapp-vite/commit/9f6a43229af6b6f57a05c35216660a025a83a547), [`284e0a2`](https://github.com/weapp-vite/weapp-vite/commit/284e0a29ea3fa3e66b8c2659eba40aea6ee893e0), [`896e5b9`](https://github.com/weapp-vite/weapp-vite/commit/896e5b95069c8f430467a8b5bd4f9d50a26517e2)]:
  - @weapp-core/init@3.0.0-alpha.0
  - weapp-ide-cli@4.0.0-alpha.0
  - @weapp-core/schematics@4.0.0-alpha.0
  - vite-plugin-performance@1.0.0-alpha.0

## 5.1.8

### Patch Changes

- [`18cc326`](https://github.com/weapp-vite/weapp-vite/commit/18cc3267edc73919ebccfd6d48ef6255481c0342) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本

- [`9f14216`](https://github.com/weapp-vite/weapp-vite/commit/9f142162dd7dc28a576e7f9617e4b57adfa59048) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade tsdown to 0.15.3

- Updated dependencies [[`576c8e1`](https://github.com/weapp-vite/weapp-vite/commit/576c8e1f5a143031ed3c321bf25a8e66a0d8c043), [`9f14216`](https://github.com/weapp-vite/weapp-vite/commit/9f142162dd7dc28a576e7f9617e4b57adfa59048)]:
  - @weapp-core/init@2.1.5

## 5.1.7

### Patch Changes

- [#175](https://github.com/weapp-vite/weapp-vite/pull/175) [`700e5ef`](https://github.com/weapp-vite/weapp-vite/commit/700e5ef0e44a680ff08d94a91680fb30588821fc) Thanks [@mayphus](https://github.com/mayphus)! - fix: support --config/-c option for custom config files

- [`9733680`](https://github.com/weapp-vite/weapp-vite/commit/9733680cbdcc2a54a9c89f5f50b2b0f951202745) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`9733680`](https://github.com/weapp-vite/weapp-vite/commit/9733680cbdcc2a54a9c89f5f50b2b0f951202745)]:
  - weapp-ide-cli@3.1.1
  - @weapp-core/init@2.1.4

## 5.1.6

### Patch Changes

- [`0e52d23`](https://github.com/weapp-vite/weapp-vite/commit/0e52d236e666753c76b8fb23cc65173b46d0cb8a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 tsdown 的版本

- [`4a816f4`](https://github.com/weapp-vite/weapp-vite/commit/4a816f4c42084ef301f4c5b64f20595d7be8f62f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 更新 rolldown-vite 版本到 `7.1.9`

- Updated dependencies [[`0e52d23`](https://github.com/weapp-vite/weapp-vite/commit/0e52d236e666753c76b8fb23cc65173b46d0cb8a), [`4a816f4`](https://github.com/weapp-vite/weapp-vite/commit/4a816f4c42084ef301f4c5b64f20595d7be8f62f)]:
  - @weapp-core/init@2.1.3

## 5.1.5

### Patch Changes

- [`fc25982`](https://github.com/weapp-vite/weapp-vite/commit/fc25982655cf40e16b3403a3d5102b5715dfbe7b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本

## 5.1.4

### Patch Changes

- [`b82e7c1`](https://github.com/weapp-vite/weapp-vite/commit/b82e7c1cec14e53ffba0edab8bccf70062fbfc86) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: dev 开发模式下默认开启 sourcemap

- [`83b7aeb`](https://github.com/weapp-vite/weapp-vite/commit/83b7aeb54df698b9314f6e702093fdb378bf2a4c) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持独立分包使用单独的 vite inlineConfig

- Updated dependencies [[`3f0b3a2`](https://github.com/weapp-vite/weapp-vite/commit/3f0b3a2fb8dfbb83cd83e3b005ab3e9ccd2d4480)]:
  - @weapp-core/init@2.1.2

## 5.1.3

### Patch Changes

- [`5e344b5`](https://github.com/weapp-vite/weapp-vite/commit/5e344b56d6d5039270ba63876fbebd364fbcb106) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 优化分包 chunk 的策略

  当一个模块全部被分包中的代码引入的场景下，这个模块会被打入到分包中。

  当同时被分包，主包，或者其他分包使用的时候，这个会被打入到主包中去。

  https://github.com/weapp-vite/weapp-vite/discussions/150

## 5.1.2

### Patch Changes

- [`d8523bb`](https://github.com/weapp-vite/weapp-vite/commit/d8523bbf20a22abe5399808060da8854d0cfe68e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 默认提炼多次引入的 import 到 common.js 中

- Updated dependencies [[`d8523bb`](https://github.com/weapp-vite/weapp-vite/commit/d8523bbf20a22abe5399808060da8854d0cfe68e)]:
  - @weapp-core/init@2.1.1

## 5.1.1

### Patch Changes

- Updated dependencies [[`1d9952b`](https://github.com/weapp-vite/weapp-vite/commit/1d9952b8968dbd0c84b2d481383b6de8b3e701b5), [`2bda01c`](https://github.com/weapp-vite/weapp-vite/commit/2bda01c969c33c858e3dd30f617de232ba149857)]:
  - weapp-ide-cli@3.1.0
  - rolldown-require@1.0.3

## 5.1.0

### Minor Changes

- [`ef98c7d`](https://github.com/weapp-vite/weapp-vite/commit/ef98c7d5f4e7e9836f4e4c21ae80fae4581deb7a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 使用 `rolldown` 的 `advancedChunks` 优化代码块的拆分

  feat: 取消 `chunk` `hash` 的生成，避免开发者工具频繁清除缓存

  [#142](https://github.com/weapp-vite/weapp-vite/issues/142)

### Patch Changes

- Updated dependencies [[`ef98c7d`](https://github.com/weapp-vite/weapp-vite/commit/ef98c7d5f4e7e9836f4e4c21ae80fae4581deb7a)]:
  - @weapp-core/init@2.1.0

## 5.0.17

### Patch Changes

- [`9f1fc1b`](https://github.com/weapp-vite/weapp-vite/commit/9f1fc1b3f8e967b7c8fdfb2ae30b192290e2afca) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 版本到 7.1.4

## 5.0.16

### Patch Changes

- [`0cbd148`](https://github.com/weapp-vite/weapp-vite/commit/0cbd14877233fefd86720a818e1b9e79a7c3eb68) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持配置使用 jsonc 格式

## 5.0.15

### Patch Changes

- [`ca54a61`](https://github.com/weapp-vite/weapp-vite/commit/ca54a61b631a95b9ac4d220ccbf034a6d4dd4607) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown-vite 到 7.1.0

- [`bd1f447`](https://github.com/weapp-vite/weapp-vite/commit/bd1f447a7ad7a3cf3d1a038346d59e1c3a965854) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - chore: 升级 tsdown 到 0.13.4
  - feat: `vite.config.ts` 在 `dev/build` 模式下默认的 `mode` 各自为 `development` 和 `production`

## 5.0.14

### Patch Changes

- [`c4bf379`](https://github.com/weapp-vite/weapp-vite/commit/c4bf3796f07e2e93720601aee339bec5e8bd5038) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: bump version

- [`66a2df2`](https://github.com/weapp-vite/weapp-vite/commit/66a2df2c484666f4d715b0d450a7e0925e10a273) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 tsdown 版本

- [`26e25bb`](https://github.com/weapp-vite/weapp-vite/commit/26e25bbcd71e834ad0d3791816cb90bd3deca122) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: bump version

- [`6f4096e`](https://github.com/weapp-vite/weapp-vite/commit/6f4096e2a9fa0d7b287b2d07b42b58999d7caa7f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: bump version

- [`911940f`](https://github.com/weapp-vite/weapp-vite/commit/911940f8560c9243e652ad301b43c32e8039f97a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复在 generateBundle 阶段直接给 bundle 赋值的问题

  fix: dist 目录清理问题 [weapp-vite/weapp-vite/pull/152](https://github.com/weapp-vite/weapp-vite/pull/152)

- Updated dependencies [[`66a2df2`](https://github.com/weapp-vite/weapp-vite/commit/66a2df2c484666f4d715b0d450a7e0925e10a273), [`26e25bb`](https://github.com/weapp-vite/weapp-vite/commit/26e25bbcd71e834ad0d3791816cb90bd3deca122), [`6f4096e`](https://github.com/weapp-vite/weapp-vite/commit/6f4096e2a9fa0d7b287b2d07b42b58999d7caa7f)]:
  - @weapp-core/init@2.0.9

## 5.0.13

### Patch Changes

- [`c0137f1`](https://github.com/weapp-vite/weapp-vite/commit/c0137f1009b96a6d68555a54f5b64a843bfad431) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: use target: ['es2015']

- [`40aa53d`](https://github.com/weapp-vite/weapp-vite/commit/40aa53dada7bf03096f6382964bf66253e2bd839) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: support es6 new class 语法

  https://github.com/weapp-vite/weapp-vite/issues/147

- Updated dependencies [[`c0137f1`](https://github.com/weapp-vite/weapp-vite/commit/c0137f1009b96a6d68555a54f5b64a843bfad431), [`40aa53d`](https://github.com/weapp-vite/weapp-vite/commit/40aa53dada7bf03096f6382964bf66253e2bd839)]:
  - @weapp-core/init@2.0.8

## 5.0.12

### Patch Changes

- [`6f921e7`](https://github.com/weapp-vite/weapp-vite/commit/6f921e7c4483afbb665db7c385f1ada8d0f23d17) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: add miss dep oxc-parser

## 5.0.11

### Patch Changes

- [`9a2a21f`](https://github.com/weapp-vite/weapp-vite/commit/9a2a21f8c472aeb95a0192983275eddc85f5f37b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

## 5.0.10

### Patch Changes

- [`966853e`](https://github.com/weapp-vite/weapp-vite/commit/966853e32e2805bc5a4b372f72586c60955926f1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`966853e`](https://github.com/weapp-vite/weapp-vite/commit/966853e32e2805bc5a4b372f72586c60955926f1)]:
  - @weapp-core/init@2.0.7

## 5.0.9

### Patch Changes

- [`b8e58c3`](https://github.com/weapp-vite/weapp-vite/commit/b8e58c38b0c95a2440601879e98511e08d90d821) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 升级 rolldown 和 rolldown vite 版本

- Updated dependencies [[`b8e58c3`](https://github.com/weapp-vite/weapp-vite/commit/b8e58c38b0c95a2440601879e98511e08d90d821), [`b8e58c3`](https://github.com/weapp-vite/weapp-vite/commit/b8e58c38b0c95a2440601879e98511e08d90d821)]:
  - @weapp-core/init@2.0.6
  - @weapp-core/schematics@3.0.0

## 5.0.8

### Patch Changes

- [`f1fd325`](https://github.com/weapp-vite/weapp-vite/commit/f1fd3250cfec6a508535618169de0f136ec5cbc2) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade 升级依赖版本

- [`975ef00`](https://github.com/weapp-vite/weapp-vite/commit/975ef001277f596012ee115eb154140e41c19e72) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: bump version

- Updated dependencies [[`f1fd325`](https://github.com/weapp-vite/weapp-vite/commit/f1fd3250cfec6a508535618169de0f136ec5cbc2), [`975ef00`](https://github.com/weapp-vite/weapp-vite/commit/975ef001277f596012ee115eb154140e41c19e72)]:
  - @weapp-core/init@2.0.5

## 5.0.7

### Patch Changes

- [`a057ad7`](https://github.com/weapp-vite/weapp-vite/commit/a057ad77107f757aa7dd185b18ff05635d945f54) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: JsonService 添加基于 mtime 的 FileCache 加快热更新速度

- [`3af287e`](https://github.com/weapp-vite/weapp-vite/commit/3af287ea2d35b309d9891d02242d551ef14f3a2e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: bump `rolldown-vite` and `rolldown` version

- Updated dependencies [[`3af287e`](https://github.com/weapp-vite/weapp-vite/commit/3af287ea2d35b309d9891d02242d551ef14f3a2e)]:
  - @weapp-core/init@2.0.4

## 5.0.6

### Patch Changes

- [`2c5a063`](https://github.com/weapp-vite/weapp-vite/commit/2c5a063fce61ab7248fe5cf4d42414c8c6fa8c36) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade rolldown version

## 5.0.5

### Patch Changes

- [`4ef7c3d`](https://github.com/weapp-vite/weapp-vite/commit/4ef7c3d3480fce8f8c241f3e1e1238628313350d) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: [#136](https://github.com/weapp-vite/weapp-vite/issues/136)

- Updated dependencies [[`4ef7c3d`](https://github.com/weapp-vite/weapp-vite/commit/4ef7c3d3480fce8f8c241f3e1e1238628313350d)]:
  - @weapp-core/init@2.0.3

## 5.0.4

### Patch Changes

- [`a59845c`](https://github.com/weapp-vite/weapp-vite/commit/a59845c085a2484a29dd19d51ebef5f48e875dc1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade rolldown-vite

- [`9201535`](https://github.com/weapp-vite/weapp-vite/commit/92015355afe816d4ce2fa3925fb1f04aa0b8211b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: upgrade to rolldown 1.0.0-beta.16

- [`0ae2a53`](https://github.com/weapp-vite/weapp-vite/commit/0ae2a53198b8d3ab3e8a9ac18ee125e2017a8f51) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: change website url

- Updated dependencies [[`a59845c`](https://github.com/weapp-vite/weapp-vite/commit/a59845c085a2484a29dd19d51ebef5f48e875dc1), [`0ae2a53`](https://github.com/weapp-vite/weapp-vite/commit/0ae2a53198b8d3ab3e8a9ac18ee125e2017a8f51)]:
  - @weapp-core/init@2.0.2
  - @weapp-core/schematics@2.0.1

## 5.0.3

### Patch Changes

- [`7a8a130`](https://github.com/weapp-vite/weapp-vite/commit/7a8a130aff74304bb59ca9d2783783c81850c3f0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: [#129](https://github.com/weapp-vite/weapp-vite/issues/129)

  修复 `autoImportComponents` 功能并未按预期自动导入并编译问题

- Updated dependencies [[`7a8a130`](https://github.com/weapp-vite/weapp-vite/commit/7a8a130aff74304bb59ca9d2783783c81850c3f0)]:
  - @weapp-core/shared@2.0.1
  - @weapp-core/init@2.0.1

## 5.0.2

### Patch Changes

- [`1ad45c3`](https://github.com/weapp-vite/weapp-vite/commit/1ad45c3f36e8e23a54b15afc81a0b81a94c7acb7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - feat(rolldown-require): add `rolldownOptions` `input` and `output` options
  - chore: set `rolldown` `outputOptions.exports` default value as `named`
- Updated dependencies [[`1ad45c3`](https://github.com/weapp-vite/weapp-vite/commit/1ad45c3f36e8e23a54b15afc81a0b81a94c7acb7)]:
  - rolldown-require@1.0.2

## 5.0.1

### Patch Changes

- Updated dependencies [[`e2cd39d`](https://github.com/weapp-vite/weapp-vite/commit/e2cd39def4b893c8f06be955fafe55744365b810)]:
  - rolldown-require@1.0.1

## 5.0.0

### Major Changes

- [`0fefeca`](https://github.com/weapp-vite/weapp-vite/commit/0fefeca50752fc33ecb5403072f0f863b04686ef) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: 使用 tsdown 全面替换 tsup , 去除 esbuild 依赖
  feat!: use `rolldown-require` instead of `bundle-require` and remove `esbuild`

- [`8fcd092`](https://github.com/weapp-vite/weapp-vite/commit/8fcd092e06ab8807e2734016ec003ddab071e6e8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: 全量切换到 rolldown-vite

  # weapp-vite 切换到 rolldown-vite

  迁移过程非常平滑，只改了部分 watcher 相关的使用代码的实现 (因为 rolldown watcher 没有 onCurrentRun 方法了)

  然后我以我一个复杂的测试案例进行性能测试，主包有 726 个模块，独立分包有 643 个模块，测试结果如下：

  整体平均构建时间提升：约 1.86 倍

  热更新平均构建时间提升：约 2.50 倍

  vite 的整体平均构建时间为 4302.26 ms, 构建热更新平均构建时间为 2216.58 ms

  切换到 rolldown-vite 后，整体平均构建时间为 2317.75 ms, 构建热更新平均构建时间为 887.56 ms

- [`32738e9`](https://github.com/weapp-vite/weapp-vite/commit/32738e92712d650cdc7651c63114464170d159a4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - 更多详情见:

  https://vite.icebreaker.top/migration/v5.htm

### Patch Changes

- Updated dependencies [[`0fefeca`](https://github.com/weapp-vite/weapp-vite/commit/0fefeca50752fc33ecb5403072f0f863b04686ef), [`32738e9`](https://github.com/weapp-vite/weapp-vite/commit/32738e92712d650cdc7651c63114464170d159a4)]:
  - @weapp-core/init@2.0.0
  - @weapp-core/logger@2.0.0
  - @weapp-core/schematics@2.0.0
  - @weapp-core/shared@2.0.0
  - weapp-ide-cli@3.0.0

## 5.0.0-beta.0

### Major Changes

- [`0fefeca`](https://github.com/weapp-vite/weapp-vite/commit/0fefeca50752fc33ecb5403072f0f863b04686ef) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: 使用 tsdown 全面替换 tsup , 去除 esbuild 依赖
  feat!: use `rolldown-require` instead of `bundle-require` and remove `esbuild`

- [`8fcd092`](https://github.com/weapp-vite/weapp-vite/commit/8fcd092e06ab8807e2734016ec003ddab071e6e8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: 全量切换到 rolldown-vite

  # weapp-vite 切换到 rolldown-vite

  迁移过程非常平滑，只改了部分 watcher 相关的使用代码的实现 (因为 rolldown watcher 没有 onCurrentRun 方法了)

  然后我以我一个复杂的测试案例进行性能测试，主包有 726 个模块，独立分包有 643 个模块，测试结果如下：

  整体平均构建时间提升：约 1.86 倍

  热更新平均构建时间提升：约 2.50 倍

  vite 的整体平均构建时间为 4302.26 ms, 构建热更新平均构建时间为 2216.58 ms

  切换到 rolldown-vite 后，整体平均构建时间为 2317.75 ms, 构建热更新平均构建时间为 887.56 ms

### Patch Changes

- Updated dependencies [[`0fefeca`](https://github.com/weapp-vite/weapp-vite/commit/0fefeca50752fc33ecb5403072f0f863b04686ef)]:
  - @weapp-core/init@2.0.0-beta.0

## 4.1.2

### Patch Changes

- Updated dependencies [[`8c61a0f`](https://github.com/weapp-vite/weapp-vite/commit/8c61a0fb12298b90cf0f0aeebcea8d42aa2afd3a)]:
  - @weapp-core/init@1.2.2

## 4.1.1

### Patch Changes

- [`a9c1c9e`](https://github.com/weapp-vite/weapp-vite/commit/a9c1c9e3ff5e7312effa85c3be92eb6647b07fcc) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 增加插件开发的 `export` 作为打包入口，同时编译到产物中去

- Updated dependencies [[`a9c1c9e`](https://github.com/weapp-vite/weapp-vite/commit/a9c1c9e3ff5e7312effa85c3be92eb6647b07fcc), [`953b105`](https://github.com/weapp-vite/weapp-vite/commit/953b105562fc559ddd811f8dfffcd71c19eedfde)]:
  - @weapp-core/init@1.2.1
  - @weapp-core/schematics@1.1.0

## 4.1.0

### Minor Changes

- [`512d3c7`](https://github.com/weapp-vite/weapp-vite/commit/512d3c76def28c90ec6d2f9f9e182595be39867b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 重构微信小程序 `worker` 的处理策略

  现在需要在 `vite.config.js` 中配置 `worker` 的路径，如：

  ```ts
  import { defineConfig } from "weapp-vite/config";

  export default defineConfig({
    weapp: {
      // ...
      worker: {
        entry: [
          // 不指定后缀，会去自动找 ts -> js
          "hello",
          // 指定后缀
          "index.ts",
          "other.js",
          // 此时 weapp-vite 会从你在 app.json 中设置的 workers.path 路径中去寻找打包入口
        ],
      },
    },
  });
  ```

  原先的策略是，直接默认以 app.json 中设置的 `workers.path` 所有的入口作为打包入口，发现存在问题，见 [#120](https://github.com/weapp-vite/weapp-vite/issues/120)

### Patch Changes

- Updated dependencies [[`1401bed`](https://github.com/weapp-vite/weapp-vite/commit/1401bedf00f722b1f03917b02481aafa456ac129)]:
  - @weapp-core/init@1.2.0

## 4.0.5

### Patch Changes

- [`23d8546`](https://github.com/weapp-vite/weapp-vite/commit/23d85469abe1f9ef9b1109e7e5f42e644e7e2580) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 设置 hashCharacters 为 base36

- [`b0fd143`](https://github.com/weapp-vite/weapp-vite/commit/b0fd1431a5d15d334159657cc40ac2ebe588b7bd) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 独立的 worker 打包上下文

- [`f28335f`](https://github.com/weapp-vite/weapp-vite/commit/f28335fbeb7c82d5dedca739084031b4d3bbccc3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 额外添加监听器为了 worker 的 add 的情况

- [`c7622d0`](https://github.com/weapp-vite/weapp-vite/commit/c7622d05ca1d8c82be882793513b333896c34d96) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 强制所有系统使用 posix 操作符

- Updated dependencies [[`007d5e9`](https://github.com/weapp-vite/weapp-vite/commit/007d5e961d751f8f3ab3966595fe9970876d7f8a)]:
  - weapp-ide-cli@2.0.12

## 4.0.5-alpha.2

### Patch Changes

- [`f28335f`](https://github.com/weapp-vite/weapp-vite/commit/f28335fbeb7c82d5dedca739084031b4d3bbccc3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 额外添加监听器为了 worker 的 add 的情况

## 4.0.5-alpha.1

### Patch Changes

- [`23d8546`](https://github.com/weapp-vite/weapp-vite/commit/23d85469abe1f9ef9b1109e7e5f42e644e7e2580) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 设置 hashCharacters 为 base36

- [`c7622d0`](https://github.com/weapp-vite/weapp-vite/commit/c7622d05ca1d8c82be882793513b333896c34d96) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 强制所有系统使用 posix 操作符

- Updated dependencies [[`007d5e9`](https://github.com/weapp-vite/weapp-vite/commit/007d5e961d751f8f3ab3966595fe9970876d7f8a)]:
  - weapp-ide-cli@2.0.12-alpha.0

## 4.0.5-alpha.0

### Patch Changes

- [`b0fd143`](https://github.com/weapp-vite/weapp-vite/commit/b0fd1431a5d15d334159657cc40ac2ebe588b7bd) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 独立的 worker 打包上下文

## 4.0.4

### Patch Changes

- [`e8d9e03`](https://github.com/weapp-vite/weapp-vite/commit/e8d9e03b9508eabde1a43245eecd3408a757413b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`e8d9e03`](https://github.com/weapp-vite/weapp-vite/commit/e8d9e03b9508eabde1a43245eecd3408a757413b)]:
  - vite-plugin-performance@0.0.1
  - @weapp-vite/volar@0.0.1
  - @weapp-core/init@1.1.18
  - @weapp-core/logger@1.0.4
  - @weapp-core/schematics@1.0.13
  - @weapp-core/shared@1.0.8
  - weapp-ide-cli@2.0.11

## 4.0.3

### Patch Changes

- [`7488075`](https://github.com/weapp-vite/weapp-vite/commit/748807565cab801c031212f5663e243a05ee707f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 在 dist 中的静态资源被重复加载

## 4.0.2

### Patch Changes

- [`3b129f4`](https://github.com/weapp-vite/weapp-vite/commit/3b129f404f7b487e59e8c12e5e351061ec818ec3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 添加 `require.async` 支持

## 4.0.1

### Patch Changes

- [`93df132`](https://github.com/weapp-vite/weapp-vite/commit/93df1328e1e7e08a9e58a5e4dc614017cbc61928) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 优化热更新以及宽松不合法格式的判定

- [`8dde98a`](https://github.com/weapp-vite/weapp-vite/commit/8dde98a1f29ed53d6eb13a52279917dff9853184) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 优化 weapp-vite 的文件watch更新机制

## 4.0.0

### Major Changes

- [`bbd3334`](https://github.com/weapp-vite/weapp-vite/commit/bbd3334758fa3b6fb8fc0571957d2a4a51ab1a1c) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 重构整个编译核心

### Patch Changes

- [`ce411f5`](https://github.com/weapp-vite/weapp-vite/commit/ce411f5ca65be7a2457223dc493e7d3f30b771f0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 更换 json $schema 引用地址以应对 dns 劫持污染

- [`d07eb7f`](https://github.com/weapp-vite/weapp-vite/commit/d07eb7fe4aea38e47b44d2851a2ad237dc206116) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 优化 npm service 的构建逻辑

- [`5702919`](https://github.com/weapp-vite/weapp-vite/commit/5702919ce463a096eb1ff5a72a100310f5af0de8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 添加 PQueue 队列处理 npm 构建，为了更好的性能

- [`e6facf1`](https://github.com/weapp-vite/weapp-vite/commit/e6facf18aa85ad9e66d4a41667688aeeb31b3a41) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 重构 ScanService

- [`3983ea5`](https://github.com/weapp-vite/weapp-vite/commit/3983ea552aa9b36ff4aea642aebc3f567d6e0a3d) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 去除 subpackage service 改为编译时插件递归处理

- Updated dependencies [[`ce411f5`](https://github.com/weapp-vite/weapp-vite/commit/ce411f5ca65be7a2457223dc493e7d3f30b771f0), [`bbd3334`](https://github.com/weapp-vite/weapp-vite/commit/bbd3334758fa3b6fb8fc0571957d2a4a51ab1a1c), [`3983ea5`](https://github.com/weapp-vite/weapp-vite/commit/3983ea552aa9b36ff4aea642aebc3f567d6e0a3d)]:
  - @weapp-core/schematics@1.0.12
  - @weapp-core/init@1.1.17
  - @weapp-core/shared@1.0.7

## 3.1.1

### Patch Changes

- [`eda1d33`](https://github.com/weapp-vite/weapp-vite/commit/eda1d332fdcc7c99930dff77d9af031d7b3a86f8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 命令行传入 -m,--mode 失效的问题

- Updated dependencies [[`e583052`](https://github.com/weapp-vite/weapp-vite/commit/e5830522ba086959ca5632a58e1d077a99ee0c56)]:
  - @weapp-core/schematics@1.0.11

## 3.1.0

### Minor Changes

- [`41eef22`](https://github.com/weapp-vite/weapp-vite/commit/41eef2287a91884e0869e6af33e5e4c34df1e4dc) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 加入 vite-plugin-commonjs 专门处理 require, 其余默认走 import

## 3.0.2

### Patch Changes

- [`56f13e7`](https://github.com/weapp-vite/weapp-vite/commit/56f13e79f6ac2190ab7c2fa89aacda8ea106bb2f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: add WeappVitePluginApi

## 3.0.1

### Patch Changes

- [`64ff2ed`](https://github.com/weapp-vite/weapp-vite/commit/64ff2edeef9c1361efb625e825abb187189de565) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: improve npm build

- [`759b29a`](https://github.com/weapp-vite/weapp-vite/commit/759b29a911e8679b40b64a75b2e285c54aeb9acc) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: node builtin module as dep

## 3.0.0

### Major Changes

- [`08d2aa7`](https://github.com/weapp-vite/weapp-vite/commit/08d2aa7abf183dd13488feb5f93a3f36c3bae762) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: upgrade inversify from 6 to 7

- [`1943c86`](https://github.com/weapp-vite/weapp-vite/commit/1943c8634602a8a023d970e38895e6ae938656d6) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: upgrade vite from 5 -> 6

### Patch Changes

- [`4c6ee88`](https://github.com/weapp-vite/weapp-vite/commit/4c6ee88b7952e31b3cd45d1f59b3275f52e42de3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: del remove subpackage miniprogram_npm

## 3.0.0-alpha.1

### Patch Changes

- [`4c6ee88`](https://github.com/weapp-vite/weapp-vite/commit/4c6ee88b7952e31b3cd45d1f59b3275f52e42de3) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: del remove subpackage miniprogram_npm

## 3.0.0-alpha.0

### Major Changes

- [`08d2aa7`](https://github.com/weapp-vite/weapp-vite/commit/08d2aa7abf183dd13488feb5f93a3f36c3bae762) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: upgrade inversify from 6 to 7

- [`1943c86`](https://github.com/weapp-vite/weapp-vite/commit/1943c8634602a8a023d970e38895e6ae938656d6) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat!: upgrade vite from 5 -> 6

## 2.1.6

### Patch Changes

- [`fca7a65`](https://github.com/weapp-vite/weapp-vite/commit/fca7a65144a8f9b10719e5de90ef0bdf61cddb9f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: weapp-vite 错误的把 workers 作为 asset 资源而不是 chunk

## 2.1.5

### Patch Changes

- [`b1b6ade`](https://github.com/weapp-vite/weapp-vite/commit/b1b6ade59768bbdcfc5dd571f16f66be8bc98423) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: worker source mess

## 2.1.4

### Patch Changes

- [`f374376`](https://github.com/weapp-vite/weapp-vite/commit/f3743761e393cc051e5fcc8b5eaa3e3b3a04ff4a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: support /xx/xx and xx/xx import (js/wxml)

## 2.1.3

### Patch Changes

- [`c70141a`](https://github.com/weapp-vite/weapp-vite/commit/c70141ab30b16b74e34055f2d6aff9f61332da81) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore(deps): upgrade

- Updated dependencies [[`4907eae`](https://github.com/weapp-vite/weapp-vite/commit/4907eae52e0c5f3399c1468a0688f69a99f61f95), [`c70141a`](https://github.com/weapp-vite/weapp-vite/commit/c70141ab30b16b74e34055f2d6aff9f61332da81)]:
  - @weapp-core/init@1.1.16
  - @weapp-core/logger@1.0.3
  - @weapp-core/schematics@1.0.10
  - @weapp-core/shared@1.0.6
  - weapp-ide-cli@2.0.10

## 2.1.2

### Patch Changes

- [`a688c38`](https://github.com/weapp-vite/weapp-vite/commit/a688c38ef90d668adecffc7be1efcb3601d30eff) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: add css as supportedCssLangs

## 2.1.1

### Patch Changes

- [`5de179c`](https://github.com/weapp-vite/weapp-vite/commit/5de179cca0a57bc43b702cd5737e978c92f96c72) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 取消构建 npm 生成 sourcemap 同时降低语法版本，进行压缩

- Updated dependencies [[`f307755`](https://github.com/weapp-vite/weapp-vite/commit/f307755039eea6b316fe6918e9acf654f7e5c6b3)]:
  - @weapp-core/schematics@1.0.9

## 2.1.0

### Minor Changes

- [`fc3afe3`](https://github.com/weapp-vite/weapp-vite/commit/fc3afe361e404e6eabfe587edf073cfad1024e10) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: support workers for bundle

### Patch Changes

- Updated dependencies [[`fc3afe3`](https://github.com/weapp-vite/weapp-vite/commit/fc3afe361e404e6eabfe587edf073cfad1024e10)]:
  - @weapp-core/schematics@1.0.8

## 2.0.2

### Patch Changes

- [`b32c939`](https://github.com/weapp-vite/weapp-vite/commit/b32c9395ba592a1ea176a553b693ac9c3bee89bf) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: update deps
  fix: [#87](https://github.com/weapp-vite/weapp-vite/issues/87)
  fix: [#86](https://github.com/weapp-vite/weapp-vite/issues/86)
- Updated dependencies [[`b32c939`](https://github.com/weapp-vite/weapp-vite/commit/b32c9395ba592a1ea176a553b693ac9c3bee89bf)]:
  - weapp-ide-cli@2.0.9

## 2.0.1

### Patch Changes

- [`61c7e8b`](https://github.com/weapp-vite/weapp-vite/commit/61c7e8b1d7ea3c4f6c0fcb4dc73b016693d45204) Thanks [@sonofmagic](https://github.com/sonofmagic)! - ---
  - chore: 更改模板组件行为
  - chore: weapp-vite 依赖项 resolve

- [`8682d07`](https://github.com/weapp-vite/weapp-vite/commit/8682d07cb9e9fb34acf1ce8c38756d38c005cd35) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: build error and add semver/functions/parse as dep

- Updated dependencies [[`cac6148`](https://github.com/weapp-vite/weapp-vite/commit/cac6148819fb25f541e6d6b5edebcf33b935ae04), [`61c7e8b`](https://github.com/weapp-vite/weapp-vite/commit/61c7e8b1d7ea3c4f6c0fcb4dc73b016693d45204), [`ed79551`](https://github.com/weapp-vite/weapp-vite/commit/ed795512f7ddc9fbe0b2be5f67172257439ad7c2), [`4f72349`](https://github.com/weapp-vite/weapp-vite/commit/4f723498d7a4db28eba5a50f6fccda6b78a10020), [`8682d07`](https://github.com/weapp-vite/weapp-vite/commit/8682d07cb9e9fb34acf1ce8c38756d38c005cd35), [`f15117e`](https://github.com/weapp-vite/weapp-vite/commit/f15117e42630f2b2452fb55db2daa580b98ac0b4)]:
  - @weapp-core/init@1.1.15
  - @weapp-core/shared@1.0.5

## 2.0.1-alpha.5

### Patch Changes

- Updated dependencies [[`ed79551`](https://github.com/weapp-vite/weapp-vite/commit/ed795512f7ddc9fbe0b2be5f67172257439ad7c2)]:
  - @weapp-core/init@1.1.15-alpha.5

## 2.0.1-alpha.4

### Patch Changes

- Updated dependencies [[`f15117e`](https://github.com/weapp-vite/weapp-vite/commit/f15117e42630f2b2452fb55db2daa580b98ac0b4)]:
  - @weapp-core/init@1.1.15-alpha.4

## 2.0.1-alpha.3

### Patch Changes

- Updated dependencies [[`cac6148`](https://github.com/weapp-vite/weapp-vite/commit/cac6148819fb25f541e6d6b5edebcf33b935ae04)]:
  - @weapp-core/init@1.1.15-alpha.3

## 2.0.1-alpha.2

### Patch Changes

- [`8682d07`](https://github.com/weapp-vite/weapp-vite/commit/8682d07cb9e9fb34acf1ce8c38756d38c005cd35) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: build error and add semver/functions/parse as dep

- Updated dependencies [[`8682d07`](https://github.com/weapp-vite/weapp-vite/commit/8682d07cb9e9fb34acf1ce8c38756d38c005cd35)]:
  - @weapp-core/shared@1.0.5-alpha.0
  - @weapp-core/init@1.1.15-alpha.2

## 2.0.1-alpha.1

### Patch Changes

- Updated dependencies [[`4f72349`](https://github.com/weapp-vite/weapp-vite/commit/4f723498d7a4db28eba5a50f6fccda6b78a10020)]:
  - @weapp-core/init@1.1.15-alpha.1

## 2.0.1-alpha.0

### Patch Changes

- [`61c7e8b`](https://github.com/weapp-vite/weapp-vite/commit/61c7e8b1d7ea3c4f6c0fcb4dc73b016693d45204) Thanks [@sonofmagic](https://github.com/sonofmagic)! - ---
  - chore: 更改模板组件行为
  - chore: weapp-vite 依赖项 resolve

- Updated dependencies [[`61c7e8b`](https://github.com/weapp-vite/weapp-vite/commit/61c7e8b1d7ea3c4f6c0fcb4dc73b016693d45204)]:
  - @weapp-core/init@1.1.15-alpha.0

## 2.0.0

### Major Changes

- [`1335093`](https://github.com/weapp-vite/weapp-vite/commit/13350939181bf2b289b1954b00c608cd5013be66) Thanks [@sonofmagic](https://github.com/sonofmagic)! - # Breaking Changes
  - 现在添加了静态的 `wxml` 分析引擎，会自动分析所有引入的组件，页面, 以及 `<import/>`, `<include/>` 标签等等，所以现在不会默认复制所有的 `wxml` 文件到编译目录 `dist` 目录下

### Patch Changes

- Updated dependencies [[`8ddfc97`](https://github.com/weapp-vite/weapp-vite/commit/8ddfc97a5706a25fa146b10fa43b7dc626a9f893)]:
  - @weapp-core/init@1.1.14

## 1.9.3

### Patch Changes

- [`7a40299`](https://github.com/weapp-vite/weapp-vite/commit/7a402997b471a3ce31584121c25fcd6f7a2f7b9d) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 使用 JSON.TS 生成 JSON 时存在的问题

- Updated dependencies [[`0af89c5`](https://github.com/weapp-vite/weapp-vite/commit/0af89c5837046dfca548d62427adba9b4afc2d6a)]:
  - @weapp-core/logger@1.0.2
  - @weapp-core/init@1.1.13
  - weapp-ide-cli@2.0.8

## 1.9.2

### Patch Changes

- [`4bfc306`](https://github.com/weapp-vite/weapp-vite/commit/4bfc306706a6e187c40487a2b4b0be6f47def031) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: auto import glob issue

## 1.9.1

### Patch Changes

- [`ea7be91`](https://github.com/weapp-vite/weapp-vite/commit/ea7be91e0d230b499691ae75239659c4586346af) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: support multi-platform software

- [`258d915`](https://github.com/weapp-vite/weapp-vite/commit/258d915b2fb044df4884d69260d76bed5217de6a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持自定义 wxss 指令来跳过 scss,less,postcss-import 的编译

- [`3e55905`](https://github.com/weapp-vite/weapp-vite/commit/3e559054258cd607746b319a5f271650020fe3b9) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: support wxml #ifdef and #endif

- [`0cd9365`](https://github.com/weapp-vite/weapp-vite/commit/0cd936514022d3ce5464f588a126f37f9a0372f4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 添加条件编译样式的插件

- Updated dependencies [[`c2f29a1`](https://github.com/weapp-vite/weapp-vite/commit/c2f29a15a651389175fbe7cb5c6e1644bcaafd1c), [`ea7be91`](https://github.com/weapp-vite/weapp-vite/commit/ea7be91e0d230b499691ae75239659c4586346af)]:
  - @weapp-core/init@1.1.12
  - weapp-ide-cli@2.0.7

## 1.9.0

### Minor Changes

- [`c05dc77`](https://github.com/weapp-vite/weapp-vite/commit/c05dc7720cc8cd7c921a5ba7a97221941c91cadb) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: release auto import components

## 1.8.4

### Patch Changes

- [`27fe9bb`](https://github.com/weapp-vite/weapp-vite/commit/27fe9bb31dffdb43387326f7a2d5db004e825622) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持自动导入 vant 和 tdesign 组件

## 1.8.3

### Patch Changes

- [`d62c59b`](https://github.com/weapp-vite/weapp-vite/commit/d62c59b415b73a31a6c99369d460bfd80b11b596) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: add TDesignResolver for auto-import

## 1.8.2

### Patch Changes

- [`a7f1f21`](https://github.com/weapp-vite/weapp-vite/commit/a7f1f21c2952b4b2f5c1fa822cba32671fe8af80) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 开放 auto import 组件功能

- [`145e036`](https://github.com/weapp-vite/weapp-vite/commit/145e03624e6e205f8bd314ec4220e289d9a526f4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: add entry type

- Updated dependencies [[`145e036`](https://github.com/weapp-vite/weapp-vite/commit/145e03624e6e205f8bd314ec4220e289d9a526f4)]:
  - @weapp-core/schematics@1.0.7

## 1.8.1

### Patch Changes

- [`239b5f0`](https://github.com/weapp-vite/weapp-vite/commit/239b5f0e3f2b8905fba86ca8c754174c82f5c1c4) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: build npm env default 'production'

## 1.8.0

### Minor Changes

- [`9bb7be0`](https://github.com/weapp-vite/weapp-vite/commit/9bb7be0acd28381404cfd06b3f44472d8dd17b90) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 更改 wxml,wxs 以及静态资源文件的构建时序

### Patch Changes

- [`cc9d70f`](https://github.com/weapp-vite/weapp-vite/commit/cc9d70fa8b359fe0202cac32eb36d20cf6b065bc) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 生成脚手架支持 dirs 和 filenames 配置

- [`53739f1`](https://github.com/weapp-vite/weapp-vite/commit/53739f1f5c298572f2d7bcde49140041b87f9c54) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: [#64](https://github.com/weapp-vite/weapp-vite/issues/64)

- Updated dependencies [[`cc9d70f`](https://github.com/weapp-vite/weapp-vite/commit/cc9d70fa8b359fe0202cac32eb36d20cf6b065bc), [`5735e56`](https://github.com/weapp-vite/weapp-vite/commit/5735e5651a793611489afbbd7982241b6792f8fc)]:
  - @weapp-core/schematics@1.0.6
  - @weapp-core/init@1.1.11

## 1.7.8

### Patch Changes

- [`7afc501`](https://github.com/weapp-vite/weapp-vite/commit/7afc501752c3f1a6ab839502233801bb7cd26c60) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 尝试修复热更新文件无限递归调用导致栈溢出的问题

## 1.7.7

### Patch Changes

- [`b794a55`](https://github.com/weapp-vite/weapp-vite/commit/b794a5562095c4f058e35c62928eec4f6c0fe55e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: [#59](https://github.com/weapp-vite/weapp-vite/issues/59)
  feat: 优化清空目录的方式

## 1.7.6

### Patch Changes

- [`9daa971`](https://github.com/weapp-vite/weapp-vite/commit/9daa971ffb8a2ffec3e26e7e186b8d75708a8cf0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 支持内联 wxs 引入其他的 wxs 文件

- Updated dependencies [[`9daa971`](https://github.com/weapp-vite/weapp-vite/commit/9daa971ffb8a2ffec3e26e7e186b8d75708a8cf0)]:
  - @weapp-core/init@1.1.10

## 1.7.5

### Patch Changes

- [`795cdef`](https://github.com/weapp-vite/weapp-vite/commit/795cdef24c3edf08441b38832cd1305ed2a69e63) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持文件夹index文件自动寻址

## 1.7.4

### Patch Changes

- [`1a7d4c0`](https://github.com/weapp-vite/weapp-vite/commit/1a7d4c0e6406626317bb76a095d6759ae94d9d3e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: add vite as dependencies

- Updated dependencies [[`53d5903`](https://github.com/weapp-vite/weapp-vite/commit/53d5903cf60e7b2316bdbc6d9dcadac16a7517bf)]:
  - @weapp-core/init@1.1.9

## 1.7.3

### Patch Changes

- [`29d4c63`](https://github.com/weapp-vite/weapp-vite/commit/29d4c63ec26fb061a20e70bb698c8df90e7308c5) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 优化日志和构建hook的显示

## 1.7.2

### Patch Changes

- [`7fe8291`](https://github.com/weapp-vite/weapp-vite/commit/7fe829157b6609f0801338e6ac165271644ccc04) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复 watch 热更新问题

## 1.7.1

### Patch Changes

- [`4bc81a1`](https://github.com/weapp-vite/weapp-vite/commit/4bc81a13712769de7662f216700c5c67592711c6) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: wxs 增强支持分析与提取

- Updated dependencies [[`7f9c36a`](https://github.com/weapp-vite/weapp-vite/commit/7f9c36a30e41b4a2b95e61080f645b7c169fe847), [`c11d076`](https://github.com/weapp-vite/weapp-vite/commit/c11d07684c4592700a1141f2dc83dc3ce08c6676)]:
  - @weapp-core/init@1.1.8
  - @weapp-core/shared@1.0.4

## 1.7.0

### Minor Changes

- [`ace78e9`](https://github.com/weapp-vite/weapp-vite/commit/ace78e9c9d8ec82942f14d41bed293484bba765f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 增加 wxml 增强模式,支持 @ 加修饰符写法

### Patch Changes

- [`57f2d21`](https://github.com/weapp-vite/weapp-vite/commit/57f2d217e95b48815cd8293ac35de354ffb69d1b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持独立分包拥有自己的构建依赖配置

## 1.6.9

### Patch Changes

- [`0e2c9cb`](https://github.com/weapp-vite/weapp-vite/commit/0e2c9cb24c5a7dd803aaded340820ed4a1522f52) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持 Skyline 全局工具栏 appBar

- Updated dependencies [[`0e2c9cb`](https://github.com/weapp-vite/weapp-vite/commit/0e2c9cb24c5a7dd803aaded340820ed4a1522f52)]:
  - @weapp-core/schematics@1.0.5
  - @weapp-core/init@1.1.7

## 1.6.8

### Patch Changes

- [`33933ad`](https://github.com/weapp-vite/weapp-vite/commit/33933ad2059a142a28df488bffbf6939d2f6ad1b) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 独立分包支持构建 npm

- Updated dependencies [[`33933ad`](https://github.com/weapp-vite/weapp-vite/commit/33933ad2059a142a28df488bffbf6939d2f6ad1b)]:
  - @weapp-core/schematics@1.0.4

## 1.6.7

### Patch Changes

- [`4b7b64a`](https://github.com/weapp-vite/weapp-vite/commit/4b7b64a692e5cb700160452f0f1b3b021408d507) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持在 json.[jt]s 中传入上下文和编译变量

## 1.6.6

### Patch Changes

- [`4f95b16`](https://github.com/weapp-vite/weapp-vite/commit/4f95b16923d5e9646aec6cf8d726316e2d5ab0ec) Thanks [@sonofmagic](https://github.com/sonofmagic)! - - feat: 支持 html 作为 wxml 的后缀，以便复用 html 相关的插件和工具链
  - chore: 更新相关依赖包

## 1.6.5

### Patch Changes

- [`d818041`](https://github.com/weapp-vite/weapp-vite/commit/d8180411fb76102c6a0f792e90246715880993ad) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: dts 中对于 vite/client 的继承和智能提示

- Updated dependencies [[`d818041`](https://github.com/weapp-vite/weapp-vite/commit/d8180411fb76102c6a0f792e90246715880993ad)]:
  - @weapp-core/init@1.1.6

## 1.6.4

### Patch Changes

- [`5488a42`](https://github.com/weapp-vite/weapp-vite/commit/5488a42dcd9b6848f29c9f0ac5797d3330165901) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持使用 ts/js 来配置 json 文件 index.json.ts/js

- [`1170293`](https://github.com/weapp-vite/weapp-vite/commit/117029308b4740e84b3efbf0413f8dda7abea796) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 添加 copy 配置项

- Updated dependencies [[`5488a42`](https://github.com/weapp-vite/weapp-vite/commit/5488a42dcd9b6848f29c9f0ac5797d3330165901), [`1825f02`](https://github.com/weapp-vite/weapp-vite/commit/1825f024172dfeb357536c0aaeba6c4d53d97196)]:
  - @weapp-core/schematics@1.0.3
  - @weapp-core/init@1.1.5

## 1.6.3

### Patch Changes

- [`e7a95cd`](https://github.com/weapp-vite/weapp-vite/commit/e7a95cd26f5c94e3ef95c82dfd8e8fe11e356c85) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复多个分包提前返回的场景

## 1.6.2

### Patch Changes

- [`583b913`](https://github.com/weapp-vite/weapp-vite/commit/583b913212c5e5b080975a5e946f8d0ea6828aa7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: add weapp.tsconfigPaths for tsconfigPaths plugin

- Updated dependencies [[`583b913`](https://github.com/weapp-vite/weapp-vite/commit/583b913212c5e5b080975a5e946f8d0ea6828aa7)]:
  - @weapp-core/init@1.1.4

## 1.6.1

### Patch Changes

- [`f0523bc`](https://github.com/weapp-vite/weapp-vite/commit/f0523bc120655282fa411380c8fc227632f1460e) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 支持自定义 custom-tab-bar, 需要设置 tabBar.custom 为 true 来开启

- Updated dependencies [[`f0523bc`](https://github.com/weapp-vite/weapp-vite/commit/f0523bc120655282fa411380c8fc227632f1460e), [`228e4d2`](https://github.com/weapp-vite/weapp-vite/commit/228e4d2a9f780c018b13e91e15d1057d3c1360e0)]:
  - @weapp-core/schematics@1.0.2
  - @weapp-core/init@1.1.3

## 1.6.0

### Minor Changes

- [`5326cfc`](https://github.com/weapp-vite/weapp-vite/commit/5326cfc8a2d55d50414d557b15cf376cf36449d0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 去除 chokidar 和 watch 选项，改用 vite 内置的 watcher

## 1.5.6

### Patch Changes

- Updated dependencies [[`401fc58`](https://github.com/weapp-vite/weapp-vite/commit/401fc584fad1c884ac8f276f3dc4daccde9fe659)]:
  - @weapp-core/init@1.1.2

## 1.5.5

### Patch Changes

- [`df1303b`](https://github.com/weapp-vite/weapp-vite/commit/df1303bfbeef5613524b07142d1493aeb3c471f1) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 打包产物消失的问题

## 1.5.4

### Patch Changes

- [`2e6baf1`](https://github.com/weapp-vite/weapp-vite/commit/2e6baf1e0001477ca1d3df7ea67a5327533da196) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 删除不正确的依赖项

## 1.5.3

### Patch Changes

- Updated dependencies [[`bc9f19d`](https://github.com/weapp-vite/weapp-vite/commit/bc9f19dcf73e38b6b8a835a3e4660980eb1d9a7b)]:
  - @weapp-core/init@1.1.1

## 1.5.2

### Patch Changes

- [`8804452`](https://github.com/weapp-vite/weapp-vite/commit/8804452270184c7eb48d409ca2ec49e5b4d7599f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 分包 json 文件 copy 与 build 清空逻辑修复

## 1.5.1

### Patch Changes

- [`29dbbdc`](https://github.com/weapp-vite/weapp-vite/commit/29dbbdc356915e4778baccf6ec2f5ba67dd01781) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 添加 sitemap.json 和 theme.json 支持

- Updated dependencies [[`e0f4c38`](https://github.com/weapp-vite/weapp-vite/commit/e0f4c386823ec99c653ad2b5e1cbf4344ac632b4), [`e428516`](https://github.com/weapp-vite/weapp-vite/commit/e428516fd993bd9b4081c12773d614bf30fd48cd)]:
  - @weapp-core/schematics@1.0.1
  - @weapp-core/init@1.1.0

## 1.5.0

### Minor Changes

- [`95e195c`](https://github.com/weapp-vite/weapp-vite/commit/95e195c0400438833e63417c90030f5e296b5d29) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 添加生成脚手架功能

### Patch Changes

- Updated dependencies [[`1d84143`](https://github.com/weapp-vite/weapp-vite/commit/1d8414388e2fb18d4ccec0d743de787d934e772e), [`1d84143`](https://github.com/weapp-vite/weapp-vite/commit/1d8414388e2fb18d4ccec0d743de787d934e772e)]:
  - @weapp-core/init@1.0.9
  - @weapp-core/schematics@1.0.0

## 1.4.5

### Patch Changes

- [`518046e`](https://github.com/weapp-vite/weapp-vite/commit/518046ec1cd9e6bc132f8a7dea03d73962c20f31) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 直接执行 `npx weapp init` 会报出 `typescript` 找不到错误的问题

## 1.4.4

### Patch Changes

- Updated dependencies [[`1596334`](https://github.com/weapp-vite/weapp-vite/commit/159633422903bf3b5a5a3015bc0c495ec672c308)]:
  - @weapp-core/shared@1.0.3
  - @weapp-core/init@1.0.8

## 1.4.3

### Patch Changes

- [`90ecbab`](https://github.com/weapp-vite/weapp-vite/commit/90ecbabb3b5d0c6b276670c26bc10de60ac5c237) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 支持自动处理分包 `entry` 文件后缀

## 1.4.2

### Patch Changes

- [`9831c09`](https://github.com/weapp-vite/weapp-vite/commit/9831c097e0344a7313a6185f3672ce28ed645d42) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 允许在 json 里的 usingComponents 使用别名

- Updated dependencies [[`e15adce`](https://github.com/weapp-vite/weapp-vite/commit/e15adce483e9b47ef836680df49321db5431ac31)]:
  - @weapp-core/shared@1.0.2
  - @weapp-core/init@1.0.7

## 1.4.1

### Patch Changes

- [`c6d3b43`](https://github.com/weapp-vite/weapp-vite/commit/c6d3b43aba1d465f8353cde04d21113e0766ed8d) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix:

- Updated dependencies [[`c6d3b43`](https://github.com/weapp-vite/weapp-vite/commit/c6d3b43aba1d465f8353cde04d21113e0766ed8d)]:
  - @weapp-core/init@1.0.6

## 1.4.0

### Minor Changes

- [`a5e2cbe`](https://github.com/weapp-vite/weapp-vite/commit/a5e2cbe3e811e89accc5932cb8e0a5d3ad3322b7) Thanks [@sonofmagic](https://github.com/sonofmagic)! - <br/>
  - feat: 独立分包单独进行构建
  - feat: 配置 `json` 支持注释

## 1.3.4

### Patch Changes

- [`7a249e7`](https://github.com/weapp-vite/weapp-vite/commit/7a249e7903cbf27e28aa3583e035707f1e433bcb) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: 添加 watcher 输出日志

## 1.3.3

### Patch Changes

- [`b480be8`](https://github.com/weapp-vite/weapp-vite/commit/b480be86bd1ece7f6eec2e873d44f4883a62ea50) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复 envDir 配置选项

## 1.3.2

### Patch Changes

- [`f905c14`](https://github.com/weapp-vite/weapp-vite/commit/f905c140f20b22583c8a2b713f73c46bdf927b1f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: json 文件重复 emit 问题

## 1.3.1

### Patch Changes

- [`dae031f`](https://github.com/weapp-vite/weapp-vite/commit/dae031f2e2c6aa319c1fb6d4537182495433c722) Thanks [@sonofmagic](https://github.com/sonofmagic)! - refactor: 整理依赖项提交

## 1.3.0

### Minor Changes

- [`b52d53a`](https://github.com/weapp-vite/weapp-vite/commit/b52d53ac848823b51e293c2e9318d82cc7d003f0) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 改进现有的依赖分析算法

## 1.2.5

### Patch Changes

- Updated dependencies [[`374bd9d`](https://github.com/weapp-vite/weapp-vite/commit/374bd9d22ad9df1aac65338f741b6fcc70bd342c)]:
  - @weapp-core/init@1.0.5

## 1.2.4

### Patch Changes

- [`8fe26ae`](https://github.com/weapp-vite/weapp-vite/commit/8fe26ae86f1365f46a2242e616441c7cfd7c7926) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复 build 构建后不停止的问题

- Updated dependencies [[`8fe26ae`](https://github.com/weapp-vite/weapp-vite/commit/8fe26ae86f1365f46a2242e616441c7cfd7c7926)]:
  - weapp-ide-cli@2.0.6

## 1.2.3

### Patch Changes

- [`3499363`](https://github.com/weapp-vite/weapp-vite/commit/34993636a593f95b349007befbf228c4449551a9) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: npm 包构建报错问题

## 1.2.2

### Patch Changes

- [`a0b7eb9`](https://github.com/weapp-vite/weapp-vite/commit/a0b7eb98a54ba80ebe3da439908be521a1121a75) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复 build 会 watch 和依赖死循环问题

## 1.2.1

### Patch Changes

- [`db848f9`](https://github.com/weapp-vite/weapp-vite/commit/db848f929ba144ec82a87d37c7195d98c93b92d8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 使用 fdir 替换 klaw for better performance

## 1.2.0

### Minor Changes

- [`aa14554`](https://github.com/weapp-vite/weapp-vite/commit/aa14554bc6c5dec7ca56f0a70368e6b612dc9cca) Thanks [@sonofmagic](https://github.com/sonofmagic)! - feat: 添加自动构建 npm 算法

## 1.1.7

### Patch Changes

- [`1df6bab`](https://github.com/weapp-vite/weapp-vite/commit/1df6baba4419816260ae4e144e32331edba08ee8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: 修复不正确的 wxss 产物路径问题

## 1.1.6

### Patch Changes

- [`de1b0f2`](https://github.com/weapp-vite/weapp-vite/commit/de1b0f2f88a37f0ea04f10787100ab5f3a36c192) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: [#6](https://github.com/weapp-vite/weapp-vite/issues/6) 由于 `typescript` 文件作为入口的时候，`css` 样式文件没有被正确的处理 导致的这个问题

## 1.1.5

### Patch Changes

- [`5cc86a5`](https://github.com/weapp-vite/weapp-vite/commit/5cc86a5be6eb7caa6bedbf586f04489ad90d0411) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: dist watch 目录无限死循环问题

## 1.1.4

### Patch Changes

- [`584fe62`](https://github.com/weapp-vite/weapp-vite/commit/584fe6211f14d88779a711edba72e682b24ac59f) Thanks [@sonofmagic](https://github.com/sonofmagic)! - fix: css preprocessCSS error

## 1.1.3

### Patch Changes

- Updated dependencies [[`c0146d3`](https://github.com/weapp-vite/weapp-vite/commit/c0146d31304f35db5b3a03aa9f9497ed46688730)]:
  - @weapp-core/init@1.0.4
  - weapp-ide-cli@2.0.5

## 1.1.2

### Patch Changes

- [`598753c`](https://github.com/weapp-vite/weapp-vite/commit/598753ced4f0c40ec971b28a4e98e4a18b35525a) Thanks [@sonofmagic](https://github.com/sonofmagic)! - chore: deps upgrade

- Updated dependencies [[`598753c`](https://github.com/weapp-vite/weapp-vite/commit/598753ced4f0c40ec971b28a4e98e4a18b35525a)]:
  - weapp-ide-cli@2.0.4

## 1.1.1

### Patch Changes

- [`b40bc77`](https://github.com/sonofmagic/weapp-tailwindcss/commit/b40bc7716861343bc63ca3a9fa8ade9388614ae8) Thanks [@sonofmagic](https://github.com/sonofmagic)! - Date: 2024-09-01
  - 重构 `vite` 上下文的实现
  - 优化自定义的路径的显示效果

- Updated dependencies [[`b40bc77`](https://github.com/sonofmagic/weapp-tailwindcss/commit/b40bc7716861343bc63ca3a9fa8ade9388614ae8)]:
  - weapp-ide-cli@2.0.3
  - @weapp-core/init@1.0.3

## 1.1.0

### Minor Changes

- [`5507cd8`](https://github.com/sonofmagic/weapp-tailwindcss/commit/5507cd8c38fc0f0821548cb1f8382ae8e9d5fbf9) Thanks [@sonofmagic](https://github.com/sonofmagic)! - support cli mode param

  releated: https://github.com/sonofmagic/weapp-tailwindcss/discussions/369

## 1.0.6

### Patch Changes

- Updated dependencies [6f469c3]
  - weapp-ide-cli@2.0.2

## 1.0.3

### Patch Changes

- fbb1ed7: 修复 `@weapp-core/init` 和 `weapp-vite` 的一些问题
- Updated dependencies [fbb1ed7]
  - @weapp-core/init@1.0.2

## 1.0.2

### Patch Changes

- f7a2d5d: fix: watcher do not close error
- Updated dependencies [f7a2d5d]
  - @weapp-core/init@1.0.1
  - @weapp-core/logger@1.0.1
  - @weapp-core/shared@1.0.1
  - weapp-ide-cli@2.0.1

## 1.0.1

### Patch Changes

- 2e458bb: fix: Cannot find module `weapp-vite/config` error

## 1.0.0

### Major Changes

- 36f5a7c: release major version

### Patch Changes

- 80ce9ca: `@weapp-ide-cli` cjs -> esm ( `type: module` ) (BREAKING CHANGE!)

  `weapp-vite` use `@weapp-ide-cli`

  `vite.config.ts` support

  enhance `@weapp-core/init`

- 0fc5083: release alpha
- f22c535: chore: compact for `weapp-vite`
- 2b7be6d: feat: add serve watch files
- Updated dependencies [80ce9ca]
- Updated dependencies [0fc5083]
- Updated dependencies [f22c535]
- Updated dependencies [36f5a7c]
- Updated dependencies [2b7be6d]
  - weapp-ide-cli@2.0.0
  - @weapp-core/shared@1.0.0
  - @weapp-core/init@1.0.0
  - @weapp-core/logger@1.0.0

## 1.0.0-alpha.4

### Major Changes

- 36f5a7c: release major version

### Patch Changes

- Updated dependencies [36f5a7c]
  - @weapp-core/logger@1.0.0-alpha.1
  - @weapp-core/shared@1.0.0-alpha.4
  - @weapp-core/init@1.0.0-alpha.4
  - weapp-ide-cli@2.0.0-alpha.2

## 0.0.2-alpha.3

### Patch Changes

- 792f50c: chore: compact for `weapp-vite`
- Updated dependencies [792f50c]
  - weapp-ide-cli@2.0.0-alpha.1
  - @weapp-core/logger@0.0.1-alpha.0
  - @weapp-core/shared@0.0.2-alpha.3
  - @weapp-core/init@0.0.2-alpha.3

## 0.0.2-alpha.2

### Patch Changes

- ffa21da: `@weapp-ide-cli` cjs -> esm ( `type: module` ) (BREAKING CHANGE!)

  `weapp-vite` use `@weapp-ide-cli`

  `vite.config.ts` support

  enhance `@weapp-core/init`

- Updated dependencies [ffa21da]
  - weapp-ide-cli@2.0.0-alpha.0
  - @weapp-core/shared@0.0.2-alpha.2
  - @weapp-core/init@0.0.2-alpha.2

## 0.0.2-alpha.1

### Patch Changes

- a4adb3f: feat: add serve watch files
- Updated dependencies [a4adb3f]
  - @weapp-core/shared@0.0.2-alpha.1
  - @weapp-core/init@0.0.2-alpha.1

## 0.0.2-alpha.0

### Patch Changes

- f28a193: release alpha
- Updated dependencies [f28a193]
  - @weapp-core/shared@0.0.2-alpha.0
  - @weapp-core/init@0.0.2-alpha.0

## 0.0.1

### Patch Changes

- f01681a: release version
- Updated dependencies [f01681a]
  - @weapp-core/shared@0.0.1
  - @weapp-core/init@0.0.1
