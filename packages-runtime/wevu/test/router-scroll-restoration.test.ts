import type { RouteLocationNormalizedLoaded, RouterHistory, ScrollRestorationContext, ScrollRestorationController, ScrollRestorationKeyContext } from '@/router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createRouter, createScrollRestoration, isNavigationFailure, NavigationFailureType, useScrollRestoration } from '@/router'
import { clearActiveRouter } from '@/router/instance'
import { createScrollHost, flushScrollJobs, setupScroll } from './helpers/scrollHost'

const controllers: ScrollRestorationController[] = []
function createHost(version?: string) {
  const host = createScrollHost(version)
  controllers.push(host.controller)
  return host
}

afterEach(() => {
  for (const controller of controllers.splice(0)) {
    controller.dispose()
  }
  clearActiveRouter()
  vi.unstubAllGlobals()
})

describe('component scroll snapshots', () => {
  it('isolates query strings and named containers while capturing before hide', async () => {
    const h = createHost()
    const first = h.makePage({ id: '1' })
    const firstEvent = h.begin(first)
    let top = 140
    const restored: Array<[string, number | undefined]> = []
    setupScroll(first, () => {
      useScrollRestoration({ capture: () => ({ top }), restore: (value) => {
        restored.push(['main', value?.top])
      } })
      useScrollRestoration({ id: 'aside', capture: () => ({ top: 75 }), restore: (value) => {
        restored.push(['aside', value?.top])
      } })
    })
    h.arrive(first, firstEvent)
    await flushScrollJobs()
    restored.length = 0

    const second = h.makePage({ id: '2' })
    const secondEvent = h.begin(second)
    top = 999
    h.hook(first, 'onHide')
    setupScroll(second, () => useScrollRestoration({ capture: () => ({ top: 310 }), restore: (value) => {
      restored.push(['other-query', value?.top])
    } }))
    h.arrive(second, secondEvent)
    await flushScrollJobs()
    expect(restored).toEqual([['other-query', undefined]])

    const recreated = h.makePage({ id: '1' })
    const recreatedEvent = h.begin(recreated)
    setupScroll(recreated, () => {
      useScrollRestoration({ capture: () => ({ top: 0 }), restore: (value) => {
        restored.push(['main', value?.top])
      } })
      useScrollRestoration({ id: 'aside', capture: () => ({ top: 0 }), restore: (value) => {
        restored.push(['aside', value?.top])
      } })
    })
    h.arrive(recreated, recreatedEvent)
    await flushScrollJobs()
    expect(restored).toEqual([['other-query', undefined], ['main', 140], ['aside', 75]])
  })

  it('keeps retained instances untouched even when a new instance shares their cache key', async () => {
    const h = createHost()
    const first = h.makePage({ id: '1' })
    const firstEvent = h.begin(first)
    let firstTop = 40
    let firstRestores = 0
    const { value: firstHandle } = setupScroll(first, () => useScrollRestoration({
      key: route => route.path,
      capture: () => ({ top: firstTop }),
      restore: (value) => {
        firstRestores++
        firstTop = value?.top ?? 0
      },
    }))
    h.arrive(first, firstEvent)
    await flushScrollJobs()
    firstTop = 222

    const second = h.makePage({ id: '2' })
    const secondEvent = h.begin(second, 'navigateTo')
    setupScroll(second, () => useScrollRestoration({ key: route => route.path, capture: () => ({ top: 777 }), restore: () => {} }))
    h.arrive(second, secondEvent)
    await flushScrollJobs()
    const backEvent = h.begin(first, 'navigateBack')
    h.hook(first, 'onShow')
    h.emit('AppRoute', backEvent)
    h.emit('AppRouteDone', backEvent)
    await flushScrollJobs()
    expect({ firstTop, firstRestores }).toEqual({ firstTop: 222, firstRestores: 1 })
    expect(await firstHandle.scroll()).toBe(true)
    expect(firstTop).toBe(777)
  })

  it('clear removes only the named snapshot and leaves other registrations usable', async () => {
    const h = createHost()
    const old = h.makePage()
    const oldEvent = h.begin(old)
    setupScroll(old, () => {
      useScrollRestoration({ id: 'main', capture: () => ({ top: 120 }), restore: () => {} })
      useScrollRestoration({ id: 'sidebar', capture: () => ({ top: 60 }), restore: () => {} })
    })
    h.arrive(old, oldEvent)
    const page = h.makePage()
    const event = h.begin(page, 'reLaunch')
    const observed: Array<number | undefined> = []
    const { value: main } = setupScroll(page, () => useScrollRestoration({ id: 'main', manual: true, capture: () => ({ top: 20 }), restore: (value) => {
      observed.push(value?.top)
    } }))
    const { value: sidebar } = setupScroll(page, () => useScrollRestoration({ id: 'sidebar', manual: true, capture: () => ({ top: 10 }), restore: (value) => {
      observed.push(value?.top)
    } }))
    h.arrive(page, event)
    main.clear()
    await main.scroll()
    await sidebar.scroll()
    expect(observed).toEqual([undefined, 60])
    h.controller.clear('/pages/list/index')
    await sidebar.scroll()
    expect(observed).toEqual([undefined, 60, undefined])
  })

  it('explicit stop preserves saved snapshots and does not undo clear during later scope disposal', async () => {
    const h = createHost()
    const old = h.makePage()
    const oldEvent = h.begin(old)
    setupScroll(old, () => {
      useScrollRestoration({ id: 'main', manual: true, capture: () => ({ top: 120 }), restore: () => {} })
      useScrollRestoration({ id: 'sidebar', manual: true, capture: () => ({ top: 60 }), restore: () => {} })
    })
    h.arrive(old, oldEvent)
    const page = h.makePage()
    const event = h.begin(page)
    const { scope, value: handles } = setupScroll(page, () => ({
      main: useScrollRestoration({ id: 'main', manual: true, capture: () => ({ top: 20 }), restore: () => {} }),
      sidebar: useScrollRestoration({ id: 'sidebar', manual: true, capture: () => ({ top: 10 }), restore: () => {} }),
    }))
    h.arrive(page, event)
    handles.main.clear()
    handles.main.stop()
    handles.sidebar.stop()
    scope.stop()

    const recreated = h.makePage()
    const recreatedEvent = h.begin(recreated)
    const observed: Array<number | undefined> = []
    const { value: readers } = setupScroll(recreated, () => ['main', 'sidebar'].map(id => useScrollRestoration({
      id,
      manual: true,
      capture: () => ({ top: 0 }),
      restore: (value) => {
        observed.push(value?.top)
      },
    })))
    h.arrive(recreated, recreatedEvent)
    for (const reader of readers) {
      await reader.scroll()
    }
    expect(observed).toEqual([undefined, 60])
  })

  it('captures low-SDK unload even after the host has removed the page from its stack', async () => {
    const h = createHost('3.5.4')
    const old = h.makePage()
    const oldEvent = h.begin(old)
    setupScroll(old, () => useScrollRestoration({ capture: () => ({ top: 88 }), restore: () => {} }))
    h.arrive(old, oldEvent)
    h.pages.splice(0)
    h.hook(old, 'onUnload')
    const page = h.makePage()
    const event = h.begin(page)
    let top = 0
    const { value: handle } = setupScroll(page, () => useScrollRestoration({
      capture: () => ({ top }),
      restore: (value) => {
        top = value?.top ?? 0
      },
    }))
    h.arrive(page, event)
    expect(await handle.scroll()).toBe(true)
    expect(top).toBe(88)
  })

  it('low SDK keeps manual snapshots without subscribing to legacy route APIs', async () => {
    const h = createHost('3.5.4')
    expect(h.controller.automatic).toBe(false)
    const old = h.makePage()
    const oldEvent = h.begin(old)
    setupScroll(old, () => useScrollRestoration({ capture: () => ({ top: 88 }), restore: () => {
      throw new Error('must remain manual')
    } }))
    h.arrive(old, oldEvent)
    const page = h.makePage()
    const event = h.begin(page)
    let top = 0
    const { value: handle } = setupScroll(page, () => useScrollRestoration({ capture: () => ({ top }), restore: (value) => {
      top = value?.top ?? 0
    } }))
    h.arrive(page, event)
    await flushScrollJobs()
    expect(top).toBe(0)
    expect(await handle.scroll()).toBe(true)
    expect(top).toBe(88)
    expect(Object.values(h.listeners).map(listeners => listeners.size)).toEqual([0, 0, 0, 0])
    expect(h.errors).toEqual([])
  })

  it('foreground show does not replay snapshots and scope disposal cancels work', async () => {
    const h = createHost()
    const page = h.makePage()
    const event = h.begin(page)
    let restores = 0
    const { scope, value: handle } = setupScroll(page, () => useScrollRestoration({ capture: () => ({ top: 9 }), restore: () => {
      restores++
    } }))
    h.arrive(page, event)
    await flushScrollJobs()
    h.hook(page, 'onHide')
    h.hook(page, 'onShow')
    await flushScrollJobs()
    expect(restores).toBe(1)
    scope.stop()
    expect(await handle.scroll()).toBe(false)
    h.controller.dispose()
    h.emit('AppRouteDone', event)
    expect(restores).toBe(1)
    expect(Object.values(h.listeners).map(listeners => listeners.size)).toEqual([0, 0, 0, 0])
  })
})

