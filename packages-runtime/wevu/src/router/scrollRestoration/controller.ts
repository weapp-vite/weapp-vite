import type { NavigationMode, RouteLocationNormalizedLoaded, RouterNavigation } from '../types'
import type { ScrollPage, ScrollRouteEvent } from './host'
import type {
  ScrollRestorationController,
  ScrollRestorationKeyContext,
  ScrollRestorationNavigationType,
  ScrollRestorationOptions,
} from './types'
import { resolvePageRoute, snapshotRouteLocation } from '../../routerInternal/shared'
import { getCurrentMiniProgramPages } from '../../runtime/platform'
import { resolveDefaultPageEntryKey } from '../historyDriver'
import { getActiveRouter, getRouterHistory } from '../instance'
import { isNavigationFailure } from '../navigationCore'
import { NavigationFailureType } from '../types'
import { currentScrollPage, subscribeScrollRouteEvents, supportsScrollRouteEvents } from './host'

export interface ScrollRegistration {
  key: string
  id: string
  capture: () => void
  invalidate: () => void
  restoreAutomatic: () => void
  stop: () => void
}

export interface ScrollTransition {
  readonly event: ScrollRouteEvent
  page?: ScrollPage
  readonly from?: Readonly<RouteLocationNormalizedLoaded>
  navigationType?: ScrollRestorationNavigationType
  fresh: boolean
  done: boolean
}

interface PageNavigationMeta {
  readonly from?: Readonly<RouteLocationNormalizedLoaded>
  readonly navigationType?: ScrollRestorationNavigationType
  readonly routeEventId?: string
  readonly source?: 'native' | 'router'
  readonly toFullPath?: string
  readonly entryKey?: string
}

interface RouterNavigationMeta {
  readonly toFullPath?: string
  readonly from?: Readonly<RouteLocationNormalizedLoaded>
  readonly navigationType: ScrollRestorationNavigationType
}

export interface ScrollRestoreMeta extends PageNavigationMeta {
  readonly entryKey?: string
}

export interface ScrollControllerState {
  readonly controller: ScrollRestorationController
  readonly disposed: boolean
  readonly transition: ScrollTransition | undefined
  readonly generation: number
  resolveRoute: (page: ScrollPage) => RouteLocationNormalizedLoaded
  resolveEntryKey: (page: ScrollPage, route: RouteLocationNormalizedLoaded) => string | undefined
  resolveKeyContext: (page: ScrollPage, route: RouteLocationNormalizedLoaded) => ScrollRestorationKeyContext
  resolveRestoreContext: (page: ScrollPage, route: RouteLocationNormalizedLoaded) => ScrollRestoreMeta
  resolveTransitionRestoreContext: (page: ScrollPage, route: RouteLocationNormalizedLoaded, transition: ScrollTransition) => ScrollRestoreMeta
  register: (page: ScrollPage, registration: ScrollRegistration) => () => void
  read: (key: string, id: string) => object | undefined
  save: (key: string, id: string, value: object | null) => void
  clear: (key: string, id: string) => void
  report: (error: unknown) => void
}

function normalizeNativePath(path: string): string {
  return path.replace(/^\/+/, '')
}

function resolveNativeNavigationType(openType: string | undefined): ScrollRestorationNavigationType | undefined {
  switch (openType) {
    case 'navigateTo':
    case 'appLaunch':
      return 'push'
    case 'redirectTo':
      return 'replace'
    case 'navigateBack':
      return 'traverse'
    case 'switchTab':
      return 'tab'
    case 'reLaunch':
    case 'autoReLaunch':
      return 'relaunch'
    default:
      return undefined
  }
}

function resolveRouterNavigationType(
  mode: NavigationMode,
  to: RouteLocationNormalizedLoaded | undefined,
  tabBarPaths: ReadonlySet<string>,
): ScrollRestorationNavigationType {
  if (mode === 'back') {
    return 'traverse'
  }
  if (to && tabBarPaths.has(normalizeNativePath(to.path))) {
    return 'tab'
  }
  return mode === 'replace' ? 'replace' : 'push'
}

const controllers = new WeakMap<ScrollRestorationController, ScrollControllerState>()
const routerControllers = new WeakMap<object, ScrollRestorationController>()

