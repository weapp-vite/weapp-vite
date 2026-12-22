import { createReactMiniProgramRoot } from '@weapp-vite/react'
import { createElement } from 'react'
import { ReactStaticPage } from './view'

const roots = new WeakMap<object, ReturnType<typeof createReactMiniProgramRoot>>()

Page({
  data: {
    slots: {},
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
  onLoad() {
    const root = createReactMiniProgramRoot({
      setData: (payload, callback) => this.setData(payload, callback),
    }, { renderMode: 'static-bindings' })
    roots.set(this, root)
    root.render(createElement(ReactStaticPage))
  },
  onUnload() {
    roots.get(this)?.unmount()
    roots.delete(this)
  },
})
