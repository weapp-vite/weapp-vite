---
"weapp-vite": minor
"create-weapp-vite": minor
---

perf(weapp-vite): classic 开发快照监听改由宿主 Vite watcher 接管，根内物理输入直接进入现有快照路由并由原生登记屏障确认就绪，根外目标按需补充；资产重扫会话、根外 WXML、自动导入组件发现、自动路由增删发现、classic 配置重载与 invalidateEntry 侧车也复用宿主 watcher 事件（配置窗口由指纹核对补齐），移除替换 Vite watcher 的适配器，并将测试产物监听改为内容指纹轮询；stateful 引擎在初始快照前准备宿主 watcher 与 nativeWatch 桥，插件侧车与资产重扫从首构起即走原生事件。classic 独立分包与 worker 的源码及资产在原生接管后仍同时投递 snapshot sidecar，避免子产物停留旧版本；新增/删除缺失的 env 文件仍会通过宿主 watcher 触发 Vite 重启；无宿主 watcher 的 plugin/兼容宿主改由内置轮询后端实现同一 `FileWatcher` 契约（目录身份传播、全局并发窗口与并行遍历降低回退路径扫描成本），删除 Chokidar 自有适配器、Parcel/Chokidar 实验脚本、工作区 `chokidar@6` 补丁及其 vendor 契约，以及 `weapp-vite` 的直接 `chokidar` 依赖；Vite/Rolldown 宿主自身的 Chokidar 补丁与 vendor 契约保持不变。