---
"@wevu/pixijs": minor
---

feat(pixijs): 支持百度和京东小游戏的原生菜单转发

同一份玩法通过 `share()` 返回实时卡片，用 `enter()` 读取进入参数，不新增导入路径。百度和京东使用 `title`、网络 `imageUrl` 和 `query`；京东自定义卡片要求网络封面。何时显示原生菜单仍由游戏项目决定。
