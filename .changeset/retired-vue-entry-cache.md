---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(runtime): 修复删除 Vue 入口时旧快照刷新失败

完整入口扫描期间，已从当前入口图退休且源文件已删除的 Vue 入口继续复用旧代编译缓存，等待后续构建代次完成产物裁剪。
