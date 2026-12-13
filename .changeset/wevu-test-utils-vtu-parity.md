---
"@wevu/test-utils": minor
---

feat(@wevu/test-utils): 向 Vue Test Utils 手感靠拢，新增 bindings、快照读取与 flushPromises

`wrapper.bindings` 提供 setup 返回值的 ref 解包读写视图，`wrapper.vm` 保持原有未解包语义；以 `__` 开头的运行时内部键不出现在枚举、读取或写入中，严格模式下写入会抛 `TypeError`；新增 `props()`、`data()`、`lastSetData()` 浅拷贝快照和顶层 `flushPromises()`，并重新导出 `WEVU_ON_UPDATED_HOOK` / `WEVU_ON_BEFORE_UPDATE_HOOK` / `WEVU_ON_BEFORE_UNMOUNT_HOOK` 与可用名称列表 `WEVU_LIFECYCLE_HOOK_NAMES`。`setData()` 支持 `'a.b'` / `'list[0].name'` 路径键（数组中间节点保持数组）并一致同步到 `data()`、runtime state 与 `vm`，`lastSetData()` 保留 `wrapper.setData()` 调用时的路径键载荷。`triggerHook()` 会在运行时校验未知生命周期名称并抛错列出可用值，runtime 实际注册的键始终允许；参数类型提示已知生命周期键，同时保留 `string` 入参兼容。
