import type { TemplateRefValue } from '@/runtime/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from '@/index'
import { ref } from '@/reactivity'
import { getCurrentPageStackSnapshot, getNavigationBarMetrics, useAsyncPullDownRefresh, useBoundingClientRect, useElementIntersectionObserver, useNavigationBarMetrics, usePageStack } from '@/runtime'
import { setCurrentInstance, setCurrentSetupContext } from '@/runtime/hooks'
import { callHookList } from '@/runtime/hooks/base'
import { updateTemplateRefs } from '@/runtime/templateRefs'
import { useTemplateRef } from '@/runtime/vueCompat'

type QueryResolver = (selector: string, multiple: boolean) => any

function flushAsyncHooks() {
  return new Promise<void>(resolve => setTimeout(resolve, 0))
}

function createSelectorQueryFactory(resolver: QueryResolver) {
  return () => {
    const queue: Array<{ selector: string, multiple: boolean }> = []
    const nodesRef = {
      boundingClientRect: () => nodesRef,
      fields: () => nodesRef,
      scrollOffset: () => nodesRef,
    }
    return {
      select(selector: string) {
        queue.push({ selector, multiple: false })
        return nodesRef
      },
      selectAll(selector: string) {
        queue.push({ selector, multiple: true })
        return nodesRef
      },
      exec(cb: (res: any[]) => void) {
        cb(queue.map(item => resolver(item.selector, item.multiple)))
      },
    }
  }
}

afterEach(() => {
  setCurrentInstance(undefined)
  setCurrentSetupContext(undefined)
  delete (globalThis as any).getCurrentPages
  delete (globalThis as any).wx
})

