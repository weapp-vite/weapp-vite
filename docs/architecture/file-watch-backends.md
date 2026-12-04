# 开发文件监听后端

生产自有监听保留内部 [`FileWatcher`](../../packages/weapp-vite/src/runtime/watch/fileWatcher/index.ts) 接口，由 `createFileWatcher(config, targets, options)` 创建。路由、自动导入、资产、配置、snapshot sidecar、根外 WXML 和测试产物统一通过该工厂获得就绪、动态目标、批量变化/错误订阅与幂等关闭能力；消费方负责依赖归属、失效、调度和发布，不直接接触任何监听库。

## 宿主 Vite watcher 优先

经典开发（classic app）的快照输入优先交给宿主 Vite watcher：provider 暴露 `addWatchTargets` 与 `createInputRegistration`，根内物理输入由宿主 watcher 直接进入同一份快照路由，就绪由原生登记屏障确认，根外目标通过 `addWatchTargets` 补充。

- 资产重扫会话与根外 WXML 复用 provider 事件：资产保留公开/复制归属规则，根外 WXML 只登记父目录并按引用账本过滤。
- 自动导入组件发现、自动路由增删发现、classic 配置 watcher 和 invalidateEntry 侧车通过 `runtimeState.watcher.nativeWatch` 桥消费同一事件源；配置 watcher 在 provider 创建前记录依赖指纹，原生登记后核对启动窗口内的保存。
- stateful 引擎在初始快照前准备宿主 server 与 `nativeWatch` 桥（`prepareStatefulHmrHost`），插件侧车与资产会话从首构起即走宿主事件；预备失败或提前退出时统一回收。
- 开发宿主不再替换 Vite 的 watcher。`devLifecycle/vite.ts` 只保留关闭与重启归属，watcher 由 Vite 自身创建。
- 测试产物监听使用内容指纹轮询（`artifactPollIntervalMs`），不建立独立文件监听。

## 无宿主 watcher 的轮询回退

不具备原生 watch 能力的宿主（plugin/无 server 构建、兼容宿主）由 [`polling/index.ts`](../../packages/weapp-vite/src/runtime/watch/fileWatcher/polling/index.ts) 提供实现：

- 按固定间隔扫描目标根；目标可为文件、目录或尚不存在的路径；缺失目标由后续扫描重新探测，其下不会存在后代，因此不递归无关祖先分支。
- 使用稳定窗口（`stability.threshold`）合并连续写入；按 `create` / `update` / `delete` 批量投递文件和目录变化，`ignoreInitial` 决定初始扫描是否发布 `initial` 通知。
- 支持动态 `add()` / `updateTargets()`：新增目标静默建立基线，替换目标同时清理已移除路径；`close()` 幂等并让待决就绪返回 `closed`。
- `ignored` 复用 [`ignored.ts`](../../packages/weapp-vite/src/runtime/watch/ignored.ts) 的匹配语义（字符串、RegExp、回调与负向模式），目录剪枝和文件过滤使用同一判定。
- 轮询间隔读取既有 sidecar polling 配置（`build.watch.chokidar` / `server.watch` / `CHOKIDAR_*` 环境变量的 interval 字段），默认 100ms；`persistent: false` 使用 unref 定时器，其余保持进程活跃。`atomic` 与 `recoverRenames` 不再需要：最终状态和签名差异足以让消费方收到一次稳定更新。
- 已知边界：轮询是全量递归扫描，多个 fallback 消费方会各自扫描重叠目录；宿主 watcher 可用的正常开发路径不走该后端。`binaryInterval` 暂未单独区分文件类型，`depth` 限制的是子目录递归层数（根目录文件始终可见），`ignored` 回调对文件收到真实 `Stats`、对目录收到 undefined。
- 符号链接目录按真实身份去重，环中只保留首个逻辑路径；根与链接才解析 realpath，普通子目录用父身份传播。
- 扫描的 readdir/stat/realpath 共用 32 路全局并发窗口，目录遍历并行但环检测保持确定性；文件与目录的变化仍以逻辑路径投递。

`chokidar` 不再是 `weapp-vite` 的直接依赖；Vite 8 的宿主 watcher 是其 dist 内嵌的 Chokidar 3，由 Vite 自身维护。工作区不再为传递依赖的 Chokidar 6 保存补丁或 vendor 契约，`scripts/dependencyContracts/chokidarRemoval.test.ts` 锁定这一边界。

## 契约与验证

`FileWatcher` 契约包含：

- `ready`、`add()`、`updateTargets()` 明确区分 `ready`、`closed` 与错误拒绝；失败不冒充完成。
- 批量通知使用逻辑绝对路径、`create` / `update` / `delete`、文件或目录类型以及可选初始标记；消费方据此重读最终状态，不依赖操作系统原始事件序列。
- `onError()` 保留原始错误；`close()` 幂等，复用的 promise 终结前不产生第二次副作用。

验证入口：

| 范围 | 入口 |
| --- | --- |
| 消费方单测 | `autoImport`、`autoRoutes`、`invalidateEntry`、`watchOwnership`、`testArtifact`、buildPlugin 各组以 `FileWatcher` 工厂替身驱动，不 mock 监听库 |
| 真实文件系统 | `invalidateEntry/watcher.integration.test.ts`、`autoRoutes.watchFilesystem.test.ts` 运行轮询后端 |
| HMR 门禁 | `e2e:hmr:guard:smoke`、`e2e:hmr:guard:auto-import-vue-sfc`、`e2e:hmr:guard:auto-routes-hmr` |
| Snapshot sidecar | `e2e/ci/snapshot-sidecar.hmr.test.ts` |
| Vite 宿主生命周期契约 | `scripts/dependencyContracts/vite.test.ts`（单 server + 基线就绪；Vite 是唯一 watcher owner） |
| 依赖移除契约 | `scripts/dependencyContracts/chokidarRemoval.test.ts` |
| 扫描基准 | `pnpm --filter weapp-vite benchmark:polling-scan`（默认 40 目录 × 25 文件 × 10 轮，输出中位数、分样本与相对串行参考的 speedup） |

## 接受的上游语义

以下行为由 Vite 8 宿主 watcher 决定，消费方按最终状态收敛，不再承诺旧适配器的逐次事件：

- 连续快速保存可能被合并为一次通知；
- 原子替换可能以 add/unlink 而不是 change 交付；
- 同一 root 上多个 Vite server 不保证各自收到同一文件的 polling 通知（共享 StatWatcher）；
- env 文件的修改由 Vite 自身处理；缺失 env 文件的新增/删除由 weapp-vite 登记到宿主 watcher，并通过 Vite `server.restart()` 触发重载；
- 宿主 watcher 不暴露 `ref`/`unref`；发布包不再携带修补版 Chokidar，消费者使用其安装的 Vite 自带实现。

真实 IDE 验收遵循仓库统一的机器租约、单窗口预算与正式 gate 入口。