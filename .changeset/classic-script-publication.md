---
"weapp-vite": patch
"create-weapp-vite": patch
---

fix(weapp-vite): 修复 classic HMR 页面脚本重载

开发服务器在 classic HMR 构建完成后原子重发本轮更新的页面脚本，确保微信开发者工具重新加载新产物。
