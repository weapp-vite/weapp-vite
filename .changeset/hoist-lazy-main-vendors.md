---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(chunks): 保持主包动态入口的共享 vendor 位于主包

`hoist` 策略现在会沿模块图识别独立输出到主包的分包动态入口，并让其共享 vendor 留在主包。该行为覆盖嵌套动态导入及 `preserveModules` 保留的主包中间模块，避免主包产物反向引用分包文件。
