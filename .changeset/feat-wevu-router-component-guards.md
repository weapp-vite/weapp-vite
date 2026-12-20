---
'wevu': minor
---

feat(wevu): 路由器新增页面与组件级守卫 onBeforeRouteLeave / onBeforeRouteUpdate

- 新增 `onBeforeRouteLeave` 与 `onBeforeRouteUpdate` 组合式路由守卫及 `RouteLeaveGuard` / `RouteUpdateGuard` 类型，严格采用返回值式守卫协议（不引入已弃用的 `next()` 回调），返回幂等注销函数。
- 对齐程序化导航守卫执行顺序：`onBeforeRouteLeave` → `beforeEach` → 路由记录 `redirect` → `onBeforeRouteUpdate` → `beforeEnter` → `beforeResolve` → 提交跳转 → `afterEach`；程序化返回按 `onBeforeRouteLeave` → `beforeEach` → `beforeResolve` → `navigateBack` → `afterEach` 执行，并明确区分不可事后取消的微信原生返回/手势返回被动同步边界。
- 支持组件卸载（`onUnmounted`/`onUnload`/`onDetached`）与 `effectScope` 销毁自动注销、页面压栈隐藏（retained）失活与 `onShow` 重新激活、并发异步导航抢占取消（`NavigationFailureType.cancelled`）以及无活跃 `setup()` 上下文开发态告警诊断。