describe('stack entry identity, navigation context and custom history', () => {
  function entryScopedKey(route: Readonly<RouteLocationNormalizedLoaded>, context: ScrollRestorationKeyContext) {
    return context.entryKey ? `${context.entryKey}:${route.fullPath}` : route.fullPath
  }

  function pushStackPage(h: ReturnType<typeof createScrollHost>, page: ReturnType<ReturnType<typeof createScrollHost>['makePage']>, openType = 'navigateTo') {
    const event = {
      routeEventId: `stack-${Math.random().toString(36).slice(2)}`,
      path: page.route!,
      query: {},
      openType,
      webviewId: Number(page.__wxWebviewId__),
      renderer: 'webview',
    }
    h.emit('BeforeAppRoute', event)
    const previous = h.pages.at(-1)
    if (previous) {
      h.hook(previous, 'onHide')
    }
    h.pages.push(page)
    return event
  }

  function popStackPage(h: ReturnType<typeof createScrollHost>) {
    const leaving = h.pages.at(-1)!
    const target = h.pages.at(-2)!
    const event = {
      routeEventId: `back-${Math.random().toString(36).slice(2)}`,
      path: target.route!,
      query: {},
      openType: 'navigateBack',
      webviewId: Number(target.__wxWebviewId__),
      renderer: 'webview',
    }
    h.emit('BeforeAppRoute', event)
    h.hook(leaving, 'onHide')
    h.emit('BeforePageUnload', { ...event, path: leaving.route!, page: leaving })
    h.hook(leaving, 'onUnload')
    h.pages.pop()
    h.hook(target, 'onShow')
    h.emit('AppRoute', event)
    h.emit('AppRouteDone', event)
    return event
  }

  it('isolates A -> B -> same URL A stack entries when opting into entryKey while keeping default fullPath shared', async () => {
    const h = createHost()
    const keyContexts: ScrollRestorationKeyContext[] = []
    const restoreContexts: Array<{ tag: string, saved?: number, ctx: ScrollRestorationContext }> = []

    const pageA1 = h.makePage({ id: '1' }, 'pages/detail/index')
    const eventA1 = pushStackPage(h, pageA1, 'appLaunch')
    let topA1 = 120
    const { value: handleA1 } = setupScroll(pageA1, () => {
      useScrollRestoration({
        id: 'shared',
        capture: () => ({ top: topA1 }),
        restore: (saved, ctx) => {
          restoreContexts.push({ tag: 'A1-shared', saved: saved?.top, ctx })
        },
      })
      return useScrollRestoration({
        id: 'scoped',
        key: (route, ctx) => {
          keyContexts.push(ctx)
          return entryScopedKey(route, ctx)
        },
        capture: () => ({ top: topA1 }),
        restore: (saved, ctx) => {
          restoreContexts.push({ tag: 'A1-scoped', saved: saved?.top, ctx })
        },
      })
    })
    h.arrive(pageA1, eventA1)
    await flushScrollJobs()

    const pageB = h.makePage({}, 'pages/other/index')
    const eventB = pushStackPage(h, pageB, 'navigateTo')
    const { value: handleB } = setupScroll(pageB, () => useScrollRestoration({
      id: 'scoped',
      key: (route, ctx) => {
        keyContexts.push(ctx)
        return entryScopedKey(route, ctx)
      },
      capture: () => ({ top: 240 }),
      restore: (saved, ctx) => {
        restoreContexts.push({ tag: 'B-scoped', saved: saved?.top, ctx })
      },
    }))
    h.arrive(pageB, eventB)
    await flushScrollJobs()

    const pageA2 = h.makePage({ id: '1' }, 'pages/detail/index')
    const eventA2 = pushStackPage(h, pageA2, 'navigateTo')
    let topA2 = 0
    setupScroll(pageA2, () => {
      useScrollRestoration({
        id: 'shared',
        capture: () => ({ top: topA2 }),
        restore: (saved, ctx) => {
          restoreContexts.push({ tag: 'A2-shared', saved: saved?.top, ctx })
        },
      })
      useScrollRestoration({
        id: 'scoped',
        key: (route, ctx) => {
          keyContexts.push(ctx)
          return entryScopedKey(route, ctx)
        },
        capture: () => ({ top: topA2 }),
        restore: (saved, ctx) => {
          restoreContexts.push({ tag: 'A2-scoped', saved: saved?.top, ctx })
        },
      })
    })
    h.arrive(pageA2, eventA2)
    await flushScrollJobs()
    topA2 = 480

    // 首屏无前序来源，后续每次入栈都有唯一 entryKey 与上一已显示路由快照
    expect(keyContexts[0].from).toBeUndefined()
    expect(keyContexts[0].navigationType).toBe('push')
    expect(keyContexts[0].entryKey).toBeTruthy()
    expect(keyContexts[2].entryKey).toBeTruthy()
    expect(keyContexts[2].entryKey).not.toBe(keyContexts[0].entryKey)
    expect(keyContexts[2].from?.fullPath).toBe('/pages/other/index')

    // A2 共享默认 fullPath 时兼容既有行为恢复 120；按 entryKey 隔离时互不串值
    expect(restoreContexts.find(item => item.tag === 'A2-shared')?.saved).toBe(120)
    expect(restoreContexts.find(item => item.tag === 'A2-scoped')?.saved).toBeUndefined()
    expect(restoreContexts.find(item => item.tag === 'A2-scoped')?.ctx).toMatchObject({
      route: { fullPath: '/pages/detail/index?id=1' },
      from: { fullPath: '/pages/other/index' },
      navigationType: 'push',
      entryKey: keyContexts[2].entryKey,
      routeEventId: eventA2.routeEventId,
    })

    // 依次返回 B -> A1：A2 捕获 480 不覆盖 A1 的 120，且回退上下文为 traverse
    const backToB = popStackPage(h)
    await flushScrollJobs()
    expect(await handleB.scroll()).toBe(true)
    const restoredB = restoreContexts.at(-1)!
    expect(restoredB).toMatchObject({
      tag: 'B-scoped',
      saved: 240,
      ctx: {
        from: { fullPath: '/pages/detail/index?id=1' },
        navigationType: 'traverse',
        entryKey: keyContexts[1].entryKey,
        routeEventId: backToB.routeEventId,
      },
    })

    topA1 = 0
    const backToA1 = popStackPage(h)
    await flushScrollJobs()
    expect(await handleA1.scroll()).toBe(true)
    const restoredA1 = restoreContexts.at(-1)!
    expect(restoredA1).toMatchObject({
      tag: 'A1-scoped',
      saved: 120,
      ctx: {
        from: { fullPath: '/pages/other/index' },
        navigationType: 'traverse',
        entryKey: keyContexts[0].entryKey,
        routeEventId: backToA1.routeEventId,
      },
    })
  })

  it('rotates entryKey on replace and back-then-push while keeping default fullPath compatibility', async () => {
    const h = createHost()
    const observed: Array<{ phase: string, saved?: number, entryKey?: string, from?: string, navigationType?: string }> = []

    const pageA = h.makePage({}, 'pages/home/index')
    const eventA = pushStackPage(h, pageA, 'appLaunch')
    setupScroll(pageA, () => useScrollRestoration({
      id: 'scoped',
      key: entryScopedKey,
      capture: () => ({ top: 50 }),
      restore: (saved, ctx) => {
        observed.push({ phase: 'A', saved: saved?.top, entryKey: ctx.entryKey, from: ctx.from?.fullPath, navigationType: ctx.navigationType })
      },
    }))
    h.arrive(pageA, eventA)
    await flushScrollJobs()

    // push B1 -> back to A -> push B2（同 URL）：entryKey 隔离不继承已弹出 B1 的快照
    const pageB1 = h.makePage({ id: '1' }, 'pages/item/index')
    const eventB1 = pushStackPage(h, pageB1, 'navigateTo')
    setupScroll(pageB1, () => {
      useScrollRestoration({ id: 'shared', capture: () => ({ top: 310 }), restore: () => {} })
      useScrollRestoration({
        id: 'scoped',
        key: entryScopedKey,
        capture: () => ({ top: 310 }),
        restore: (saved, ctx) => {
          observed.push({ phase: 'B1', saved: saved?.top, entryKey: ctx.entryKey, from: ctx.from?.fullPath, navigationType: ctx.navigationType })
        },
      })
    })
    h.arrive(pageB1, eventB1)
    await flushScrollJobs()

    popStackPage(h)
    await flushScrollJobs()

    const pageB2 = h.makePage({ id: '1' }, 'pages/item/index')
    const eventB2 = pushStackPage(h, pageB2, 'navigateTo')
    let sharedRestored: number | undefined
    setupScroll(pageB2, () => {
      useScrollRestoration({
        id: 'shared',
        capture: () => ({ top: 0 }),
        restore: (saved) => {
          sharedRestored = saved?.top
        },
      })
      useScrollRestoration({
        id: 'scoped',
        key: entryScopedKey,
        capture: () => ({ top: 440 }),
        restore: (saved, ctx) => {
          observed.push({ phase: 'B2', saved: saved?.top, entryKey: ctx.entryKey, from: ctx.from?.fullPath, navigationType: ctx.navigationType })
        },
      })
    })
    h.arrive(pageB2, eventB2)
    await flushScrollJobs()

    expect(sharedRestored).toBe(310)
    const entryB1 = observed.find(item => item.phase === 'B1')!
    const entryB2 = observed.find(item => item.phase === 'B2')!
    expect(entryB2.entryKey).not.toBe(entryB1.entryKey)
    expect(entryB2).toMatchObject({ saved: undefined, from: '/pages/home/index', navigationType: 'push' })

    // replace（redirectTo）到同 URL B3：产生新 entryKey 且 navigationType 为 replace
    const pageB3 = h.makePage({ id: '1' }, 'pages/item/index')
    const eventB3 = h.begin(pageB3, 'redirectTo')
    let replacedSharedRestored: number | undefined
    setupScroll(pageB3, () => {
      useScrollRestoration({
        id: 'shared',
        capture: () => ({ top: 0 }),
        restore: (saved) => {
          replacedSharedRestored = saved?.top
        },
      })
      useScrollRestoration({
        id: 'scoped',
        key: entryScopedKey,
        capture: () => ({ top: 0 }),
        restore: (saved, ctx) => {
          observed.push({ phase: 'B3', saved: saved?.top, entryKey: ctx.entryKey, from: ctx.from?.fullPath, navigationType: ctx.navigationType })
        },
      })
    })
    h.arrive(pageB3, eventB3)
    await flushScrollJobs()

    expect(replacedSharedRestored).toBe(0)
    const entryB3 = observed.find(item => item.phase === 'B3')!
    expect(entryB3.entryKey).not.toBe(entryB2.entryKey)
    expect(entryB3).toMatchObject({ saved: undefined, from: '/pages/item/index?id=1', navigationType: 'replace' })
  })

  it('preserves tab entry identity across switchTab and tab re-selection without automatic replay', async () => {
    const h = createHost()
    const tab1 = h.makePage({}, 'pages/tab1/index')
    const tab2 = h.makePage({}, 'pages/tab2/index')
    h.api.switchTab = vi.fn((opts: { success?: () => void }) => opts.success?.())
    const tabRouter = createRouter({ tabBarEntries: ['/pages/tab1/index', '/pages/tab2/index'] })
    const tabController = createScrollRestoration({ router: tabRouter, onError: error => h.errors.push(error) })
    controllers.push(tabController)

    const restored: Array<{ tag: string, saved?: number, ctx: ScrollRestorationContext }> = []
    const launchEvent = h.begin(tab1, 'appLaunch')
    const { value: tab1Handle } = setupScroll(tab1, () => useScrollRestoration({
      controller: tabController,
      key: entryScopedKey,
      capture: () => ({ top: 155 }),
      restore: (saved, ctx) => {
        restored.push({ tag: 'tab1', saved: saved?.top, ctx })
      },
    }))
    h.arrive(tab1, launchEvent)
    await flushScrollJobs()
    const tab1EntryKey = restored[0].ctx.entryKey
    expect(tab1EntryKey).toBeTruthy()
    expect(restored).toHaveLength(1)

    // switchTab 到 tab2
    const toTab2 = h.begin(tab2, 'switchTab')
    setupScroll(tab2, () => useScrollRestoration({
      controller: tabController,
      key: entryScopedKey,
      capture: () => ({ top: 80 }),
      restore: (saved, ctx) => {
        restored.push({ tag: 'tab2', saved: saved?.top, ctx })
      },
    }))
    h.arrive(tab2, toTab2)
    await tabRouter.push('/pages/tab2/index')
    await flushScrollJobs()
    expect(restored[1]).toMatchObject({
      tag: 'tab2',
      saved: undefined,
      ctx: {
        from: { fullPath: '/pages/tab1/index' },
        navigationType: 'tab',
      },
    })
    expect(restored[1].ctx.entryKey).not.toBe(tab1EntryKey)

    // switchTab 回到已保留的 tab1：不自动重放，entryKey 保持不变
    const backToTab1 = h.begin(tab1, 'switchTab')
    h.hook(tab1, 'onShow')
    h.emit('AppRoute', backToTab1)
    h.emit('AppRouteDone', backToTab1)
    await tabRouter.push('/pages/tab1/index')
    await flushScrollJobs()
    expect(restored).toHaveLength(2)

    expect(await tab1Handle.scroll()).toBe(true)
    expect(restored[2]).toMatchObject({
      tag: 'tab1',
      saved: 155,
      ctx: {
        from: { fullPath: '/pages/tab2/index' },
        navigationType: 'tab',
        entryKey: tab1EntryKey,
      },
    })

    // tab 重选（重复导航到当前 tab1）：返回 duplicated，不自动重放，刷新上下文为 tab 且清除旧 routeEventId
    const reselect = await tabRouter.push('/pages/tab1/index')
    expect(isNavigationFailure(reselect, NavigationFailureType.duplicated)).toBe(true)
    if (isNavigationFailure(reselect)) {
      expect(reselect.from?.fullPath).toBe('/pages/tab1/index')
    }
    await flushScrollJobs()
    expect(restored).toHaveLength(3)

    expect(await tab1Handle.scroll()).toBe(true)
    expect(restored[3]).toMatchObject({
      tag: 'tab1',
      saved: 155,
      ctx: {
        from: { fullPath: '/pages/tab1/index' },
        navigationType: 'tab',
        entryKey: tab1EntryKey,
        routeEventId: undefined,
      },
    })
  })

  it('maps native openType variants and supports low-SDK router navigation context', async () => {
    const h = createHost()
    const seen: Array<{ type?: string, from?: string }> = []
    const openTypes: Array<[string | undefined, string | undefined]> = [
      ['appLaunch', 'push'],
      ['autoReLaunch', 'relaunch'],
      ['customOpenType', undefined],
    ]
    let previousPath: string | undefined
    for (const [index, [openType, expected]] of openTypes.entries()) {
      const page = h.makePage({ step: String(index) }, 'pages/open/index')
      const event = {
        routeEventId: `open-${index}`,
        path: page.route!,
        query: { step: String(index) },
        openType,
        webviewId: Number(page.__wxWebviewId__),
        renderer: 'webview',
      }
      h.emit('BeforeAppRoute', event)
      h.pages.splice(0, h.pages.length, page)
      setupScroll(page, () => useScrollRestoration({
        capture: () => ({ top: index * 10 }),
        restore: (_saved, ctx) => {
          seen.push({ type: ctx.navigationType, from: ctx.from?.fullPath })
        },
      }))
      h.arrive(page, event)
      await flushScrollJobs()
      expect(seen.at(-1)).toEqual({ type: expected, from: previousPath })
      previousPath = `/pages/open/index?step=${index}`
    }

    // 低基础库（automatic = false）下通过 router.push / replace 导航仍能获取 from、navigationType 与 entryKey
    const low = createHost('3.5.4')
    low.api.navigateTo = vi.fn((opts: { success?: () => void }) => opts.success?.())
    low.api.redirectTo = vi.fn((opts: { success?: () => void }) => opts.success?.())
    const page1 = low.makePage({}, 'pages/low/a')
    low.pages.push(page1)
    const lowRouter = createRouter()
    const lowController = createScrollRestoration({ router: lowRouter, onError: error => low.errors.push(error) })
    controllers.push(lowController)

    await lowRouter.push('/pages/low/b')
    const page2 = low.makePage({}, 'pages/low/b')
    low.pages.push(page2)
    let capturedContext: ScrollRestorationContext | undefined
    const { value: handle2 } = setupScroll(page2, () => useScrollRestoration({
      controller: lowController,
      capture: () => ({ top: 12 }),
      restore: (_saved, ctx) => {
        capturedContext = ctx
      },
    }))
    low.ready(page2)
    expect(await handle2.scroll()).toBe(true)
    expect(capturedContext).toMatchObject({
      route: { fullPath: '/pages/low/b' },
      from: { fullPath: '/pages/low/a' },
      navigationType: 'push',
      routeEventId: undefined,
    })
    expect(capturedContext?.entryKey).toBeTruthy()
  })

  it('supports custom history readEntryKey and readLocation in scroll restoration', async () => {
    const h = createHost('3.5.4')
    const hostPage = h.makePage({}, 'pages/host/index')
    h.pages.push(hostPage)
    h.ready(hostPage)

    let seq = 0
    const entries: Array<{ fullPath: string, key: string }> = [
      { fullPath: '/virtual/a', key: `v-${++seq}` },
    ]
    let cursor = 0
    let customEntryMode: 'stack' | 'empty' | 'fallback' = 'stack'

    const customHistory: RouterHistory = {
      syncWithNative: false,
      create: ({ resolve }) => ({
        readLocation: () => resolve(entries[cursor].fullPath),
        readEntryKey: () => {
          if (customEntryMode === 'empty') {
            return ''
          }
          if (customEntryMode === 'fallback') {
            return undefined
          }
          return entries[cursor].key
        },
        push(to) {
          entries.splice(cursor + 1)
          entries.push({ fullPath: to.fullPath, key: `v-${++seq}` })
          cursor = entries.length - 1
        },
        replace(to) {
          entries[cursor] = { fullPath: to.fullPath, key: `v-${++seq}` }
        },
        resolveGo(delta) {
          const next = cursor + delta
          if (next < 0 || next >= entries.length) {
            return { noop: true }
          }
          return { target: resolve(entries[next].fullPath) }
        },
        go(delta) {
          cursor = Math.max(0, Math.min(entries.length - 1, cursor + delta))
        },
      }),
    }

    const router = createRouter({ history: customHistory })
    const controller = createScrollRestoration({ router, onError: error => h.errors.push(error) })
    controllers.push(controller)

    const contexts: ScrollRestorationContext[] = []
    const restoredValues: Array<number | undefined> = []

    const firstScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      key: entryScopedKey,
      capture: () => ({ top: 111 }),
      restore: (saved, ctx) => {
        restoredValues.push(saved?.top)
        contexts.push(ctx)
      },
    }))
    expect(await firstScope.value.scroll()).toBe(true)
    expect(contexts[0]).toMatchObject({
      route: { fullPath: '/virtual/a' },
      from: undefined,
      entryKey: 'v-1',
    })
    // 卸载第一个虚拟视图时捕获 111
    firstScope.scope.stop()

    await router.push('/virtual/b')
    await router.push('/virtual/a')
    const secondScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      key: entryScopedKey,
      capture: () => ({ top: 333 }),
      restore: (saved, ctx) => {
        restoredValues.push(saved?.top)
        contexts.push(ctx)
      },
    }))
    expect(await secondScope.value.scroll()).toBe(true)
    expect(restoredValues[1]).toBeUndefined()
    expect(contexts[1]).toMatchObject({
      route: { fullPath: '/virtual/a' },
      from: { fullPath: '/virtual/b' },
      navigationType: 'push',
      entryKey: 'v-3',
    })
    secondScope.scope.stop()

    // 回退两次回到最初 v-1，应读回 111 且 navigationType 为 traverse
    await router.back(2)
    const backScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      key: entryScopedKey,
      capture: () => ({ top: 0 }),
      restore: (saved, ctx) => {
        restoredValues.push(saved?.top)
        contexts.push(ctx)
      },
    }))
    expect(await backScope.value.scroll()).toBe(true)
    expect(restoredValues[2]).toBe(111)
    expect(contexts[2]).toMatchObject({
      route: { fullPath: '/virtual/a' },
      from: { fullPath: '/virtual/a' },
      navigationType: 'traverse',
      entryKey: 'v-1',
    })
    backScope.scope.stop()

    // replace 产生新条目 v-4
    await router.replace('/virtual/c')
    const replaceScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      key: entryScopedKey,
      capture: () => ({ top: 0 }),
      restore: (_saved, ctx) => {
        contexts.push(ctx)
      },
    }))
    expect(await replaceScope.value.scroll()).toBe(true)
    expect(contexts[3]).toMatchObject({
      route: { fullPath: '/virtual/c' },
      from: { fullPath: '/virtual/a' },
      navigationType: 'replace',
      entryKey: 'v-4',
    })
    replaceScope.scope.stop()

    // 自定义 readEntryKey 返回空串时显式省略 entryKey；返回 undefined 时回退到默认页面实例身份
    customEntryMode = 'empty'
    const emptyKeyScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      capture: () => ({ top: 0 }),
      restore: (_saved, ctx) => {
        contexts.push(ctx)
      },
    }))
    expect(await emptyKeyScope.value.scroll()).toBe(true)
    expect(contexts[4].entryKey).toBeUndefined()
    emptyKeyScope.scope.stop()

    customEntryMode = 'fallback'
    const fallbackKeyScope = setupScroll(hostPage, () => useScrollRestoration({
      controller,
      manual: true,
      capture: () => ({ top: 0 }),
      restore: (_saved, ctx) => {
        contexts.push(ctx)
      },
    }))
    expect(await fallbackKeyScope.value.scroll()).toBe(true)
    expect(contexts[5].entryKey).toMatch(/^entry-\d+$/)
    fallbackKeyScope.scope.stop()
  })
})
