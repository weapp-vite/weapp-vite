---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复自动路由重复构建读取已删除的页面入口

开发模式下，目录新增和删除由同一个监听器负责。文件变更已发布同一份路由后，排队中的重复目录通知不会触发新构建。
