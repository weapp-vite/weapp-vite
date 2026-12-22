import type { ReactMiniProgramRoot } from '@weapp-vite/react'
import { createReactMiniProgramRoot } from '@weapp-vite/react'
import { createElement } from 'react'
import { TapPhasePage } from './view'

const roots = new WeakMap<object, ReactMiniProgramRoot>()

Page({
  data: { root: { cn: [] } },
  onLoad() {
    const root = createReactMiniProgramRoot(this, { renderMode: 'static-bindings' })
    roots.set(this, root)
    root.render(createElement(TapPhasePage))
  },
  __weapp_vite_react_event(event: WechatMiniprogram.BaseEvent) {
    roots.get(this)?.dispatchEvent(event)
  },
  emitNative(method: 'emitCaptureOnlyTap' | 'emitDirect') {
    const card = this.selectComponent('#paired') as { [key: string]: (() => void) | undefined } | null
    const emit = card?.[method]
    if (!emit) {
      throw new Error(`Missing native event method ${nativeMethod}`)
    }
    emit.call(card)
  },
  onUnload() {
    roots.get(this)?.unmount()
    roots.delete(this)
  },
})
