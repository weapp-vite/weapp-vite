---
'weapp-vite': patch
---

fix(watch): 稳定监听构建完成事件的等待

监听测试夹具改为等待最终的 END 事件，避免在构建结果写入前继续断言。
