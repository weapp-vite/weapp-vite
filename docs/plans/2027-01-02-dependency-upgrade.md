# 依赖升级评估与验证

## 结论

- TypeScript 默认版本继续使用 6.0.3。TypeScript 7.1.2 的原生 CLI 在纯 TypeScript 项目检查中通过，但当前 `vue-tsc` 与 Volar 组合还不能运行 TypeScript 7.1 的 SFC 检查。
- 本轮没有将 TS7 设为默认编译器，也没有声称完成 Volar/SFC 原生 API 迁移。阻塞点是 `vue-tsc`、`@vue/language-core` 与 Volar 仍依赖旧同步 Compiler API。文档记录了 API 差异和可复现失败入口。
- 根目录增加 TypeScript 7.1.2 native API 开发依赖、TS6/TS7 AST 与项目诊断对照，以及可复现性能脚本。发布包仍依赖 TypeScript 6.0.3。
- 已升级兼容的补丁和次版本依赖，以及 `comment-json` 6、`pngjs` 8。
- Sass、Rollup、Mermaid 和 GraphQL 的候选主版本仍被当前上游依赖范围阻挡，暂时保留现有版本。
- GitHub Actions 中的 `peter-evans/create-pull-request` 已从 v8.1.5 更新至 v8.1.7，并继续使用完整 commit SHA 固定版本。
- Rust 依赖锁文件未改动。本机 Rust 1.86 无法构建仓库当前锁定的部分依赖，因此本轮未保留 Cargo 更新。
- Web 运行时的增量已逐模块归因到 `domhandler` 6.0.1 → 6.0.2 与 `entities` 9.0.0 → 9.0.1。相应预算只计入实测成本，报告保留产物变化。

## TypeScript 7.1 兼容性

TypeScript 7.1.2 的包根导出不再提供旧 Compiler API。新 API 位于 `typescript/sync` 等子路径，并通过原生编译器进程处理 AST 和项目状态。

本轮添加的 `pnpm check:typescript-native-api` 会用 TS6 旧 API 与 TS7 原生 API 解析同一配置源码、比较 AST，并用两套 API 检查同一个 TypeScript 项目。TS7 原生路径经 `API.createProgram` 执行语法、绑定、语义和全局诊断，覆盖 969 个根文件且没有诊断，最后释放 Program 与 source-file lease。这验证了新 API 的项目检查能力，但仍不等于 Volar 或 Vue SFC 集成已经完成。TypeScript 7 的同步 API 通过原生进程请求承载，Program、Checker 与语言服务接口已更换。它不能作为旧 `typescript` 模块的直接替代品。

TypeScript 7.1.2 下实际执行 `vue-tsc@3.4.6 --noEmit -p packages/weapp-vite/tsconfig.json` 会以 `ERR_PACKAGE_PATH_NOT_EXPORTED` 退出，缺失导出是 `typescript/lib/tsc`。`vue-tsc` 虽声明 peer `typescript >=5.0.0`，其实现仍使用旧入口，因此 semver 声明不能代表 TS7 原生 API 兼容。已核对的 `@volar/typescript@2.4.36` 和 `2.5.0-alpha.4` 都将 TypeScript peer 限制为 `<7`，其实现依赖旧 `Program`、`LanguageService` 与同步 Compiler API。即使单独运行 TS7 CLI 或原生 `API.createProgram` 成功，也不能证明 Vue SFC 检查、Volar 语言服务或项目声明生成已经兼容。

仓库因此保留 TypeScript 6.0.3 默认依赖，维持 TypeScript 5/6 消费者所使用的旧 API 和声明路径。TypeScript 5.9.3 下 wevu 与 weapp-ide-cli 的源码类型检查通过，但 TypeScript 5 的完整消费者矩阵未在本地单独执行。本轮不把 TS7 的原生 CLI 检查当成 SFC 检查替代品。

### 原生 CLI 性能对比

在同一 worktree、同一份 `packages/weapp-vite/tsconfig.json`、`--noEmit` 条件下交替运行编译器五次。测量为进程墙钟时间，包含 CLI 启动。两个版本都成功完成。

| 轮次 | TypeScript 6.0.3 | TypeScript 7.1.2 |
| --- | ---: | ---: |
| 1 | 6.33 秒 | 0.61 秒 |
| 2 | 6.39 秒 | 0.61 秒 |
| 3 | 6.42 秒 | 0.63 秒 |
| 4 | 6.38 秒 | 0.60 秒 |
| 5 | 6.35 秒 | 0.63 秒 |
| 中位数 | 6.38 秒 | 0.61 秒 |

测量环境为 Node.js 24.22.1、macOS arm64。该项目上的 TS7 CLI 中位数约快 10.4 倍，墙钟时间降低约 90.4%。可用 `pnpm benchmark:typescript` 复现，默认对每个编译器预热一次再交替测量五次。对应命令如下。

