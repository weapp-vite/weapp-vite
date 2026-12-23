import type {
  RouteLocationNormalizedLoaded,
  ScrollRestorationContext,
  ScrollRestorationController,
  ScrollRestorationHandle,
  ScrollRestorationKeyContext,
  ScrollRestorationNavigationType,
  ScrollViewRestorationHandle,
} from 'wevu/router'
import { expectAssignable, expectError, expectNotAssignable, expectType } from 'tsd'
import { createRouter, createScrollRestoration, usePageScrollRestoration, useScrollRestoration, useScrollViewRestoration } from 'wevu/router'

interface RouteMap {
  list: { path: '/pages/list/index', params: Record<string, never>, meta: { title: string } }
}

const router = createRouter<RouteMap>()
const controller = createScrollRestoration({ router, onError: error => expectType<unknown>(error) })
expectType<ScrollRestorationController>(controller)

const parsedRouter = createRouter({
  routes: [{ name: 'item', path: '/pages/item/:id' }],
  routeParsers: {
    item: {
      params: { id: { required: true, get: Number, set: (id: number) => String(id) } },
    },
  },
})
expectType<ScrollRestorationController>(createScrollRestoration({ router: parsedRouter }))
expectType<boolean>(controller.automatic)
expectType<void>(controller.clear('/pages/list/index?id=1'))
expectType<void>(controller.dispose())
expectError(controller.automatic = false)

const handle = useScrollRestoration({
  controller,
  id: 'results',
  key: (route) => {
    expectType<Readonly<RouteLocationNormalizedLoaded>>(route)
    return route.fullPath
  },
  manual: true,
  capture: () => ({ main: 120, sidebar: 30, selectedId: 'item-7' }),
  async restore(snapshot, context) {
    expectType<{ main: number, sidebar: number, selectedId: string } | undefined>(snapshot)
    expectType<ScrollRestorationContext>(context)
    expectType<string | undefined>(context.routeEventId)
    expectType<Readonly<RouteLocationNormalizedLoaded>>(context.route)
    expectType<Readonly<RouteLocationNormalizedLoaded> | undefined>(context.from)
    expectType<ScrollRestorationNavigationType | undefined>(context.navigationType)
    expectType<string | undefined>(context.entryKey)
    expectType<boolean>(context.isActive())
    expectError(context.from = context.route)
    expectError(context.navigationType = 'push')
    expectError(context.entryKey = 'entry-1')
  },
})

const entryScopedHandle = useScrollRestoration({
  controller,
  id: 'scoped-results',
  key: (route, context) => {
    expectType<Readonly<RouteLocationNormalizedLoaded>>(route)
    expectType<ScrollRestorationKeyContext>(context)
    expectType<string | undefined>(context.entryKey)
    expectType<Readonly<RouteLocationNormalizedLoaded> | undefined>(context.from)
    expectType<ScrollRestorationNavigationType | undefined>(context.navigationType)
    expectError(context.entryKey = 'mutated')
    expectError(context.navigationType = 'traverse')
    return context.entryKey ? `${context.entryKey}:${route.fullPath}` : route.fullPath
  },
  capture: () => ({ top: 0 }),
  restore: () => {},
})
expectType<ScrollRestorationHandle>(entryScopedHandle)

expectAssignable<ScrollRestorationNavigationType>('push')
expectAssignable<ScrollRestorationNavigationType>('replace')
expectAssignable<ScrollRestorationNavigationType>('traverse')
expectAssignable<ScrollRestorationNavigationType>('tab')
expectAssignable<ScrollRestorationNavigationType>('relaunch')
expectNotAssignable<ScrollRestorationNavigationType>('forward')
expectType<ScrollRestorationHandle>(handle)
expectType<Promise<boolean>>(handle.scroll())
expectType<void>(handle.clear())
expectType<void>(handle.stop())

const page = usePageScrollRestoration({ controller, id: 'document' })
expectType<ScrollRestorationHandle>(page)
const view = useScrollViewRestoration({ controller, id: 'list' })
expectType<ScrollViewRestorationHandle>(view)
expectType<number>(view.scrollTop.value)
expectType<number>(view.scrollLeft.value)
expectType<void>(view.onScroll({ detail: { scrollTop: 120, scrollLeft: 45 } }))

expectError(useScrollRestoration({ capture: async () => ({ top: 0 }), restore: () => {} }))
expectError(useScrollRestoration<{ top: number }>({ capture: () => ({ top: 'invalid' }), restore: () => {} }))
expectError(useScrollRestoration({ key: () => 42, capture: () => ({ top: 0 }), restore: () => {} }))
expectError(useScrollRestoration({ key: (_route, _context) => 42, capture: () => ({ top: 0 }), restore: () => {} }))
expectError(useScrollRestoration({ capture: () => ({ top: 0 }), restore: () => 42 }))
expectError(view.onScroll({ detail: { scrollTop: '120', scrollLeft: 0 } }))
