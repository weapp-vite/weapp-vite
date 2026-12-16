---
'weapp-vite': patch
---

fix(hmr): Vite 配套 Rolldown 缺少客户端注册接口时回退 classic

当前微信状态保持 HMR 依赖 Rolldown 的 push 客户端注册接口。若宿主引擎只提供 pull HMR，启动前切换到 classic 完整发布，避免开发服务器启动失败。