/** 创建显式启用的路由会话；不会安装全局默认滚动行为。 */
export function createScrollRestoration<TRouteMap extends object>(options: ScrollRestorationOptions<TRouteMap>): ScrollRestorationController {
  if (routerControllers.has(options.router)) {
    throw new Error('该 router 已创建 scroll restoration 会话，请复用或先 dispose()。')
  }
  // 泛型仅约束公开路由名，内部处理来自原生页面的标准化路径。
  const router = options.router as unknown as RouterNavigation
  const snapshots = new Map<string, Map<string, object>>()
  const registrations = new Map<ScrollPage, Set<ScrollRegistration>>()
  const seenPages = new WeakSet<object>(getCurrentMiniProgramPages())
  const pageNavigation = new WeakMap<ScrollPage, PageNavigationMeta>()
  const tabBarPaths = new Set(
    (router.options?.tabBarEntries ?? [])
      .map(normalizeNativePath)
      .filter(Boolean),
  )
  // eslint-disable-next-line no-console -- 自动恢复没有调用方 Promise；默认处理必须报告错误。
  const report = options.onError ?? ((error: unknown) => console.error('[wevu/router] scroll restoration:', error))
  let disposed = false
  let generation = 0
  let transition: ScrollTransition | undefined
  let lastDisplayedRoute: Readonly<RouteLocationNormalizedLoaded> | undefined
  let lastRouterNavigation: RouterNavigationMeta | undefined
  let unsubscribe: (() => void) | undefined
  let unsubscribeAfterEach: (() => void) | undefined

  const controller: ScrollRestorationController = {
    automatic: supportsScrollRouteEvents(),
    clear(key) {
      if (key === undefined) {
        snapshots.clear()
      }
      else {
        snapshots.delete(key)
      }
      for (const records of registrations.values()) {
        for (const record of records) {
          if (key === undefined || record.key === key) {
            record.invalidate()
          }
        }
      }
    },
    dispose() {
      if (disposed) {
        return
      }
      disposed = true
      generation++
      unsubscribe?.()
      unsubscribeAfterEach?.()
      for (const records of registrations.values()) {
        for (const record of records) {
          record.stop()
        }
      }
      registrations.clear()
      snapshots.clear()
      transition = undefined
      lastDisplayedRoute = undefined
      lastRouterNavigation = undefined
      routerControllers.delete(options.router)
      controllers.delete(controller)
    },
  }

  function resolveRoute(page: ScrollPage): RouteLocationNormalizedLoaded {
    const history = getRouterHistory(router)
    const rawLocation = history ? history.readLocation(page) : resolvePageRoute(page)
    return router.resolve(rawLocation.fullPath)
  }

  function resolveEntryKey(page: ScrollPage, route: RouteLocationNormalizedLoaded): string | undefined {
    const history = getRouterHistory(router)
    return history?.readEntryKey ? history.readEntryKey(page, route) : resolveDefaultPageEntryKey(page)
  }

  function resolveNavigationMeta(page: ScrollPage, route: RouteLocationNormalizedLoaded): PageNavigationMeta {
    if (
      transition
      && !transition.page
      && page === currentScrollPage()
      && resolvePageRoute(page).path === normalizeNativePath(transition.event.path)
    ) {
      return {
        from: transition.from,
        navigationType: transition.navigationType,
        routeEventId: transition.event.routeEventId,
      }
    }
    const recorded = pageNavigation.get(page)
    if (recorded) {
      return recorded
    }
    if (lastRouterNavigation && (!lastRouterNavigation.toFullPath || lastRouterNavigation.toFullPath === route.fullPath)) {
      return {
        from: lastRouterNavigation.from,
        navigationType: lastRouterNavigation.navigationType,
      }
    }
    return {}
  }

  const state: ScrollControllerState = {
    controller,
    get disposed() {
      return disposed
    },
    get transition() {
      return transition
    },
    get generation() {
      return generation
    },
    resolveRoute,
    resolveEntryKey,
    resolveKeyContext(page, route) {
      const meta = resolveNavigationMeta(page, route)
      return {
        entryKey: resolveEntryKey(page, route),
        from: meta.from,
        navigationType: meta.navigationType,
      }
    },
    resolveRestoreContext(page, route) {
      const meta = resolveNavigationMeta(page, route)
      return {
        from: meta.from,
        navigationType: meta.navigationType,
        routeEventId: meta.routeEventId,
        entryKey: resolveEntryKey(page, route),
      }
    },
    resolveTransitionRestoreContext(page, route, boundTransition) {
      return {
        from: boundTransition.from,
        navigationType: boundTransition.navigationType,
        routeEventId: boundTransition.event.routeEventId,
        entryKey: resolveEntryKey(page, route),
      }
    },
    register(page, registration) {
      if (disposed) {
        throw new Error('scroll restoration 会话已 dispose()。')
      }
      let records = registrations.get(page)
      if (!records) {
        records = new Set()
        registrations.set(page, records)
      }
      for (const record of records) {
        if (record.key === registration.key && record.id === registration.id) {
          throw new Error(`同一页面重复注册 scroll restoration key/id: ${registration.key} / ${registration.id}`)
        }
      }
      records.add(registration)
      return () => {
        records.delete(registration)
        if (records.size === 0) {
          registrations.delete(page)
        }
      }
    },
    read: (key, id) => snapshots.get(key)?.get(id),
    save(key, id, value) {
      if (disposed) {
        return
      }
      if (value === null) {
        state.clear(key, id)
        return
      }
      let entries = snapshots.get(key)
      if (!entries) {
        entries = new Map()
        snapshots.set(key, entries)
      }
      entries.set(id, value)
    },
    clear(key, id) {
      const entries = snapshots.get(key)
      entries?.delete(id)
      if (entries?.size === 0) {
        snapshots.delete(key)
      }
      for (const records of registrations.values()) {
        for (const record of records) {
          if (record.key === key && record.id === id) {
            record.invalidate()
          }
        }
      }
    },
    report,
  }

  if (typeof router.afterEach === 'function') {
    unsubscribeAfterEach = router.afterEach((to, from, failure, navContext) => {
      if (disposed) {
        return
      }
      const isDuplicated = isNavigationFailure(failure, NavigationFailureType.duplicated)
      if (failure && !isDuplicated) {
        return
      }
      const fromSnapshot = snapshotRouteLocation(from)
      const navigationType = resolveRouterNavigationType(navContext?.mode ?? 'push', to, tabBarPaths)
      const targetFullPath = to?.fullPath ?? fromSnapshot.fullPath
      const currentPage = currentScrollPage()
      if (!currentPage) {
        lastRouterNavigation = {
          toFullPath: targetFullPath,
          from: fromSnapshot,
          navigationType,
        }
        lastDisplayedRoute = !failure && to ? snapshotRouteLocation(to) : fromSnapshot
        return
      }
      const currentRoute = resolveRoute(currentPage)
      const matchesCurrentPage = !to || currentRoute.fullPath === targetFullPath
      if (isDuplicated) {
        if (!matchesCurrentPage) {
          return
        }
        // 重复导航不改写待完成的原生 transition，仅更新当前页手动恢复上下文，
        // 避免回退（traverse）后的重复导航继续沿用上一次 traverse 状态与旧事件 ID。
        const currentEntryKey = resolveEntryKey(currentPage, currentRoute)
        lastDisplayedRoute = fromSnapshot
        lastRouterNavigation = {
          toFullPath: targetFullPath,
          from: fromSnapshot,
          navigationType,
        }
        pageNavigation.set(currentPage, {
          from: fromSnapshot,
          navigationType,
          routeEventId: undefined,
          source: 'router',
          toFullPath: targetFullPath,
          entryKey: currentEntryKey,
        })
        return
      }
      if (!matchesCurrentPage) {
        // 仅在低基础库（无原生路由事件）且当前栈顶仍是此次导航起点时缓存待挂载页上下文；
        // 否则视为迟到的慢 afterEach，不得覆盖当前页状态或 lastDisplayedRoute。
        if (!controller.automatic && currentRoute.fullPath === fromSnapshot.fullPath) {
          lastRouterNavigation = {
            toFullPath: targetFullPath,
            from: fromSnapshot,
            navigationType,
          }
          if (to) {
            lastDisplayedRoute = snapshotRouteLocation(to)
          }
        }
        return
      }
      const currentEntryKey = resolveEntryKey(currentPage, currentRoute)
      const existing = pageNavigation.get(currentPage)
      // 原生 AppRoute 已为当前页建立元数据时，迟到的成功 afterEach（无论早于或晚于 AppRouteDone）
      // 均不得清空 routeEventId 或以路由模式覆盖原生 openType / from。
      if (existing?.source === 'native' && existing.toFullPath === targetFullPath && existing.entryKey === currentEntryKey) {
        return
      }
      lastRouterNavigation = {
        toFullPath: targetFullPath,
        from: fromSnapshot,
        navigationType,
      }
      if (to) {
        lastDisplayedRoute = snapshotRouteLocation(to)
      }
      pageNavigation.set(currentPage, {
        from: fromSnapshot,
        navigationType,
        routeEventId: undefined,
        source: 'router',
        toFullPath: targetFullPath,
        entryKey: currentEntryKey,
      })
    })
  }

  if (controller.automatic) {
    unsubscribe = subscribeScrollRouteEvents({
      BeforeAppRoute(event) {
        if (disposed || transition?.event.routeEventId === event.routeEventId) {
          return
        }
        const page = currentScrollPage()
        let from = lastDisplayedRoute
        if (page) {
          seenPages.add(page)
          from = snapshotRouteLocation(resolveRoute(page))
          lastDisplayedRoute = from
          for (const record of registrations.get(page) ?? []) {
            record.capture()
          }
        }
        generation++
        lastRouterNavigation = undefined
        for (const records of registrations.values()) {
          for (const record of records) {
            record.invalidate()
          }
        }
        transition = {
          event,
          from,
          navigationType: resolveNativeNavigationType(event.openType),
          fresh: false,
          done: false,
        }
      },
      BeforePageUnload(event) {
        const page = event.page
        if (!page) {
          return
        }
        // 低层卸载可能没有前置路由通知；仍在当前页时最后同步读取内存缓存。
        if (transition?.event.routeEventId !== event.routeEventId && page === currentScrollPage()) {
          lastDisplayedRoute = snapshotRouteLocation(resolveRoute(page))
          for (const record of registrations.get(page) ?? []) {
            record.capture()
          }
        }
        for (const record of registrations.get(page) ?? []) {
          record.stop()
        }
        if (transition?.page === page) {
          transition = undefined
        }
      },
      AppRoute(event) {
        if (disposed || (transition && transition.event.routeEventId !== event.routeEventId)) {
          return
        }
        const page = currentScrollPage()
        if (!page || resolvePageRoute(page).path !== normalizeNativePath(event.path)) {
          return
        }
        transition ??= {
          event,
          from: lastDisplayedRoute,
          navigationType: resolveNativeNavigationType(event.openType),
          fresh: false,
          done: false,
        }
        transition.navigationType ??= resolveNativeNavigationType(event.openType)
        if (transition.page) {
          return
        }
        transition.page = page
        transition.fresh = !seenPages.has(page)
        seenPages.add(page)
        const currentRoute = resolveRoute(page)
        const currentEntryKey = resolveEntryKey(page, currentRoute)
        pageNavigation.set(page, {
          from: transition.from,
          navigationType: transition.navigationType,
          routeEventId: transition.event.routeEventId,
          source: 'native',
          toFullPath: currentRoute.fullPath,
          entryKey: currentEntryKey,
        })
        lastDisplayedRoute = snapshotRouteLocation(currentRoute)
        lastRouterNavigation = undefined
      },
      AppRouteDone(event) {
        if (disposed || !transition) {
          return
        }
        // 原生同路径 reLaunch 可能返回空 id；只接受已确认的新页面对应的宿主 webview，
        // 不把旧页面、保留页面或仅路径相同的完成事件认作当前导航。
        const completesFreshPage = event.routeEventId === ''
          && transition.fresh
          && Number.isInteger(transition.event.webviewId)
          && event.webviewId === transition.event.webviewId
          && event.path === transition.event.path
          && typeof event.openType === 'string'
          && event.openType === transition.event.openType
        if (transition.event.routeEventId !== event.routeEventId && !completesFreshPage) {
          return
        }
        if (!transition.page || transition.page !== currentScrollPage() || transition.done) {
          return
        }
        if (!transition.navigationType) {
          const inferredType = resolveNativeNavigationType(event.openType)
          if (inferredType) {
            transition.navigationType = inferredType
            const currentMeta = pageNavigation.get(transition.page)
            if (currentMeta?.source === 'native' && currentMeta.routeEventId === transition.event.routeEventId) {
              pageNavigation.set(transition.page, {
                ...currentMeta,
                navigationType: inferredType,
              })
            }
          }
        }
        transition.done = true
        for (const record of registrations.get(transition.page) ?? []) {
          record.restoreAutomatic()
        }
      },
    })
  }
  controllers.set(controller, state)
  routerControllers.set(options.router, controller)
  return controller
}

export function resolveScrollController(controller?: ScrollRestorationController): ScrollControllerState {
  const router = getActiveRouter()
  const resolved = controller ?? (router && routerControllers.get(router))
  const state = resolved && controllers.get(resolved)
  if (!state || state.disposed) {
    throw new Error('请先在应用启动时调用 createScrollRestoration({ router })，或传入有效的 controller。')
  }
  return state
}
