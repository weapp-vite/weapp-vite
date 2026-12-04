---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复宿主 watcher 下自动路由新增目录的 HMR 发现

自动路由在开发监听由 Vite 宿主接管时，会继续接收新增目录和文件事件，原子移动或新建页面目录后可及时更新路由拓扑。
