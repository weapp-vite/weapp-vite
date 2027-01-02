---
"wevu": patch
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(hmr): 精简开发模块图与热更新补丁处理，复用未变化的布局和静态依赖信息，修复延迟核验覆盖 Wevu 页面异步交互的问题
