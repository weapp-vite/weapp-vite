import type { RouterHistory } from '@/router'
import { WEVU_HOOKS_KEY } from '@weapp-core/constants'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, onUnmounted } from '@/index'
import { effectScope } from '@/reactivity'
import {
  createRouter,
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
} from '@/router'
import { getInitialNavigationRunner } from '@/router/initialNavigation'
import { clearActiveRouter } from '@/router/instance'
import { notifyRouteStateSync } from '@/router/routeSync'
import { callHookList, setCurrentInstance, setCurrentSetupContext } from '@/runtime/hooks'

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function createMockNativeRouter() {
  return {
    switchTab: vi.fn((options: any) => {
      options.success?.({})
    }),
    reLaunch: vi.fn((options: any) => {
      options.success?.({})
    }),
    redirectTo: vi.fn((options: any) => {
      options.success?.({})
    }),
    navigateTo: vi.fn((options: any) => {
      options.success?.({})
    }),
    navigateBack: vi.fn((options: any) => {
      options.success?.({})
    }),
  }
}

function createMockPage(
  route: string,
  nativeRouter: ReturnType<typeof createMockNativeRouter>,
  extra: Record<string, any> = {},
) {
  return {
    route,
    options: {},
    __wevu: {},
    [WEVU_HOOKS_KEY]: {},
    router: nativeRouter,
    ...extra,
  } as any
}

function createMockChildComponent(
  ownerPage: any,
  nativeRouter: ReturnType<typeof createMockNativeRouter>,
  extra: Record<string, any> = {},
) {
  return {
    __wevu: {},
    [WEVU_HOOKS_KEY]: {},
    router: nativeRouter,
    selectOwnerComponent: () => ownerPage,
    ...extra,
  } as any
}

function runInSetup<T>(instance: any, fn: () => T): T {
  setCurrentInstance(instance)
  setCurrentSetupContext({ instance, emit: vi.fn(), attrs: {}, slots: {} })
  try {
    return fn()
  }
  finally {
    setCurrentInstance(undefined)
    setCurrentSetupContext(undefined)
  }
}

