# 全仓依赖升级记录（2026-12-12）

本轮在 `main` 上升级兼容的 pnpm workspace 与工具链依赖，并更新 Rust 锁文件。未执行需要独立源码迁移的主版本升级，也未改动 vendored upstream、历史复现输入或固定性能基线。

## 升级结果

- pnpm 升至 `12.29.0`。workspace catalog、根目录及各 workspace manifest、锁文件、脚手架生成 catalog 和模板 corpus 默认 package manager 已同步。
- 兼容依赖包含 Babel 8.1.7、AI SDK 4.0.119 / 4.0.133 / 3.0.104、Vue language core 与 vue-tsc 3.4.1、Vue Router 5.7.1、Sass 1.109.0、TDesign 1.18.1、TypeScript Node 类型 26.6.12、Playwright 1.66.0 和 tsdown 0.23.10 等。
- 编译工具链更新到 Vite `8.4.2`、Rolldown `1.4.0`、Vite Plus `1.10.0`、DevTools `0.9.2` 和 `rolldown-plugin-dts` `0.30.5`。`0.31.0` 将 Rolldown peer range 提高到 `^1.5.0`，与 Vite `8.4.2` 固定的 `~1.4.0` 不兼容，因此本轮回退到兼容版本。Rolldown 在锁文件中保持单一版本。
- Vite `8.4.1` watcher 补丁已无冲突迁移到 `8.4.2`。完整 Web Optimizer 生命周期诊断仍复现关闭后留下 `deps_temp_*`，因此既有 waiver 更新为仅适用于 Vite `8.4.2` / Rolldown `1.4.0`。它仍按失败记录，未计入通过项。
- `glass-easel` 与 template compiler 更新到 `1.3.0`，适配器开发测试依赖也更新到 `1.3.0`。`weapp-vite` 的 DevTools Kit peer range 增加 `^0.9.0`，issue fixture 为仍使用 Vite `8.3.8` 的第三方依赖保留 DevTools `0.8.3`。
- `miniprogram-api-typings` 更新到 `5.3.2`，同步生成 API 类型来源、支持矩阵和脚手架 catalog。微信 `saveMediaToPhotosAlbum` 类型合约同步使用上游 `sources` 字段。
- `@mpcore/weapp-vite` 声明其类型配置和集成测试所用的 Vitest devDependencies，并通过 `@mpcore/vitest/config` 公共入口消费类型，避免跨包导入 sibling 源码后落入不同 Vitest peer 实例。
- Cargo 直接依赖未发现兼容升级。`Cargo.lock` 中 8 个传递 crate 在 Rust `1.99.1` 可用范围内更新，包括 Serde `1.0.230`、memchr `2.8.4` 和 unicode-segmentation `1.14.0`。
- 独立 `miniprogram-ci` runner 当前为 `2.1.31`，无过期依赖。GitHub Actions 固定 SHA 均与查询到的最新稳定 release 一致，未改动。

## 保留项

- 最新过期依赖复查只剩四个条目。`@vercel/detect-agent` `1.2.7` → `2.0.0` 和 TypeScript `6.0.3` → `7.0.2` 属于主版本升级，留给独立迁移评估。
- `rolldown` `1.4.0` → `1.5.0` 超出 Vite `8.4.2` 的 `~1.4.0` 配套范围。`@vitejs/devtools` `0.8.3` 保留在依赖 Vite `8.3.8` 的历史 issue fixture 中，workspace 主工具链已使用 `0.9.2`。
- 生产审计仍报告 1 项 high Zod advisory，受影响版本为 `3.25.76`，修复版本要求 Zod `4.6.6` 或更高。当前 `@a2ui/web_core@0.17.0` 依赖 Zod 3，并要求 `zod-to-json-schema` 与 Zod 3 配套。本轮未通过跨主版本 override 改变 A2UI 运行时组合。
- `pnpm peers check` 仍报告已有的 `graphql-request` / GraphQL 及 `vitepress-plugin-mermaid` / Mermaid 与 VitePress peer range 不匹配。

## 验证

- `pnpm install --frozen-lockfile` 通过，pnpm `12.29.0` 安装后锁文件解析为单一 Rolldown `1.4.0`。
- `pnpm run build:pkgs` 51/51、`pnpm run build:apps` 84/84、`pnpm run build:templates` 47/47、`pnpm run build:docs` 36/36 成功。Vite 完整产品诊断的 Web Optimizer waiver 除外。
- `pnpm run typecheck`、`pnpm run test:types` 90/90 和 `pnpm run lint` 76/76 通过。
- 最终 `pnpm test` 通过 2,795 个测试文件，12 个文件按既有配置跳过。2,807 个文件共 27,338 项测试中，27,320 项通过，18 项跳过。
- `pnpm run test:dependency-contracts` 中 Vite 必需产品契约和 Rolldown 七项产品契约通过。完整 Vite 生命周期另行运行时，在 Web Optimizer close 场景观察到临时缓存残留，并按已记录 waiver 标为失败。
- `rustup run 1.99.1 cargo test --locked --manifest-path packages/ast-native/Cargo.toml` 通过 23 项测试。`pnpm --filter @weapp-vite/ast-native run native:test` 通过 189 项测试。
- changeset、catalog、脚手架联动、workspace dependency protocol、Rolldown 单版本和 frontmatter 检查通过。`create-weapp-vite` 测试通过 49 个文件、419 项测试。
- `@mpcore/weapp-vite` 类型检查和 artifact host 集成测试通过，后者 1 个文件、3 项测试。
