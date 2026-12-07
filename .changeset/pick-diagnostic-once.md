---
"@wevu/compiler": patch
---

fix(wevu-compiler): 避免模板已有警告时重复返回 WV1011

`autoSetDataPick` 因绑定清单不完整而跳过时只返回一条诊断，并保留其他模板警告和手动设置的裁剪规则。
