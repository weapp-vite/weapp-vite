---
"@weapp-vite/react": patch
---

fix(react): 修复动态列表移动已有 keyed 子节点时可能越过目标位置的问题。倒序后各行保持正确顺序，后面的固定节点不再插入列表中间。
