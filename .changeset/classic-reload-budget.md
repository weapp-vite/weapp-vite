---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(weapp-vite): 延长真实微信开发者工具进行 classic HMR 交接时的 AppService 首屏确认等待时间，避免高负载 DevTools 在确认旧产物前误判交接失败。
