---
"weapp-vite": patch
"create-weapp-vite": patch
---

perf(weapp-vite): 将常见 import.meta.env 访问交给 Rolldown 原生 define，减少源码及 Vue 脚本的重复解析，并保留小程序 env 对象共享、显式成员覆盖与路径兼容处理。
