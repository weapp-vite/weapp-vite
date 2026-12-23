import {
  WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME,
  WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME,
  WEAPP_REACT_EVENT_METHOD_NAME,
} from '@weapp-core/constants'
import { Component, ComponentSpace, EmptyBackendContext } from 'glass-easel'
import { wxml } from 'glass-easel-template-compiler'
import { expect, it } from 'vitest'
import { compileStaticReactPage } from './index'

it('keeps descendant capture-only and direct taps reachable at the same native bridge', () => {
  const { template } = compileStaticReactPage(`
    import { createNativeComponent } from '@weapp-vite/react'
    const Card = createNativeComponent('native-card')
    export function Page({ tap }) {
      return <view>
        <Card id="capture" onTapCapture={tap} />
        <Card id="paired" onTapCapture={tap} onTap={tap} />
        <Card id="bubble" onTap={tap} />
        <view onTap={tap} onTapCapture={tap} id="builtin"><button id="child" /></view>
        <view id="capture-parent" onTap={tap}><Card id="capture-only-parent" onTapCapture={tap} /></view>
      </view>
    }
  `, 'interop.tsx')
  const space = new ComponentSpace()
  const card = space.define('card').definition({ template: wxml('<button id="emitter" />') }).registerComponent()
  const calls: string[] = []
  const page = space.define('page').usingComponents({ 'native-card': card.general() }).definition({
    template: wxml(template),
    methods: {
      [WEAPP_REACT_EVENT_METHOD_NAME](event: { currentTarget: { id: string }, detail: string }) {
        calls.push(`${event.currentTarget.id}:${event.detail}`)
      },
      [WEAPP_REACT_CAPTURE_EVENT_METHOD_NAME](event: { currentTarget: { id: string }, detail: string }) {
        calls.push(`capture:${event.currentTarget.id}:${event.detail}`)
      },
      [WEAPP_REACT_BUBBLE_EVENT_METHOD_NAME](event: { currentTarget: { id: string }, detail: string }) {
        calls.push(`bubble:${event.currentTarget.id}:${event.detail}`)
      },
    },
  }).registerComponent()
  const root = Component.createWithContext('page', page, new EmptyBackendContext()).getShadowRoot()!
  const capture = root.getElementById('capture')!.asGeneralComponent()!
  const paired = root.getElementById('paired')!.asGeneralComponent()!
  const bubble = root.getElementById('bubble')!.asGeneralComponent()!
  const captureOnlyParent = root.getElementById('capture-only-parent')!.asGeneralComponent()!
  const parentEmitter = captureOnlyParent.getShadowRoot()!.getElementById('emitter')!
  const captureOnly = { bubbles: false, capturePhase: true, composed: true }
  const physical = { ...captureOnly, bubbles: true }

  paired.getShadowRoot()!.getElementById('emitter')!.triggerEvent('tap', 'same', captureOnly)
  expect(calls).toEqual(['capture:paired:same'])
  paired.triggerEvent('tap', 'same')
  expect(calls).toEqual(['capture:paired:same', 'bubble:paired:same'])

  capture.getShadowRoot()!.getElementById('emitter')!.triggerEvent('tap', 'capture', captureOnly)
  bubble.getShadowRoot()!.getElementById('emitter')!.triggerEvent('tap', 'bubble', physical)
  root.getElementById('child')!.triggerEvent('tap', 'builtin', physical)
  expect(calls.slice(2)).toEqual([
    'capture:capture:capture',
    'bubble:bubble:bubble',
    'capture:builtin:builtin',
    'bubble:builtin:builtin',
  ])

  parentEmitter.triggerEvent('tap', 'nested', physical)
  expect(calls.slice(6)).toEqual(['capture:capture-only-parent:nested', 'bubble:capture-parent:nested'])
})
