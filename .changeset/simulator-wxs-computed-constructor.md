---
"@mpcore/simulator": patch
---

fix(simulator): 修复 WXS 在运行时以 `constructor` 为下标读取时返回原生构造函数而不是类型名称的问题。
