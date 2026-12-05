---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复宿主 watcher 下自动路由新增目录的 HMR 发现

自动路由在开发监听由 Vite 宿主接管时，会继续接收新增目录和文件事件。新建或移动页面时若文件尚未写完，服务会短暂重读配置并刷新候选，避免中间态扫描变成构建错误。
