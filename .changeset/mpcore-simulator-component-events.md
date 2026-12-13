---
"@mpcore/simulator": patch
---

fix(mpcore): 组件 `triggerEvent` 会同时通知会话级 `componentEvent` 订阅，供页面测试统一收集组件事件。

逻辑快照节点新增可选 `component` 字段，标记组件根节点，供交互解析区分组件宿主锚点。
