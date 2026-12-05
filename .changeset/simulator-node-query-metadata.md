---
"@mpcore/simulator": patch
---

fix(simulator): 修复节点查询结果缺少 `id` 和 `dataset` 的问题。

`select` 和 `selectAll` 的 `boundingClientRect`、`scrollOffset` 回调现在会返回每个匹配节点自己的标识和数据集，保留绑定值的类型。
