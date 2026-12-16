---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(watch): 统一 Windows、macOS 与 Linux 的监听路径，并允许 Windows 替换仍被读取的 IDE 配置

监听目标和文件事件使用同一套绝对路径。POSIX 绝对路径不再被绑到当前盘符，Windows 盘符路径只保留正斜杠，避免已登记输入和宿主事件对不上。目标配置仍被打开时，Windows 会拒绝直接改名覆盖；此时先移开原文件，再换上已经写完的临时文件，已打开的读取方继续看到替换前的内容。若替换期间进程中断，下次取得配置锁时会从匹配的临时文件和备份恢复原配置；租约 journal 保持原子改名。
