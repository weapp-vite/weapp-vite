import type { ReactMiniProgramRoot } from '@weapp-vite/react'
import { createReactMiniProgramRoot } from '@weapp-vite/react'
import { createElement } from 'react'
import { CounterPage } from './view'

const roots = new WeakMap<object, ReactMiniProgramRoot>()

Page({
  data: { slots: {} },
  onLoad() {
    const root = createReactMiniProgramRoot(this, { renderMode: 'static-bindings' })
    roots.set(this, root)
    root.render(createElement(CounterPage))
  },
  __weapp_vite_react_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event)
  },
  __weapp_vite_react_capture_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event, 'capture')
  },
  __weapp_vite_react_bubble_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event, 'bubble')
  },
  onUnload() {
    roots.get(this)?.unmount()
    roots.delete(this)
  },
})
