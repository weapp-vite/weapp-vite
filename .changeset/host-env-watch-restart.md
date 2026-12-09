---
"weapp-vite": patch
---

fix(weapp-vite): 修复外置 envDir 的监听覆盖与重启

外置 envDir 不存在时持续观察其目录创建，并在 env 文件新增或删除后重启开发服务；修正宿主 watcher 对递归根祖先索引的覆盖判断。
