---
wevu: minor
create-weapp-vite: patch
---

feat(wevu): 扩展滚动恢复导航上下文、页面栈项/历史条目身份与重复导航 `from` 边界

- 扩展 `ScrollRestorationContext`，在保留 `route`、`routeEventId` 与 `isActive()` 兼容的前提下增量暴露 `from`（上一已显示路由快照）、`navigationType`（`'push' | 'replace' | 'traverse' | 'tab' | 'relaunch'`）与 `entryKey`；
- 保持默认按 `route.fullPath` 共享快照的向后兼容，同时新增 `ScrollRestorationKeyContext` 与 `RouterHistoryHooks.readEntryKey`，支持按同 URL 多页面栈项（A→B→同 URL A、`redirectTo`、回退再入栈、tab 切换）及自定义 history 驱动条目按需隔离快照；
- 明确回退后再触发重复导航不复用上一次 `traverse` 状态且不触发自动恢复，同时保证 `NavigationFailure.from` 指向当前已显示路由的不可变快照、hash-only 导航保持 `aborted` 契约。
