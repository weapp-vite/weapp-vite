import type { ReactMiniProgramRoot } from '@weapp-vite/react'
import { createReactMiniProgramRoot } from '@weapp-vite/react'
import { createElement } from 'react'
import { KeyedOrderPage } from './view'

const roots = new WeakMap<object, ReactMiniProgramRoot>()

Page({
  data: { root: { cn: [] } },
  onLoad() {
    const root = createReactMiniProgramRoot(this, { renderMode: 'tree' })
    roots.set(this, root)
    root.render(createElement(KeyedOrderPage))
  },
  __weapp_vite_react_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event)
  },
  onUnload() {
    roots.get(this)?.unmount()
    roots.delete(this)
  },
})
