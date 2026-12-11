---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 按 usage 将框架 polyfill 作为普通依赖下沉到分包

Web Runtime polyfill 保持为独立依赖 chunk，不与 request-globals runtime 合并，也不因框架文件名固定留在主包。usage 根据实际消费者代码判定，依赖图决定 chunk 归属；仅由一个普通分包消费的 polyfill 随该分包下沉。独立分包继续使用自身构建根内的产物。