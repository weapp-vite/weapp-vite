# @wevu/hooks

## 0.1.1

### Patch Changes

- chore(deps): 升级兼容依赖并锁定官方编译工具链

  固定 Vite 8.4.4、Rolldown 1.5.0、tsdown 0.23.10、rolldown-plugin-dts 0.31.2 和 Vitest 5.1.2。Vite+ 升级至 1.11.0，并配套 core 8.4.4000。升级其余兼容依赖并同步模板 catalog。Rust/Oxc 更新至 0.163.0。

  保留 TypeScript 6.0.3，以满足 Volar 的 TypeScript <7 约束及现有编译器 API。已有预发行依赖继续保持原有基线，vite-tsconfig-paths 精确固定为 7.0.0-rc.3。

- fix(hooks): 修复支付宝小程序初始离线状态误判

  `useNetworkStatus()` 优先读取 `getNetworkType()` 返回的 `networkAvailable`，并将查询和监听的网络类型统一为小写；支付宝的 `NOTREACHABLE` 与微信的 `none` 都读作 `none`。查询未返回或没有明确状态且类型为 `unknown` 时，`isOnline` 仍为 `undefined`。

- feat(hooks): 新增 Wevu 小程序组合式函数

  在页面 setup 中直接读取可见性、窗口尺寸和网络状态，使用只读响应式值并自动释放宿主监听。不支持的宿主能力保持未知，不误报为离线或零尺寸。

- Updated dependencies:
  - @weapp-core/api@0.4.10
  - wevu@7.15.0
