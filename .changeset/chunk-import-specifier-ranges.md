---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 分包重定位时保留业务字符串

移动或复制公共代码块时，只更新指向这些代码块的导入路径，不再更改内容相同的业务字符串或注释，并保留源码映射。
