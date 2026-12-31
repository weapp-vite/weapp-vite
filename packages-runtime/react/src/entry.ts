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
import { createReactAppRoot, createReactMiniProgramRoot } from './renderer'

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
      mounted.entry.emit('load', params)
    },
    onReady() {
      pages.get(this)?.entry.emit('ready', undefined)
    },
    onShow() {
      pages.get(this)?.entry.emit('show', undefined)
    },
    onHide() {
      pages.get(this)?.entry.emit('hide', undefined)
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
      pages.get(this)?.entry.emit('pullDownRefresh', undefined)
    },
    onReachBottom() {
      pages.get(this)?.entry.emit('reachBottom', undefined)
    },
  })
}

/** 供编译器生成的 App 入口调用；组件只运行应用级 hooks，渲染结果不会显示，也不会包裹页面。 */
export function registerReactApp(component: ComponentType) {
  const mounted: MountedEntry = { entry: createReactEntry('app'), root: createReactAppRoot() }
  App({
    onLaunch(options) {
      render(mounted, component)
      mounted.entry.emit('launch', options)
    },
    onShow(options) {
      mounted.entry.emit('show', options)
    },
    onHide() {
      mounted.entry.emit('hide', undefined)
    },
  })
}
