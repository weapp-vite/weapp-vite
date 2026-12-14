---
"@wevu/test-utils": minor
---

feat(@wevu/test-utils): 向 Vue Test Utils 手感靠拢，新增 bindings、快照读取与 flushPromises

`wrapper.bindings` 提供 setup 返回值的 ref 解包读写视图，`wrapper.vm` 保持原有未解包语义；以 `__` 开头的运行时内部键不出现在枚举、读取或写入中，严格模式下写入会抛 `TypeError`；新增 `props()`、`data()`、`lastSetData()` 浅拷贝快照和顶层 `flushPromises()`，并重新导出 `WEVU_ON_UPDATED_HOOK` / `WEVU_ON_BEFORE_UPDATE_HOOK` / `WEVU_ON_BEFORE_UNMOUNT_HOOK` 与可用名称列表 `WEVU_LIFECYCLE_HOOK_NAMES`。`setData()` 支持 `'a.b'` / `'list[0].name'` 路径键（数组中间节点保持数组）并一致同步到 `data()`、runtime state 与 `vm`；写入宿主快照前先复制载荷，Wevu 调度追加的 `null` 墓碑只出现在 `data()`，不会回写调用方载荷、runtime state 或 `lastSetData()`。`lastSetData()` 保留 `wrapper.setData()` 调用时的路径键载荷。`triggerHook()` 会在运行时校验未知生命周期名称并抛错列出可用值，runtime 实际注册的键始终允许；参数类型提示已知生命周期键，同时保留 `string` 入参兼容。`mount()` 识别为组件定义时拒绝 `data` / `computed` / `methods` / `watch` / `setData` 这些 setup 挂载选项并抛出 `TypeError`，不再静默忽略；组件使用自身声明的选项，宿主 `setData` 写入通过 `adapter` 接入。
