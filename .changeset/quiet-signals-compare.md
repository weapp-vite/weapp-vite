---
'wevu': minor
'create-weapp-vite': minor
---

feat(wevu): 优化 computed 派生通知并清理嵌套 effect

为 `computed()` 增加可选的 `equals` 比较器。配置比较器后，依赖变化会先重新计算结果，仅在结果变化时通知消费者；Options API 的 computed 绑定默认使用 `Object.is`，减少无效组件刷新和 `setData` 调度。

在 effect 执行期间创建的嵌套 effect 现在归属当前父 effect。父 effect 重跑或停止时，上一轮创建的嵌套 effect 会被清理，避免动态分支留下残余订阅。
