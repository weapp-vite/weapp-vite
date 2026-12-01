---
'create-weapp-vite': patch
'weapp-vite': patch
---

fix(weapp-vite): 确保状态保持 HMR 首轮就绪和增量更新发布

首轮控制文件会在初始产物登记完成后标记就绪。增量脚本补丁在确认发布前会原子重发布 update.js，确保开发者工具收到文件变化并加载最新补丁。
