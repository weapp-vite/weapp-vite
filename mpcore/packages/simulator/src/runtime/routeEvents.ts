import type { HeadlessWxBeforePageUnloadEvent, HeadlessWxRouteDoneEvent, HeadlessWxRouteEvent } from '../host/wx/api'
import type { HeadlessWxNavigateToOption } from '../host/wx/core'
import type { NavigationEventChannel } from './navigationEventChannel'
import type { HeadlessPageInstance } from './pageInstance'
import { createHeadlessUniEventBus } from '../host/wx/eventBus'
import { createNavigationEventChannel } from './navigationEventChannel'

interface RouteEventMap {
  beforeAppRoute: HeadlessWxRouteEvent
  beforePageUnload: HeadlessWxBeforePageUnloadEvent
  appRoute: HeadlessWxRouteEvent
  appRouteDone: HeadlessWxRouteDoneEvent
}

interface PageRouteState {
  webviewId: number
  ready: boolean
  event: HeadlessWxRouteEvent
  committed: boolean
  completed: boolean
  canceled?: Error
  settle?: (error?: Error) => void
}

/** 两种模拟器共用路由身份与监听状态，完成事件由页面就绪和宿主提交驱动。 */
export class HeadlessRouteEvents {
  private readonly bus = createHeadlessUniEventBus()
  private readonly pages = new WeakMap<HeadlessPageInstance, PageRouteState>()
  // 返回已有页面会替换路由记录，但其来源通道仍属于同一页面实例。
  private readonly openers = new WeakMap<HeadlessPageInstance, NavigationEventChannel>()
  private nextRouteId = 0
  private nextWebviewId = 0
  private activeEvent: HeadlessWxRouteEvent | undefined
  private activeState: PageRouteState | undefined

  constructor(
    private readonly requestRender: (callback: () => void) => void,
    private readonly isCurrentPage: (page: HeadlessPageInstance) => boolean,
  ) {}

  on<K extends keyof RouteEventMap>(name: K, listener: (event: RouteEventMap[K]) => void) {
    this.bus.$on(name, listener)
  }

  off<K extends keyof RouteEventMap>(name: K, listener?: (event: RouteEventMap[K]) => void) {
    this.bus.$off(name, listener)
  }

  begin(
    path: string,
    query: Record<string, string>,
    openType: HeadlessWxRouteEvent['openType'],
    renderer: unknown,
    page?: HeadlessPageInstance,
  ): HeadlessWxRouteEvent {
    this.cancel(this.activeState, new Error('navigateTo:fail navigation was superseded'))
    const previous = page ? this.pages.get(page)! : undefined
    const event: HeadlessWxRouteEvent = {
      path,
      query: { ...query },
      openType: this.nextRouteId === 0 ? 'appLaunch' : openType,
      renderer: previous?.event.renderer ?? (renderer === 'skyline' || renderer === 'xr-frame' ? renderer : 'webview'),
      routeEventId: String(++this.nextRouteId),
      webviewId: previous?.webviewId ?? ++this.nextWebviewId,
      timeStamp: Date.now(),
    }
    this.activeEvent = event
    this.bus.$emit('beforeAppRoute', event)
    return event
  }

  attach(page: HeadlessPageInstance, event: HeadlessWxRouteEvent) {
    const state = this.pages.get(page)
    const next: PageRouteState = { webviewId: event.webviewId, ready: state?.ready ?? false, event, committed: false, completed: false }
    this.pages.set(page, next)
    if (this.activeEvent === event) {
      this.activeState = next
    }
    else {
      next.canceled = new Error('navigateTo:fail navigation was superseded')
    }
  }

  bindOpener(page: HeadlessPageInstance, opener = createNavigationEventChannel()) {
    this.openers.set(page, opener)
    page.getOpenerEventChannel = () => opener.eventChannel
    return this.pages.get(page)
  }

