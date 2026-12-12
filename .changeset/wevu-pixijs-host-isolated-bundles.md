---
"@wevu/pixijs": patch
---

fix(pixijs): 非微信小游戏和 Web 入口不再携带微信启动回退

仍从 `@wevu/pixijs/game` 命名导入各自的启动函数。使用支持 tree-shaking 的构建器时，其他小游戏和 H5／App WebView 不再携带微信默认宿主和模拟器适配代码；微信启动和自定义宿主的调用方式不变。
