---
"@wevu/pixijs": patch
---

fix(wevu-pixijs): 在抖音旧客户端读取整包中的素材

抖音小游戏没有 `tt.loadSubpackage` 时，`loadBundle()` 继续使用相同包内路径直接读取整包素材，玩法无需添加分端代码。支持分包的客户端仍等待原生加载成功，失败照常传出。库不会替玩法执行分包入口。
