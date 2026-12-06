---
"weapp-vite": patch
---

fix(weapp-vite): 加固开发监听注册、输出过滤、资产侧车与关闭链路

修复开发模式下多处文件监听、输出回流与资源生命周期问题：

- `server.watch: null` 不再被宿主配置静默覆盖或在零监听时误报就绪，改为返回 `disabled` 并输出明确中文告警；
- `stateful-experimental`（`bundledDev`）下根内非 `publicDir` 静态复制资产改由独立过滤侧车监听；
- 拒绝 `outDir` 等于或包含项目根目录的危险配置，统一排除 `.weapp-vite`（含配置基准目录）、插件输出与多平台同步输出根，阻断首构前/失败后 IDE 私有配置与同步产物的自写自听；
- `BUNDLE_END` 与 `ERROR` 事件（含隔离插件监听与关闭竞态）统一幂等关闭 `event.result`；
- 移除无效的 `build.watch.watcher` 自动合成，并对 `build.watch.chokidar` 非轮询字段发出告警；
- 重构 `nativeWatch` 共享增量目标登记与 `unlinkDir` 清理、消除 `getWatched` 全仓同步 `statSync`、修复跨平台 `raw` 路径解析、按 owner 安全 `unwatch` 并收口宿主直连 `watcher.add`；
- 资产监听租约补齐 `schemaVersion`/`pid` 崩溃陈旧恢复，并与 classic 路径共用短锁与原子写；
- 修复控制器与上传清理的未处理拒绝，限制未订阅事件缓冲上限为 256。
