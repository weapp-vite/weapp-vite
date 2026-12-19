# @weapp-vite/upload

## 0.0.0

### Minor Changes

- feat(upload): 新增独立包 `@weapp-vite/upload`，可直接上传或预览已构建的小程序，无需安装 `weapp-vite` 编译器。

  `weapp-vite` 默认安装该包，仅在上传或预览时加载。已有项目可继续使用 `wv upload`、`wv preview` 和 `wv build --upload`，各平台官方 SDK 仍按需安装。

### Patch Changes

- chore(deps): 升级兼容依赖并锁定官方编译工具链

  固定 Vite 8.4.4、Rolldown 1.5.0、tsdown 0.23.10、rolldown-plugin-dts 0.31.2 和 Vitest 5.1.2。Vite+ 升级至 1.11.0，并配套 core 8.4.4000。升级其余兼容依赖并同步模板 catalog。Rust/Oxc 更新至 0.163.0。

  保留 TypeScript 6.0.3，以满足 Volar 的 TypeScript <7 约束及现有编译器 API。已有预发行依赖继续保持原有基线，vite-tsconfig-paths 精确固定为 7.0.0-rc.3。

- Updated dependencies:
  - @weapp-core/logger@3.2.10
  - @weapp-core/shared@3.6.2