  /** 原生 navigateTo 的回调属于本次路由记录，不能以当前页面或提交栈代替完成。 */
  navigateTo(operation: (bindPage: (page: HeadlessPageInstance) => void) => void, option: HeadlessWxNavigateToOption) {
    const opener = createNavigationEventChannel(option.events)
    const settle = (error?: Error) => {
      try {
        if (error) {
          opener.close()
          option.fail?.(error)
        }
        else {
          option.success?.({ errMsg: 'navigateTo:ok', eventChannel: opener.eventChannel })
        }
      }
      finally {
        option.complete?.()
      }
    }
    let state: PageRouteState | undefined
    try {
      operation((page) => {
        state = this.bindOpener(page, opener)
      })
    }
    catch (error) {
      settle(error as Error)
      return
    }
    if (!state || state.canceled) {
      settle(state?.canceled ?? new Error('navigateTo:fail target page was unloaded'))
    }
    else if (state.completed) {
      settle()
    }
    else {
      state.settle = settle
    }
  }

  commit(page: HeadlessPageInstance, event: HeadlessWxRouteEvent) {
    const state = this.pages.get(page)
    if (!state || state.event !== event || this.activeEvent !== event || !this.isCurrentPage(page)) {
      return
    }
    state.committed = true
    this.bus.$emit('appRoute', event)
    if (state.ready) {
      this.complete(page, state)
    }
  }

  ready(page: HeadlessPageInstance) {
    const state = this.pages.get(page)
    if (!state) {
      return
    }
    state.ready = true
    if (state.committed) {
      this.complete(page, state)
    }
  }

  private complete(page: HeadlessPageInstance, state: PageRouteState) {
    this.requestRender(() => {
      if (state.completed || state.canceled || this.pages.get(page) !== state || this.activeEvent !== state.event || !this.isCurrentPage(page)) {
        return
      }
      state.completed = true
      const settle = state.settle
      state.settle = undefined
      try {
        const event = state.event
        this.bus.$emit('appRouteDone', {
          path: event.path,
          query: { ...event.query },
          openType: event.openType,
          webviewId: event.webviewId,
          routeEventId: event.routeEventId,
          timeStamp: event.timeStamp,
        } satisfies HeadlessWxRouteDoneEvent)
      }
      finally {
        settle?.()
      }
    })
  }

  private cancel(state: PageRouteState | undefined, error: Error) {
    if (!state || state.completed || state.canceled) {
      return
    }
    state.canceled = error
    const settle = state.settle
    state.settle = undefined
    settle?.(error)
  }

  beforeUnload(page: HeadlessPageInstance, event?: HeadlessWxRouteEvent) {
    const state = this.pages.get(page)
    if (event && state) {
      this.bus.$emit('beforePageUnload', {
        ...event,
        path: page.route,
        query: { ...page.options },
        renderer: state.event.renderer,
        webviewId: state.webviewId,
        page,
      } satisfies HeadlessWxBeforePageUnloadEvent)
    }
    this.cancel(state, new Error('navigateTo:fail target page was unloaded'))
    this.pages.delete(page)
  }

  unloaded(page: HeadlessPageInstance) {
    this.openers.get(page)?.close()
    this.openers.delete(page)
  }

  finishSwitchTab(
    event: HeadlessWxRouteEvent,
    removed: HeadlessPageInstance[],
    showTab: () => HeadlessPageInstance,
    unload: (page: HeadlessPageInstance) => void,
  ) {
    // 此时非 tab 页已离栈。显示目标或卸载旧页抛错时，不再执行后续生命周期，但要关闭所有已移除页的通道。
    const afterRemoval = <T>(operation: () => T) => {
      try {
        return operation()
      }
      catch (error) {
        for (const page of removed) {
          this.unloaded(page)
        }
        throw error
      }
    }
    const target = afterRemoval(showTab)
    return () => {
      afterRemoval(() => {
        for (const page of removed) {
          unload(page)
          this.unloaded(page)
        }
      })
      this.commit(target, event)
    }
  }

  close() {
    this.cancel(this.activeState, new Error('navigateTo:fail runtime session closed'))
    this.activeState = undefined
    this.activeEvent = undefined
    this.bus.$off()
  }
}
