---
"wevu": minor
---

feat(wevu): 路由器新增 `caseSensitive` 匹配选项与开发态未匹配导航告警

`createRouter(options)` 新增 `caseSensitive?: boolean`（默认 `true`，贴合微信小程序 `app.json` 页面路径大小写敏感语义）与 `warnUnmatched?: boolean`：

- `caseSensitive: false` 时，静态路径索引、别名、动态路由静态段及冲突检测统一按大小写不敏感归一化，并在命中后回写规范路径，确保原生页面跳转拼写不被破坏，同时覆盖 `addRoute` / `removeRoute` / `resolve` / `push` / `replace` 全链路。
- 开发态在导航入口（`push` / `replace` 等，纯 `resolve()` 静默）最终落定且未命中任何路由记录时输出 `[wevu/router]` 告警；为避免存量未声明路由表的小程序产生噪音，默认仅在路由表已注册至少一条记录时触发，并支持通过 `warnUnmatched: true/false` 显式覆盖；重定向链最终命中及生产构建均保持静默。
