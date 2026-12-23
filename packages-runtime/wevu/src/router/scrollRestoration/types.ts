import type { Ref } from '../../reactivity'
import type { RouteLocationNormalizedLoaded, RouterNavigation } from '../types'

export interface ScrollRestorationController {
  /** 当前宿主是否支持带 routeEventId 的自动路由关联。 */
  readonly automatic: boolean
  /** 清除整个会话或指定路由 key 的快照，不注销组件。 */
  clear: (key?: string) => void
  /** 注销宿主监听、组件注册和未完成的恢复，并清空会话。 */
  dispose: () => void
}

export type ScrollRestorationRouter<TRouteMap extends object = object>
  = | RouterNavigation<TRouteMap>
    | (Omit<RouterNavigation<TRouteMap>, 'resolve' | 'push' | 'replace'> & {
      resolve: (to: string) => RouteLocationNormalizedLoaded
    })

export interface ScrollRestorationOptions<TRouteMap extends object = object> {
  router: ScrollRestorationRouter<TRouteMap>
  /** 自动捕获或恢复失败时调用；手动 scroll 的错误由调用者处理。 */
  onError?: (error: unknown) => void
}

/**
 * 滚动恢复上下文中的平台化导航类型。
 *
 * 将小程序原生 `openType` 与 `wevu/router` 导航模式统一映射到可区分的导航语义：
 * - `'push'`：压栈进入新页面（`navigateTo`、`appLaunch` 或非 tab 路由 `push`）
 * - `'replace'`：替换当前页面（`redirectTo` 或路由 `replace`）
 * - `'traverse'`：历史栈回退或穿越（`navigateBack` 或路由 `back` / `go`）
 * - `'tab'`：切换 tabBar 页面（`switchTab` 或命中 tabBar 的路由导航）
 * - `'relaunch'`：重建页面栈重启（`reLaunch` / `autoReLaunch`）
 */
export type ScrollRestorationNavigationType = 'push' | 'replace' | 'traverse' | 'tab' | 'relaunch'

/**
 * 滚动快照键计算上下文。
 *
 * 默认策略仍沿用 `route.fullPath` 共享同 URL 快照；需要按同 URL 多页面栈项或自定义历史条目
 * 隔离快照时，可在 `key(route, context)` 中结合 `context.entryKey` 生成自定义键。
 */
export interface ScrollRestorationKeyContext {
  /** 当前页面栈项或自定义历史条目的稳定身份标识；无法确定时为 `undefined`。 */
  readonly entryKey?: string
  /** 上一已显示路由快照；首屏或尚未记录前序路由时为 `undefined`。 */
  readonly from?: Readonly<RouteLocationNormalizedLoaded>
  /** 当前导航类型；无法判定时为 `undefined`。 */
  readonly navigationType?: ScrollRestorationNavigationType
}

export interface ScrollRestorationContext {
  readonly route: Readonly<RouteLocationNormalizedLoaded>
  /** 上一已显示路由快照；首屏或尚未记录前序路由时为 `undefined`。 */
  readonly from?: Readonly<RouteLocationNormalizedLoaded>
  /** 平台化导航类型；无法判定时为 `undefined`。 */
  readonly navigationType?: ScrollRestorationNavigationType
  /** 当前页面栈项或自定义历史条目的稳定身份标识；无法确定时为 `undefined`。 */
  readonly entryKey?: string
  readonly routeEventId?: string
  /** 异步自定义恢复在每次 await 后、写入宿主前必须重新检查。 */
  isActive: () => boolean
}

export interface ScrollRestorationRegistrationOptions {
  controller?: ScrollRestorationController
  /** 默认使用包含 query 的 route.fullPath；需要按栈项或历史条目隔离时可读取 `context.entryKey`。 */
  key?: string | ((route: Readonly<RouteLocationNormalizedLoaded>, context: ScrollRestorationKeyContext) => string)
  /** 同一页面和路由 key 内的独立容器名，默认为 default。 */
  id?: string
  /** 只捕获，不在原生路由完成后自动恢复。 */
  manual?: boolean
}

export interface UseScrollRestorationOptions<T extends object> extends ScrollRestorationRegistrationOptions {
  /** 同步返回独立快照；不能返回响应式活动对象或 Promise，null 表示清除。 */
  capture: () => (T & { then?: never }) | null
  restore: (snapshot: T | undefined, context: ScrollRestorationContext) => void | Promise<void>
}

export interface ScrollRestorationHandle {
  readonly automatic: boolean
  /** 等待组件就绪及宿主提交后恢复；已离开或失效时返回 false。 */
  scroll: () => Promise<boolean>
  /** 只清除当前 key/id 的快照。 */
  clear: () => void
  /** 停止当前注册；保留已捕获快照。 */
  stop: () => void
}

export interface ScrollViewRestorationHandle extends ScrollRestorationHandle {
  scrollTop: Ref<number>
  scrollLeft: Ref<number>
  /** 绑定 scroll-view 的 scroll 事件，只更新非响应式缓存。 */
  onScroll: (event: { detail: { scrollTop: number, scrollLeft: number } }) => void
}
