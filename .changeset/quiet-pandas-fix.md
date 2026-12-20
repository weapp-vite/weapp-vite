---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(hmr): 修复微信开发者工具替换状态保持客户端后增量载荷未执行的问题

客户端替换后，如果宿主已发布增量载荷但没有重新执行，状态保持 HMR 会切换到完整构建，恢复页面更新。