describe('runtime host composables', () => {
  it('queries bounding rect with the current native instance', async () => {
    const instance = {
      createSelectorQuery: createSelectorQueryFactory((selector, multiple) => {
        expect(selector).toBe('.card')
        expect(multiple).toBe(false)
        return { height: 56, width: 128 }
      }),
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    const getRect = useBoundingClientRect()
    await expect(getRect('.card')).resolves.toEqual({ height: 56, width: 128 })
  })

  it('observes element visibility and disconnects with lifecycles', () => {
    const observeResult = { intersectionRatio: 1 }
    const disconnect = vi.fn()
    const observe = vi.fn((_selector: string, callback: (result: unknown) => void) => {
      callback(observeResult)
    })
    const relativeToViewport = vi.fn(() => ({
      disconnect,
      observe,
      relativeToViewport,
    }))
    const instance = {
      createIntersectionObserver: vi.fn(() => ({
        disconnect,
        observe,
        relativeToViewport,
      })),
    } as any
    const seen: unknown[] = []

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    const controller = useElementIntersectionObserver({
      observerOptions: { thresholds: [0.5] },
      selector: '#goods-card',
      onObserve: result => seen.push(result),
    })

    callHookList(instance, 'onReady')

    expect(instance.createIntersectionObserver).toHaveBeenCalledWith({ thresholds: [0.5] })
    expect(relativeToViewport).toHaveBeenCalled()
    expect(observe).toHaveBeenCalledWith('#goods-card', expect.any(Function))
    expect(controller.observer).toBeTruthy()
    expect(seen).toEqual([observeResult])

    callHookList(instance, 'onUnload')
    expect(disconnect).toHaveBeenCalled()
    expect(controller.observer).toBeNull()
  })

  it('observes a template ref selector with the intersection observer helper', () => {
    const disconnect = vi.fn()
    const observe = vi.fn()
    const relativeToViewport = vi.fn(() => ({
      disconnect,
      observe,
      relativeToViewport,
    }))
    const instance = {
      createIntersectionObserver: vi.fn(() => ({
        disconnect,
        observe,
        relativeToViewport,
      })),
      __wevuReadyCalled: true,
      __wevu: { state: {}, proxy: {} },
      createSelectorQuery: createSelectorQueryFactory(selector => (
        selector === '.sentinel' ? { id: 'sentinel-node' } : null
      )),
      __wevuTemplateRefs: [
        { selector: '.sentinel', inFor: false, name: 'sentinel' },
      ],
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    const sentinelRef = useTemplateRef<TemplateRefValue>('sentinel')
    updateTemplateRefs(instance)

    const controller = useElementIntersectionObserver({
      selector: () => sentinelRef.value?.selector ?? null,
      onObserve: vi.fn(),
    })

    callHookList(instance, 'onReady')

    expect(sentinelRef.value?.selector).toBe('.sentinel')
    expect(instance.createIntersectionObserver).toHaveBeenCalled()
    expect(observe).toHaveBeenCalledWith('.sentinel', expect.any(Function))
    expect(controller.observer).toBeTruthy()
  })

  it('tracks current page stack through setup helpers', () => {
    ;(globalThis as any).wx = {}
    ;(globalThis as any).getCurrentPages = () => [
      { route: 'pages/home/home' },
      { route: '/pages/goods/details/index?id=1' },
    ]
    const instance = {} as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    const snapshot = getCurrentPageStackSnapshot()
    expect(snapshot).toEqual({
      canGoBack: true,
      currentRoute: 'pages/goods/details/index',
      stackLength: 2,
    })

    const pageStack = usePageStack({ autoRefresh: false })
    expect(pageStack.currentRoute.value).toBe('pages/goods/details/index')
    expect(pageStack.stackLength.value).toBe(2)
    expect(pageStack.canGoBack.value).toBe(true)
  })

  it('computes custom navigation metrics from host APIs', () => {
    ;(globalThis as any).wx = {
      getMenuButtonBoundingClientRect: () => ({ height: 32, top: 28 }),
      getSystemInfoSync: () => ({ statusBarHeight: 20 }),
    }
    const instance = {} as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    expect(getNavigationBarMetrics()).toEqual({
      navigationBarHeight: 48,
      navigationHeight: 68,
      statusBarHeight: 20,
    })

    const metrics = useNavigationBarMetrics({ autoRefresh: false })
    expect(metrics.statusBarHeight.value).toBe(20)
    expect(metrics.navigationBarHeight.value).toBe(48)
    expect(metrics.navigationHeight.value).toBe(68)

    ;(globalThis as any).wx.getMenuButtonBoundingClientRect = () => ({ height: 30, top: 24 })
    metrics.refresh()
    expect(metrics.navigationBarHeight.value).toBe(38)
    expect(metrics.navigationHeight.value).toBe(58)
  })

  it('skips disabled element observers', () => {
    const enabled = ref(false)
    const instance = {
      createIntersectionObserver: vi.fn(),
    } as any

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    const controller = useElementIntersectionObserver({
      enabled,
      selector: '#disabled',
    })

    callHookList(instance, 'onReady')
    expect(instance.createIntersectionObserver).not.toHaveBeenCalled()
    expect(controller.observer).toBeNull()
  })

  it('stops pull-down refresh after async refresh callbacks', async () => {
    const instance = {} as any
    const refresh = vi.fn(async () => {})
    const stopPullDownRefresh = vi.fn(async () => {})

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    useAsyncPullDownRefresh(refresh, { stopPullDownRefresh })
    callHookList(instance, 'onPullDownRefresh')

    await flushAsyncHooks()

    expect(refresh).toHaveBeenCalledOnce()
    expect(stopPullDownRefresh).toHaveBeenCalledOnce()
  })

  describe('programmatic pull-down refresh', () => {
    const start = vi.fn()
    const host = { startPullDownRefresh: start }
    const unloadPages: (() => void)[] = []

    beforeEach(() => {
      vi.useFakeTimers()
      vi.stubGlobal('wx', host)
    })

    function mountPage() {
      const refresh = vi.fn()
      const stop = vi.fn()
      const register = vi.fn()
      vi.stubGlobal('Component', register)
      defineComponent({
        features: { enableOnPullDownRefresh: true },
        setup() {
          useAsyncPullDownRefresh(refresh, { stopPullDownRefresh: stop })
        },
      })
      const page = register.mock.calls[0]![0]
      const instance = {}
      page.lifetimes.attached.call(instance)
      page.onShow.call(instance)
      unloadPages.push(() => page.onUnload.call(instance))
      return {
        refresh,
        stop,
        pull: () => page.methods.onPullDownRefresh.call(instance),
        hide: () => page.onHide.call(instance),
        show: () => page.onShow.call(instance),
      }
    }

    afterEach(() => {
      unloadPages.splice(0).reverse().forEach(unload => unload())
      vi.useRealTimers()
      vi.unstubAllGlobals()
      start.mockReset()
    })

    it.each(['sync', 'microtask', 'next task', 'delayed', 'silent'] as const)('refreshes and stops once for a %s host', async (mode) => {
      const page = mountPage()
      const result = {}
      const options = { success: vi.fn() }
      start.mockImplementationOnce(() => {
        if (mode === 'sync') {
          page.pull()
        }
        else if (mode === 'microtask') {
          void Promise.resolve().then(page.pull)
        }
        else if (mode !== 'silent') {
          setTimeout(page.pull, mode === 'delayed' ? 20 : 0)
        }
        return result
      })

      expect(host.startPullDownRefresh(options)).toBe(result)
      expect(start).toHaveBeenCalledWith(options)
      expect(start.mock.contexts[0]).toBe(host)
      await vi.runAllTimersAsync()
      expect(page.refresh).toHaveBeenCalledOnce()
      expect(page.stop).toHaveBeenCalledOnce()

      page.pull()
      await vi.runAllTimersAsync()
      expect(page.refresh).toHaveBeenCalledTimes(2)
      expect(page.stop).toHaveBeenCalledTimes(2)
    })

    it('keeps the active page fallback when another page receives a refresh', async () => {
      const previous = mountPage()
      previous.hide()
      const active = mountPage()
      start.mockImplementationOnce(previous.pull)
      host.startPullDownRefresh()
      await vi.runAllTimersAsync()
      expect(previous.refresh).toHaveBeenCalledOnce()
      expect(active.refresh).toHaveBeenCalledOnce()
      expect(active.stop).toHaveBeenCalledOnce()
    })

    it('cancels pending refreshes on hide even when the same page is shown again', async () => {
      const page = mountPage()
      host.startPullDownRefresh()
      page.hide()
      page.show()
      await vi.runAllTimersAsync()
      expect(page.refresh).not.toHaveBeenCalled()
      host.startPullDownRefresh()
      await vi.runAllTimersAsync()
      expect(page.refresh).toHaveBeenCalledOnce()
    })

    it('matches one event to only one of two pending requests', async () => {
      const page = mountPage()
      host.startPullDownRefresh()
      host.startPullDownRefresh()
      page.pull()
      await vi.runAllTimersAsync()
      expect(page.refresh).toHaveBeenCalledTimes(2)
      expect(page.stop).toHaveBeenCalledTimes(2)
    })

    it('waits for a pending host promise and preserves its identity', async () => {
      const page = mountPage()
      const result = new Promise<void>(resolve => setTimeout(resolve, 500))
      start.mockReturnValueOnce(result)
      expect(host.startPullDownRefresh()).toBe(result)
      void result.then(page.pull)
      await vi.runAllTimersAsync()
      expect(page.refresh).toHaveBeenCalledOnce()
      expect(page.stop).toHaveBeenCalledOnce()
    })

    it('does not synthesize events after a throw or a rejection', async () => {
      const page = mountPage()
      const error = new Error('failed to start')
      start.mockImplementationOnce(() => {
        throw error
      }).mockRejectedValueOnce(error)
      expect(() => host.startPullDownRefresh()).toThrow(error)
      await expect(host.startPullDownRefresh()).rejects.toBe(error)
      await vi.runAllTimersAsync()
      expect(page.refresh).not.toHaveBeenCalled()
      expect(page.stop).not.toHaveBeenCalled()
    })
  })

  it('reports pull-down refresh errors and still stops refresh state', async () => {
    const instance = {} as any
    const error = new Error('refresh failed')
    const onError = vi.fn()
    const stopPullDownRefresh = vi.fn()

    setCurrentInstance(instance)
    setCurrentSetupContext({ instance })

    useAsyncPullDownRefresh(() => {
      throw error
    }, {
      onError,
      stopPullDownRefresh,
    })
    callHookList(instance, 'onPullDownRefresh')

    await flushAsyncHooks()

    expect(onError).toHaveBeenCalledWith(error)
    expect(stopPullDownRefresh).toHaveBeenCalledOnce()
  })
})