describe('router component guards (onBeforeRouteLeave / onBeforeRouteUpdate)', () => {
  afterEach(() => {
    setCurrentInstance(undefined)
    setCurrentSetupContext(undefined)
    clearActiveRouter()
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    delete (globalThis as any).getCurrentPages
    delete (globalThis as any).wx
    delete (globalThis as any).__wxConfig
    vi.unstubAllGlobals()
  })

  it('triggers onBeforeRouteLeave on programmatic push, replace, and back with allow, cancel, redirect, error, and async', async () => {
    const nativeRouter = createMockNativeRouter()
    const pageA = createMockPage('pages/home/index', nativeRouter)
    const pageB = createMockPage('pages/detail/index', nativeRouter)
    const pages = [pageA, pageB]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(pageB, () => createRouter({
      routes: [
        { name: 'home', path: '/pages/home/index' },
        { name: 'detail', path: '/pages/detail/index' },
        { name: 'confirm', path: '/pages/confirm/index' },
      ],
    }))

    // 1. 返回 false 取消 push / replace / back，且不触发原生调用
    let stop = runInSetup(pageB, () => onBeforeRouteLeave(() => false))
    const abortedPush = await router.push('/pages/confirm/index')
    expect(isNavigationFailure(abortedPush, NavigationFailureType.aborted)).toBe(true)
    expect(nativeRouter.navigateTo).not.toHaveBeenCalled()

    const abortedReplace = await router.replace('/pages/confirm/index')
    expect(isNavigationFailure(abortedReplace, NavigationFailureType.aborted)).toBe(true)
    expect(nativeRouter.redirectTo).not.toHaveBeenCalled()

    const abortedBack = await router.back()
    expect(isNavigationFailure(abortedBack, NavigationFailureType.aborted)).toBe(true)
    expect(nativeRouter.navigateBack).not.toHaveBeenCalled()
    stop()

    // 2. 异步放行（push / replace / back）
    stop = runInSetup(pageB, () => onBeforeRouteLeave(async () => {
      await Promise.resolve()
      return true
    }))
    await expect(router.push('/pages/confirm/index')).resolves.toBeUndefined()
    expect(nativeRouter.navigateTo).toHaveBeenCalledTimes(1)
    await expect(router.replace('/pages/home/index')).resolves.toBeUndefined()
    expect(nativeRouter.redirectTo).toHaveBeenCalledTimes(1)
    await expect(router.back()).resolves.toBeUndefined()
    expect(nativeRouter.navigateBack).toHaveBeenCalledTimes(1)
    stop()

    // 3. 重定向（push 改道到 /pages/confirm/index）
    stop = runInSetup(pageB, () => onBeforeRouteLeave((to) => {
      if (to?.path === 'pages/confirm/index') {
        return true
      }
      return { to: '/pages/confirm/index?from=leave', replace: true }
    }))
    await expect(router.push('/pages/detail/index')).resolves.toBeUndefined()
    expect(nativeRouter.redirectTo).toHaveBeenLastCalledWith(expect.objectContaining({
      url: '/pages/confirm/index?from=leave',
    }))
    // back 场景不支持重定向，应返回 aborted 且不触发 navigateBack
    const backRedirectFailure = await router.back()
    expect(isNavigationFailure(backRedirectFailure, NavigationFailureType.aborted)).toBe(true)
    expect(nativeRouter.navigateBack).toHaveBeenCalledTimes(1)
    stop()

    // 4. 抛出错误与返回 Error 均通过 onError 上报并默认 reject
    const onError = vi.fn()
    router.onError(onError)
    stop = runInSetup(pageB, () => onBeforeRouteLeave(() => {
      throw new Error('unsaved-draft')
    }))
    await expect(router.push('/pages/home/index')).rejects.toMatchObject({
      type: NavigationFailureType.aborted,
      message: 'unsaved-draft',
    })
    expect(onError).toHaveBeenCalledTimes(1)
    stop()

    stop = runInSetup(pageB, () => onBeforeRouteLeave(() => new Error('returned-error')))
    await expect(router.back()).rejects.toMatchObject({
      type: NavigationFailureType.aborted,
      message: 'returned-error',
    })
    expect(onError).toHaveBeenCalledTimes(2)
    stop()
  })

  it('triggers onBeforeRouteUpdate on same-page query, dynamic param, and hash changes without triggering leave', async () => {
    const nativeRouter = createMockNativeRouter()
    const page = createMockPage('pages/post/1/index', nativeRouter, {
      options: { tab: 'info' },
    })
    const pages = [page]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(page, () => createRouter({
      routes: [
        { name: 'post', path: '/pages/post/:id/index' },
        { name: 'login', path: '/pages/login/index' },
      ],
    }))

    const leaveSpy = vi.fn()
    const updateCalls: Array<{ to: string, from: string, params: Record<string, any> }> = []
    runInSetup(page, () => {
      onBeforeRouteLeave(leaveSpy)
      onBeforeRouteUpdate((to, from) => {
        updateCalls.push({
          to: to.fullPath,
          from: from.fullPath,
          params: { ...to.params },
        })
      })
    })

    // 同路径 query 变化
    await expect(router.replace('/pages/post/1/index?tab=comments')).resolves.toBeUndefined()
    expect(leaveSpy).not.toHaveBeenCalled()
    expect(updateCalls).toEqual([
      {
        to: '/pages/post/1/index?tab=comments',
        from: '/pages/post/1/index?tab=info',
        params: { id: '1' },
      },
    ])

    // 同路由记录动态参数变化
    await expect(router.push({ name: 'post', params: { id: '2' } })).resolves.toBeUndefined()
    expect(leaveSpy).not.toHaveBeenCalled()
    expect(updateCalls).toHaveLength(2)
    expect(updateCalls[1]).toEqual({
      to: '/pages/post/2/index',
      from: '/pages/post/1/index?tab=comments',
      params: { id: '2' },
    })

    // onBeforeRouteUpdate 返回 false 取消导航
    const stopBlock = runInSetup(page, () => onBeforeRouteUpdate(() => false))
    const blocked = await router.replace({ name: 'post', params: { id: '3' } })
    expect(isNavigationFailure(blocked, NavigationFailureType.aborted)).toBe(true)
    stopBlock()

    // onBeforeRouteUpdate 重定向到其他页面时，重跑流水线应触发 onBeforeRouteLeave
    const stopRedirect = runInSetup(page, () => onBeforeRouteUpdate(() => '/pages/login/index'))
    await expect(router.replace({ name: 'post', params: { id: '4' } })).resolves.toBeUndefined()
    expect(leaveSpy).toHaveBeenCalledTimes(1)
    expect(leaveSpy.mock.calls[0]?.[0]?.path).toBe('pages/login/index')
    stopRedirect()
  })

  it('triggers onBeforeRouteUpdate for hash changes under custom history drivers', async () => {
    let currentUrl = '/pages/doc/index#intro'
    const customHistory: RouterHistory = {
      syncWithNative: false,
      create: ({ resolve }) => ({
        readLocation: location => (location.path ? location : resolve(currentUrl)),
        check: () => undefined,
        push: (to) => {
          currentUrl = to.fullPath
        },
        replace: (to) => {
          currentUrl = to.fullPath
        },
      }),
    }

    const page = createMockPage('pages/doc/index', createMockNativeRouter())
    const router = runInSetup(page, () => createRouter({ history: customHistory }))
    const leaveSpy = vi.fn()
    const updateSpy = vi.fn()

    runInSetup(page, () => {
      onBeforeRouteLeave(leaveSpy)
      onBeforeRouteUpdate(updateSpy)
    })

    await expect(router.push('/pages/doc/index#api')).resolves.toBeUndefined()
    expect(leaveSpy).not.toHaveBeenCalled()
    expect(updateSpy).toHaveBeenCalledTimes(1)
    expect(updateSpy.mock.calls[0]?.[0]?.hash).toBe('#api')
    expect(updateSpy.mock.calls[0]?.[1]?.hash).toBe('#intro')
  })

  it('executes guards in Vue Router order for leaving, updating, and programmatic back navigations', async () => {
    const events: string[] = []
    const nativeRouter = {
      switchTab: vi.fn((options: any) => options.success?.({})),
      reLaunch: vi.fn((options: any) => options.success?.({})),
      redirectTo: vi.fn((options: any) => {
        events.push(`commit:replace:${options.url}`)
        options.success?.({})
      }),
      navigateTo: vi.fn((options: any) => {
        events.push(`commit:push:${options.url}`)
        options.success?.({})
      }),
      navigateBack: vi.fn((options: any) => {
        events.push('commit:back')
        options.success?.({})
      }),
    }
    const pagePrev = createMockPage('pages/prev/index', nativeRouter)
    const pageCurr = createMockPage('pages/item/1/index', nativeRouter)
    const pages = [pagePrev, pageCurr]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(pageCurr, () => createRouter({
      routes: [
        { name: 'prev', path: '/pages/prev/index' },
        {
          name: 'item',
          path: '/pages/item/:id/index',
          beforeEnter: () => {
            events.push('beforeEnter:item')
          },
        },
        {
          name: 'next',
          path: '/pages/next/index',
          beforeEnter: () => {
            events.push('beforeEnter:next')
          },
        },
      ],
    }))

    router.beforeEach(() => {
      events.push('beforeEach')
    })
    router.beforeResolve(() => {
      events.push('beforeResolve')
    })
    router.afterEach(() => {
      events.push('afterEach')
    })

    runInSetup(pageCurr, () => {
      onBeforeRouteLeave(() => {
        events.push('onBeforeRouteLeave')
      })
      onBeforeRouteUpdate(() => {
        events.push('onBeforeRouteUpdate')
      })
    })

    // 1. 跨页离开导航：onBeforeRouteLeave -> beforeEach -> beforeEnter -> beforeResolve -> commit -> afterEach
    await router.push('/pages/next/index')
    expect(events).toEqual([
      'onBeforeRouteLeave',
      'beforeEach',
      'beforeEnter:next',
      'beforeResolve',
      'commit:push:/pages/next/index',
      'afterEach',
    ])

    // 2. 还原回 item 页，验证同页更新顺序：beforeEach -> onBeforeRouteUpdate -> beforeEnter -> beforeResolve -> commit -> afterEach
    events.length = 0
    await router.replace('/pages/item/1/index')
    events.length = 0
    await router.replace('/pages/item/2/index')
    expect(events).toEqual([
      'beforeEach',
      'onBeforeRouteUpdate',
      'beforeEnter:item',
      'beforeResolve',
      'commit:replace:/pages/item/2/index',
      'afterEach',
    ])

    // 3. 程序化返回顺序：onBeforeRouteLeave -> beforeEach -> beforeResolve -> commit:back -> afterEach
    events.length = 0
    await router.back()
    expect(events).toEqual([
      'onBeforeRouteLeave',
      'beforeEach',
      'beforeResolve',
      'commit:back',
      'afterEach',
    ])
  })

  it('does not invoke onBeforeRouteLeave on passive host route sync (native back button / swipe)', async () => {
    const nativeRouter = createMockNativeRouter()
    const pageA = createMockPage('pages/a/index', nativeRouter)
    const pageB = createMockPage('pages/b/index', nativeRouter)
    const pages = [pageA, pageB]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)
    ;(globalThis as any).wx = nativeRouter

    // 路由器在应用级初始化（非单页 setup 内），以接收全局宿主被动同步广播
    const router = createRouter({
      routes: [
        { name: 'a', path: '/pages/a/index' },
        { name: 'b', path: '/pages/b/index' },
      ],
    })

    const leaveA = vi.fn(() => false)
    const leaveB = vi.fn(() => false)
    const beforeEachSpy = vi.fn()
    const afterEachSpy = vi.fn()
    router.beforeEach(beforeEachSpy)
    router.afterEach(afterEachSpy)

    runInSetup(pageA, () => onBeforeRouteLeave(leaveA))
    runInSetup(pageB, () => onBeforeRouteLeave(leaveB))

    // 模拟微信原生导航栏返回/手势返回：宿主已出栈并触发被动同步
    pages.pop()
    notifyRouteStateSync({ method: 'navigateBack', source: 'native' })
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(leaveA).not.toHaveBeenCalled()
    expect(leaveB).not.toHaveBeenCalled()
    expect(beforeEachSpy).toHaveBeenCalledTimes(1)
    expect(afterEachSpy).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.path).toBe('pages/a/index')
  })

  it('cleans up guards automatically on onUnload, onDetached, effectScope disposal, and manual unregister', async () => {
    const nativeRouter = createMockNativeRouter()
    const page = createMockPage('pages/home/index', nativeRouter)
    const child = createMockChildComponent(page, nativeRouter)
    const pages = [page]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(page, () => createRouter())

    const pageGuard = vi.fn()
    const childGuard = vi.fn()
    const scopedGuard = vi.fn()
    const manualGuard = vi.fn()

    const stopManual = runInSetup(page, () => {
      onBeforeRouteLeave(pageGuard)
      return onBeforeRouteLeave(manualGuard)
    })
    runInSetup(child, () => {
      onBeforeRouteLeave(childGuard)
    })

    const scope = effectScope()
    scope.run(() => {
      runInSetup(page, () => {
        onBeforeRouteLeave(scopedGuard)
      })
    })

    // 手动注销（幂等）
    stopManual()
    stopManual()
    await router.push('/pages/one/index')
    expect(manualGuard).not.toHaveBeenCalled()
    expect(pageGuard).toHaveBeenCalledTimes(1)
    expect(childGuard).toHaveBeenCalledTimes(1)
    expect(scopedGuard).toHaveBeenCalledTimes(1)

    // effectScope 销毁自动清理
    scope.stop()
    await router.push('/pages/two/index')
    expect(scopedGuard).toHaveBeenCalledTimes(1)
    expect(pageGuard).toHaveBeenCalledTimes(2)
    expect(childGuard).toHaveBeenCalledTimes(2)

    // 子组件 detached 自动清理
    callHookList(child, 'onDetached')
    await router.push('/pages/three/index')
    expect(childGuard).toHaveBeenCalledTimes(2)
    expect(pageGuard).toHaveBeenCalledTimes(3)

    // 页面 unload 自动清理
    callHookList(page, 'onUnload')
    await router.push('/pages/four/index')
    expect(pageGuard).toHaveBeenCalledTimes(3)
  })

  it('keeps retained stack pages inactive while hidden and reactivates them on onShow after returning', async () => {
    const nativeRouter = createMockNativeRouter()
    const pageA = createMockPage('pages/list/index', nativeRouter)
    const childA = createMockChildComponent(pageA, nativeRouter)
    const pageB = createMockPage('pages/detail/index', nativeRouter)
    const pages = [pageA]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(pageA, () => createRouter())

    const leaveA = vi.fn()
    const leaveChildA = vi.fn()
    const updateA = vi.fn()
    const leaveB = vi.fn()

    runInSetup(pageA, () => {
      onBeforeRouteLeave(leaveA)
      onBeforeRouteUpdate(updateA)
    })
    runInSetup(childA, () => {
      onBeforeRouteLeave(leaveChildA)
    })

    // 模拟从 A navigateTo 压栈到 B：A 被隐藏保留在栈底
    await router.push('/pages/detail/index')
    expect(leaveA).toHaveBeenCalledTimes(1)
    expect(leaveChildA).toHaveBeenCalledTimes(1)

    callHookList(pageA, 'onHide')
    callHookList(childA, 'onHide')
    pages.push(pageB)
    runInSetup(pageB, () => {
      onBeforeRouteLeave(leaveB)
    })

    // 在 B 页面内更新 query 或跳转 C：已隐藏的 A 与 childA 均不得误拦截
    await router.replace('/pages/detail/index?tab=2')
    expect(updateA).not.toHaveBeenCalled()
    expect(leaveA).toHaveBeenCalledTimes(1)
    expect(leaveChildA).toHaveBeenCalledTimes(1)

    await router.push('/pages/checkout/index')
    expect(leaveB).toHaveBeenCalledTimes(1)
    expect(leaveA).toHaveBeenCalledTimes(1)
    expect(leaveChildA).toHaveBeenCalledTimes(1)

    // 模拟从 B 返回到保留页 A：B 卸载，A 重新显示并恢复活跃
    callHookList(pageB, 'onUnload')
    pages.pop()
    callHookList(pageA, 'onShow')
    callHookList(childA, 'onShow')
    notifyRouteStateSync({ page: pageA, source: 'page' })

    await router.push('/pages/profile/index')
    expect(leaveB).toHaveBeenCalledTimes(1)
    expect(leaveA).toHaveBeenCalledTimes(2)
    expect(leaveChildA).toHaveBeenCalledTimes(2)
  })

  it('isolates guards between two stacked instances of the same route path', async () => {
    const nativeRouter = createMockNativeRouter()
    const detail1 = createMockPage('pages/detail/index', nativeRouter, { options: { id: '1' } })
    const detail2 = createMockPage('pages/detail/index', nativeRouter, { options: { id: '2' } })
    const pages = [detail1]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(detail1, () => createRouter())
    const guard1 = vi.fn()
    const guard2 = vi.fn()

    runInSetup(detail1, () => onBeforeRouteLeave(guard1))

    // 压入同路径第二个页面实例（即使尚未显式触发 detail1.onHide，栈顶身份也已切换为 detail2）
    pages.push(detail2)
    runInSetup(detail2, () => onBeforeRouteLeave(guard2))

    await router.push('/pages/checkout/index')
    expect(guard1).not.toHaveBeenCalled()
    expect(guard2).toHaveBeenCalledTimes(1)
  })

  it('cancels stale concurrent async navigation when preempted by a newer navigation', async () => {
    const nativeRouter = createMockNativeRouter()
    const page = createMockPage('pages/home/index', nativeRouter)
    const pages = [page]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(page, () => createRouter())
    const firstGate = createDeferred<boolean>()
    const secondGuard = vi.fn()
    const beforeEachSpy = vi.fn()
    const onErrorSpy = vi.fn()
    router.beforeEach(beforeEachSpy)
    router.onError(onErrorSpy)

    let leaveCalls = 0
    runInSetup(page, () => {
      onBeforeRouteLeave(async (to) => {
        leaveCalls += 1
        if (to?.path === 'pages/slow/index') {
          return firstGate.promise
        }
        return true
      })
      onBeforeRouteLeave(secondGuard)
    })

    const firstNav = router.push('/pages/slow/index')
    await Promise.resolve()
    expect(leaveCalls).toBe(1)

    // 导航 1 挂起期间发起导航 2，抢占并完成导航
    const secondResult = await router.push('/pages/fast/index')
    expect(secondResult).toBeUndefined()
    expect(router.currentRoute.path).toBe('pages/fast/index')
    expect(nativeRouter.navigateTo).toHaveBeenCalledTimes(1)
    expect(nativeRouter.navigateTo).toHaveBeenCalledWith(expect.objectContaining({
      url: '/pages/fast/index',
    }))

    // 导航 1 的过期异步守卫此时放行，结果必须按 cancelled 丢弃，且不触发后续守卫或原生跳转
    firstGate.resolve(true)
    const firstResult = await firstNav
    expect(isNavigationFailure(firstResult, NavigationFailureType.cancelled)).toBe(true)
    expect(secondGuard).toHaveBeenCalledTimes(1)
    expect(beforeEachSpy).toHaveBeenCalledTimes(1)
    expect(nativeRouter.navigateTo).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.path).toBe('pages/fast/index')
    expect(onErrorSpy).not.toHaveBeenCalled()
  })

  it('discards stale async guard rejection as cancelled when already preempted by a newer navigation', async () => {
    const nativeRouter = createMockNativeRouter()
    const pagePrev = createMockPage('pages/prev/index', nativeRouter)
    const pageCurr = createMockPage('pages/curr/index', nativeRouter)
    const pages = [pagePrev, pageCurr]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(pageCurr, () => createRouter())
    const backGate = createDeferred<boolean>()
    const onErrorSpy = vi.fn()
    router.onError(onErrorSpy)

    runInSetup(pageCurr, () => {
      onBeforeRouteLeave((_to, _from, ctx) => {
        if (ctx?.mode === 'back') {
          return backGate.promise
        }
        return true
      })
    })

    const backNav = router.back()
    await Promise.resolve()

    await expect(router.push('/pages/other/index')).resolves.toBeUndefined()
    backGate.reject(new Error('late-failure'))

    const backResult = await backNav
    expect(isNavigationFailure(backResult, NavigationFailureType.cancelled)).toBe(true)
    expect(nativeRouter.navigateBack).not.toHaveBeenCalled()
    expect(onErrorSpy).not.toHaveBeenCalled()
  })

  it('runs multiple component guards in registration order, short-circuits on abort, and skips mid-flight unmounted components', async () => {
    const nativeRouter = createMockNativeRouter()
    const page = createMockPage('pages/form/index', nativeRouter)
    const child1 = createMockChildComponent(page, nativeRouter)
    const child2 = createMockChildComponent(page, nativeRouter)
    const pages = [page]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(page, () => createRouter())
    const order: string[] = []
    let blockFirst = true

    const sharedGuard = vi.fn(() => {
      order.push('shared')
    })

    runInSetup(page, () => {
      onBeforeRouteLeave(() => {
        order.push('page')
        if (blockFirst) {
          return false
        }
      })
    })
    runInSetup(child1, () => {
      onBeforeRouteLeave(sharedGuard)
      onBeforeRouteLeave(async () => {
        order.push('child1:async')
        // 在异步守卫执行期间卸载 child2，验证后续不再执行僵尸回调
        callHookList(child2, 'onDetached')
        await Promise.resolve()
      })
    })
    runInSetup(child2, () => {
      onBeforeRouteLeave(sharedGuard)
      onBeforeRouteLeave(() => {
        order.push('child2:zombie')
      })
    })

    // 第一个守卫取消时立即短路，后续子组件守卫均不执行
    const aborted = await router.push('/pages/next/index')
    expect(isNavigationFailure(aborted, NavigationFailureType.aborted)).toBe(true)
    expect(order).toEqual(['page'])

    // 放行第一个守卫：sharedGuard 在 child1 执行，child2 在异步期间卸载后不再执行
    blockFirst = false
    order.length = 0
    await expect(router.push('/pages/next/index')).resolves.toBeUndefined()
    expect(order).toEqual(['page', 'shared', 'child1:async'])
    expect(sharedGuard).toHaveBeenCalledTimes(1)
  })

  it('warns in development mode and returns a harmless no-op unregister when called outside setup or without router', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // 1. 无 setup 上下文
    const stopLeave = onBeforeRouteLeave(() => false)
    const stopUpdate = onBeforeRouteUpdate(() => false)
    expect(typeof stopLeave).toBe('function')
    expect(typeof stopUpdate).toBe('function')
    expect(() => stopLeave()).not.toThrow()
    expect(() => stopUpdate()).not.toThrow()
    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(warnSpy.mock.calls[0]?.[0]).toContain('[wevu/router]')
    expect(warnSpy.mock.calls[0]?.[0]).toContain('onBeforeRouteLeave()')
    expect(warnSpy.mock.calls[1]?.[0]).toContain('onBeforeRouteUpdate()')

    // 2. 有 setup 上下文但无活跃 router
    warnSpy.mockClear()
    const page = createMockPage('pages/home/index', createMockNativeRouter())
    const stopNoRouter = runInSetup(page, () => onBeforeRouteLeave(() => false))
    expect(() => stopNoRouter()).not.toThrow()
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0]?.[0]).toContain('createRouter()')

    // 3. 生产态静默不告警
    warnSpy.mockClear()
    vi.stubEnv('NODE_ENV', 'production')
    const stopProd = onBeforeRouteLeave(() => false)
    expect(() => stopProd()).not.toThrow()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('does not trigger component leave/update guards during initial navigation', async () => {
    const nativeRouter = createMockNativeRouter()
    const page = createMockPage('pages/home/index', nativeRouter)
    const pages = [page]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(page, () => createRouter({
      routes: [{ name: 'home', path: '/pages/home/index' }],
    }))
    const leaveSpy = vi.fn(() => false)
    const updateSpy = vi.fn(() => false)

    runInSetup(page, () => {
      onBeforeRouteLeave(leaveSpy)
      onBeforeRouteUpdate(updateSpy)
    })

    const runner = getInitialNavigationRunner()
    expect(runner).toBeDefined()
    await expect(runner!(page, { from: 'boot' })).resolves.toBeUndefined()
    expect(leaveSpy).not.toHaveBeenCalled()
    expect(updateSpy).not.toHaveBeenCalled()
    expect(router.currentRoute.fullPath).toBe('/pages/home/index?from=boot')
  })

  it('integrates with real defineComponent page and component lifecycles (hide/show/detached/unmounted)', async () => {
    const nativeRouter = createMockNativeRouter()
    const definitions: Record<string, any>[] = []
    vi.stubGlobal('Component', (def: Record<string, any>) => {
      definitions.push(def)
    })

    const pageA: Record<string, any> = {
      route: 'pages/editor/index',
      options: {},
      setData: vi.fn(),
      router: nativeRouter,
    }
    const pageB: Record<string, any> = {
      route: 'pages/preview/index',
      options: {},
      setData: vi.fn(),
      router: nativeRouter,
    }
    const childA: Record<string, any> = {
      setData: vi.fn(),
      router: nativeRouter,
      selectOwnerComponent: () => pageA,
    }
    const pages = [pageA]
    ;(globalThis as any).getCurrentPages = vi.fn(() => pages)

    const router = runInSetup(pageA, () => createRouter())

    const pageLeave = vi.fn()
    const childLeave = vi.fn()
    const childUnmounted = vi.fn()

    defineComponent({
      __wevu_isPage: true,
      setup() {
        onBeforeRouteLeave(pageLeave)
      },
    } as any)
    defineComponent({
      setup() {
        onBeforeRouteLeave(childLeave)
        onUnmounted(childUnmounted)
      },
    })

    const [pageDef, childDef] = definitions
    pageDef.onLoad.call(pageA, {})
    childDef.lifetimes.attached.call(childA)

    await router.push('/pages/preview/index')
    expect(pageLeave).toHaveBeenCalledTimes(1)
    expect(childLeave).toHaveBeenCalledTimes(1)

    // 页面压栈隐藏：触发 page.onHide 与 child.pageLifetimes.hide
    pageDef.onHide.call(pageA)
    childDef.pageLifetimes.hide.call(childA)
    pages.push(pageB)

    await router.push('/pages/share/index')
    expect(pageLeave).toHaveBeenCalledTimes(1)
    expect(childLeave).toHaveBeenCalledTimes(1)

    // 返回 pageA：page.onShow 与 child.pageLifetimes.show 重新激活
    pages.pop()
    pageDef.onShow.call(pageA)
    childDef.pageLifetimes.show.call(childA)

    await router.push('/pages/other/index')
    expect(pageLeave).toHaveBeenCalledTimes(2)
    expect(childLeave).toHaveBeenCalledTimes(2)

    // 子组件 detached 触发 onUnmounted 并注销其守卫，页面守卫仍保留
    childDef.lifetimes.detached.call(childA)
    expect(childUnmounted).toHaveBeenCalledTimes(1)
    await router.push('/pages/another/index')
    expect(pageLeave).toHaveBeenCalledTimes(3)
    expect(childLeave).toHaveBeenCalledTimes(2)

    // 页面卸载后页面守卫彻底清理
    pageDef.onUnload.call(pageA)
    await router.push('/pages/final/index')
    expect(pageLeave).toHaveBeenCalledTimes(3)
  })
})
