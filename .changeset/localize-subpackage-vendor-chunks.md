---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 按 usage 将框架 polyfill 作为普通依赖下沉到分包

usage 模式下，Web Runtime 绑定、桥接和 polyfill 使用普通分组规则。运行时引用解析完成后，由消费者依赖图决定产物归属。仅由一个普通分包消费的依赖随该分包输出。目标脚本或 sourcemap 路径已被占用时，保留原产物及其引用。独立分包使用自身构建根内的产物。
