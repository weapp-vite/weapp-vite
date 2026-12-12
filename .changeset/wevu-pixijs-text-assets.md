---
"@wevu/pixijs": minor
---

feat(pixijs): 提供跨端 UTF-8 文本素材读取

玩法可通过 `context.loadText(path)` 读取对白、文本关卡或着色器，无需选择宿主文件系统。结果保留空白和换行，不解析、不执行文件；停止游戏时，在途读取会被拒绝。
