import type { ComponentType } from 'react'
import type { HostRenderMode } from './hostTree'
import type { LifecycleName, LifecyclePayload, OnDemandPageEvent, PageParams, ReactEntry } from './lifecycle'
import type { ReactMiniProgramRoot } from './renderer'
import type { MiniProgramEventLike } from './types'
import {
  WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME,
  WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME,
  WEAPP_REACT_EVENT_METHOD_NAME,
  WEAPP_REACT_ROOT_DATA_KEY,
  WEAPP_REACT_SLOTS_DATA_KEY,
} from '@weapp-core/constants'
import { createElement } from 'react'
import { createReactEntry, ReactEntryContext } from './lifecycle'
import { createReactAppRoot, createReactMiniProgramRoot, flushSyncUpdates } from './renderer'

interface MountedEntry {
  entry: ReactEntry
  root: ReactMiniProgramRoot
}

interface NativePage {
  __webviewId__?: number
  route: string
  setData: (payload: Record<string, unknown>, callback?: () => void) => void
}

function render({ entry, root }: MountedEntry, component: ComponentType) {
  root.render(createElement(ReactEntryContext, { value: entry }, createElement(component)))
}

/** 原生事件可能连续同步触发，每次派发后立即提交更新，下一个事件才能读到最新状态。 */
function emit<Name extends LifecycleName>(mounted: MountedEntry | undefined, name: Name, payload: LifecyclePayload<Name>) {
  return flushSyncUpdates(() => mounted?.entry.emit(name, payload))
}

/**
 * 供编译器生成的页面入口调用。
 *
 * `renderMode` 必须与编译器输出的模板一致；`events` 是页面用到的按需事件，省略时全部不启用。
 */
export function registerReactPage(
  component: ComponentType,
  options: { events?: readonly OnDemandPageEvent[], renderMode: HostRenderMode },
) {
  const { events = [], renderMode } = options
  const pages = new WeakMap<object, MountedEntry>()
  const onDemandHandlers = {
    onPageScroll(this: NativePage, scroll: LifecyclePayload<'pageScroll'>) {
      emit(pages.get(this), 'pageScroll', scroll)
    },
    onShareAppMessage(this: NativePage, share: LifecyclePayload<'shareAppMessage'>) {
      return emit(pages.get(this), 'shareAppMessage', share)
    },
    onShareTimeline(this: NativePage) {
      return emit(pages.get(this), 'shareTimeline', undefined)
    },
  }
  const enabledHandlers: Partial<typeof onDemandHandlers> = {}
  for (const event of events) {
    Object.assign(enabledHandlers, { [event]: onDemandHandlers[event] })
  }
  Page({
    ...enabledHandlers,
    data: renderMode === 'static-bindings'
      ? { [WEAPP_REACT_SLOTS_DATA_KEY]: {} }
      : { [WEAPP_REACT_ROOT_DATA_KEY]: { cn: [] } },
    [WEAPP_REACT_EVENT_METHOD_NAME](this: NativePage, event: MiniProgramEventLike) {
      pages.get(this)?.root.dispatchEvent(event)
    },
    [WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME](this: NativePage, event: MiniProgramEventLike) {
      pages.get(this)?.root.dispatchEvent(event, 'capture')
    },
    [WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME](this: NativePage, event: MiniProgramEventLike) {
      pages.get(this)?.root.dispatchEvent(event, 'bubble')
    },
    onLoad(this: NativePage, params: PageParams) {
      const mounted: MountedEntry = {
        entry: createReactEntry('page', { events, router: { params, path: `/${this.route}` } }),
        root: createReactMiniProgramRoot({
          __webviewId__: this.__webviewId__,
          setData: (payload, callback) => this.setData(payload, callback),
        }, { renderMode }),
      }
      pages.set(this, mounted)
      render(mounted, component)
      emit(mounted, 'load', params)
    },
    onReady() {
      emit(pages.get(this), 'ready', undefined)
    },
    onShow() {
      emit(pages.get(this), 'show', undefined)
    },
    onHide() {
      emit(pages.get(this), 'hide', undefined)
    },
    onUnload() {
      const mounted = pages.get(this)
      pages.delete(this)
      try {
        mounted?.entry.emit('unload', undefined)
      }
      finally {
        mounted?.root.unmount()
      }
    },
    onPullDownRefresh() {
      emit(pages.get(this), 'pullDownRefresh', undefined)
    },
    onReachBottom() {
      emit(pages.get(this), 'reachBottom', undefined)
    },
  })
}

/** 供编译器生成的 App 入口调用；组件只运行应用级 hooks，渲染结果不会显示，也不会包裹页面。 */
export function registerReactApp(component: ComponentType) {
  const mounted: MountedEntry = { entry: createReactEntry('app'), root: createReactAppRoot() }
  App({
    onLaunch(options) {
      render(mounted, component)
      emit(mounted, 'launch', options)
    },
    onShow(options) {
      emit(mounted, 'show', options)
    },
    onHide() {
      emit(mounted, 'hide', undefined)
    },
  })
}
