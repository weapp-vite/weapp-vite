---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 加固开发监听注册、输出过滤、资产侧车与关闭链路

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