```sh
node_modules/typescript/bin/tsc -p packages/weapp-vite/tsconfig.json --noEmit
node_modules/@typescript/native/bin/tsc -p packages/weapp-vite/tsconfig.json --noEmit
```

该数字只适用于原生 CLI 的 TypeScript 项目检查。当前 workspace 仍保留 TS6 声明供旧 API 消费者使用，且 TS7 的 Vue/Volar SFC 路径未能启动，所以该结果不是 TS7 完整应用验收，也不表示 IDE 语言服务或声明生成已达到同样提速。

## Web 运行时体积变化

PR CI 的完整模块报告显示，依赖树中 `domhandler` 从 6.0.1 升至 6.0.2，Web 典型页面、复杂组件和公共入口典型页面均增加 863 B production；`entities` 从 9.0.0 升至 9.0.1 后抵消完整 Provider 中 4 B，因此完整 Provider 净增 859 B。模块清单显示这些差值都来自对应版本目录下的 parser 依赖文件。

| Web 阶梯 | production 增量 | gzip 增量 |
| --- | ---: | ---: |
| 典型页面 | 863 B | 339 B |
| 复杂组件 | 863 B | 367 B |
| 公共入口典型页面 | 863 B | 364 B |
| 完整 Provider | 859 B | 337 B |

其余 Web 阶梯和六种小程序产物与基线一致。`scripts/runtime-size-config.ts` 将上述已归因成本加到受影响档位，继续沿用原有 5% 余量。该调整接纳这次依赖升级的实测产物，报告仍显示实际体积增加。

## 其它主版本

| 依赖 | 候选版本 | 结果 |
| --- | --- | --- |
| Sass 与 sass-embedded | 2.3.0 | 暂缓。Vite 8.4.6 的 peer 范围限定 Sass 与 sass-embedded 为 `^1.70.0`。 |
| Rollup | 5.2.1 | 暂缓。仓库使用的 `@rollup/plugin-commonjs@29.0.1` peer 范围只接受 Rollup 2、3、4。 |
| Mermaid | 13.0.0 | 暂缓。`vitepress-plugin-mermaid@2.0.17` 只接受 Mermaid 10 或 11。 |
| GraphQL | 17.2.0 | 暂缓。`graphql-request@7.4.0` peer 范围是 GraphQL 14 至 16。 |
| comment-json | 6.0.2 | 已升级。weapp-vite 与 wevu compiler 的配置解析测试通过。 |
| pngjs | 8.0.0 | 已升级。weapp-ide-cli 全量单测通过。 |

`pnpm peers check` 仍会报告 website 当前 Mermaid 12 与 `vitepress-plugin-mermaid` 的 peer 范围不符，以及 VitePress 2 alpha 与该插件要求的 VitePress 1 不符。这两项在本轮之前已经存在，升级 Mermaid 13 会扩大不兼容范围。

## Cargo 检查

本机 `rustc` 版本是 1.86.0。使用仅作用于当前 Cargo 命令的 rsproxy 稀疏索引覆盖检查更新后，Cargo 测试因当前依赖的最低 Rust 版本要求而停止，包括 Oxc 0.165.1 要求 Rust 1.99、N-API 3.18.0 要求 Rust 1.88，以及 smallvec 2.0 要求 Rust 1.100。Cargo.lock 恢复为基线状态，避免保留未经验证的解析结果。

## 验证记录

- `pnpm --filter weapp-ide-cli test` 通过，94 个测试文件、1328 项测试。
- `pnpm --filter @weapp-vite/volar test` 通过，11 个测试文件、59 项测试。
- `pnpm --filter @weapp-vite/wxml test` 通过，31 个测试文件、726 项测试。
- weapp-vite 中 comment-json 和配置解析相关的 6 个测试文件通过，共 63 项测试。
- weapp-vite 与 Volar 的 TypeScript 6 类型检查通过。
- vite-native 执行 `wv prepare` 后，TypeScript 6 `vue-tsc --noEmit` 通过。
- weapp-vite、Volar、WXML、weapp-ide-cli 公开类型测试通过。
- wevu 全包测试通过，129 个文件共 1500 项。TypeScript 5.9.3 下 wevu 与 weapp-ide-cli 的源码类型检查也通过。
- weapp-ide-cli 与 weapp-vite 的依赖构建链通过，覆盖 33 个 workspace build 任务。
- `pnpm check:typescript-native-api` 通过，原生 AST 对照结果一致且 source-file lease 已释放。
- `pnpm verify --mode quick` 通过。其依赖影响范围包含 179 个包，适用构建、lint、脚本测试和包级类型检查均通过。
- `pnpm check:pr-admission` 通过 154 项检查，`pnpm test:pr-actions` 通过 67 个文件、1334 项测试。
- GitHub Actions 版本标签 v8.1.7 对应 SHA 已通过远程 tag 查询核对。
