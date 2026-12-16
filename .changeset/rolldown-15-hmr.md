---
'weapp-vite': patch
---

fix(hmr): 适配 Rolldown 1.5 的增量补丁拉取协议

从实际 Vite 宿主解析匹配的引擎和 runtime，使用 Changed 通知与 renderPatch 查询替代已移除的 registerClient，修复 stateful-dev 启动失败。保留 Vite+ 旧协议兼容。

按会话和构建代次串行发布真实补丁，等待执行及释放确认，并在替换、完整重建和关闭时取消过期请求。按需补全模块工厂，保持组件状态与增量更新语义。
