---
'weapp-vite': patch
---

fix(hmr): 识别 Rolldown 1.5 的补丁拉取接口

状态保持 HMR 的启动能力探测现在同时接受 DevEngine 的 `registerClient` 和 `renderPatch`，与实际适配器支持的 push、pull 两种交付方式保持一致，避免 Rolldown 1.5 被错误降级到 classic。
