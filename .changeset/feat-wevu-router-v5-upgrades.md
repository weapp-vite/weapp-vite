---
"wevu": minor
---

feat(wevu): 升级 `wevu/router`（大小写匹配与未匹配告警、滚动恢复上下文、组件级守卫、路由级字段解析器）

对照 Vue Router v5 演进并结合微信小程序平台语义，为 `wevu/router` 新增四项向后兼容的运行时能力：

- **`caseSensitive` 匹配选项与开发态未匹配导航告警**：`createRouter(options)` 新增 `caseSensitive?: boolean`（默认 `true`，贴合小程序 `app.json` 路径大小写敏感语义）与 `warnUnmatched?: boolean`。`caseSensitive: false` 下静态路径索引、别名、动态路由静态段与冲突检测统一大小写归一化，命中后回写规范路径以确保原生跳转拼写正确；开发态在导航入口最终未命中路由且已注册至少一条路由（或显式启用 `warnUnmatched: true`）时输出 `[wevu/router]` 告警，纯 `resolve()`、空路由表及生产构建默认静默。
- **滚动恢复导航上下文、页面栈项身份与重复导航 `from` 边界**：`ScrollRestorationContext` 在保留 `route`、`routeEventId` 与 `isActive()` 兼容的基础上增量暴露只读可选的 `from`、`navigationType`（`'push' | 'replace' | 'traverse' | 'tab' | 'relaunch'`）与 `entryKey`；新增 `ScrollRestorationKeyContext` 与可选 `RouterHistoryHooks.readEntryKey` / `RouterHistoryAdapter.readEntryKey`，默认仍按 `route.fullPath` 共享快照并可按栈项或自定义 history 驱动隔离；保证重复导航 `NavigationFailure.from` 指向当前已显示路由不可变快照、回退后重复导航不沿用旧 `traverse` 状态且不干扰待完成的原生滚动恢复。
- **页面与组件级路由守卫 `onBeforeRouteLeave` / `onBeforeRouteUpdate`**：严格采用返回值式守卫协议（不引入 `next()` 回调），返回幂等注销函数，对齐程序化导航守卫执行顺序，明确区分不可事后取消的微信原生返回被动同步边界，并支持组件/作用域销毁清理、页面压栈隐藏（retained）失活与 `onShow` 重新激活、并发异步导航抢占取消与无上下文开发态告警。
- **路由级 Param / Query 解析器与查询字典安全加固**：通过 `createRouter({ routes, routeParsers })` 按路由名配置 `params` / `query` 字段的 `get`、`set`、`default`、`required` 与 `format: 'array'`，支持具名 `resolve`/`push`/`replace` 类型推导与配置期校验；保留 `parseQuery` / `stringifyQuery` 裸键（`null`）与空串（`''`）语义，查询与归一化参数字典改为无原型对象（`Object.create(null)`）防止原型键污染。
