import { createReactMiniProgramRoot } from '@weapp-vite/react'
import { createElement } from 'react'
import { EventProbe } from './view'

const roots = new WeakMap<object, ReturnType<typeof createReactMiniProgramRoot>>()
Page({
  onLoad() {
    const root = createReactMiniProgramRoot(this, { renderMode: 'static-bindings' })
    roots.set(this, root)
    root.render(createElement(EventProbe))
  },
  __weapp_vite_react_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event)
  },
  onUnload() {
    roots.get(this)?.unmount()
    roots.delete(this)
  },
})
