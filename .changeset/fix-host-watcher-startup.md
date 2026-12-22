---
'weapp-vite': patch
'create-weapp-vite': patch
---

fix(watch): 修复轮询 watcher 启动后首次保存可能丢失的问题

宿主 watcher 返回前等待轮询采样、事件节流和写入稳定窗口结束，避免高负载环境下紧随启动的首次保存被吞掉。
