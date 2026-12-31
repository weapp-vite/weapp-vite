---
'@weapp-core/shared': patch
---

fix(fs): 修复 `ensureSymlink` 对相对目标与链接类型的处理

复用已有符号链接前按链接所在目录解析目标再比较，避免等价的相对链接被误删重建；创建时透传链接类型，使 Windows 上的 junction 等链接按指定类型建立。
