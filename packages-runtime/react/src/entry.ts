import type { ComponentType } from 'react'
import type { HostRenderMode } from './hostTree'
import type { PageParams, ReactEntry } from './lifecycle'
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

type EmitEntryEvent = (mounted: MountedEntry | undefined, ...event: Parameters<ReactEntry['emit']>) => void

interface NativePage {
  __webviewId__?: number
  route: string
  setData: (payload: Record<string, unknown>, callback?: () => void) => void
}

function render({ entry, root }: MountedEntry, component: ComponentType) {
  root.render(createElement(ReactEntryContext, { value: entry }, createElement(component)))
}

/** 原生事件可能连续同步触发，每次派发后立即提交更新，下一个事件才能读到最新状态。 */
const emit: EmitEntryEvent = (mounted, name, payload) => {
  flushSyncUpdates(() => mounted?.entry.emit(name, payload))
}

/** 供编译器生成的页面入口调用；`renderMode` 必须与编译器输出的模板一致。 */
export function registerReactPage(component: ComponentType, options: { renderMode: HostRenderMode }) {
  const { renderMode } = options
  const pages = new WeakMap<object, MountedEntry>()
  Page({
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
        entry: createReactEntry('page', { params, path: `/${this.route}` }),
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
