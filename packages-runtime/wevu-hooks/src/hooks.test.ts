import { api } from '@weapp-core/api'
import { mountComposable } from '@wevu/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope } from 'wevu'
import { useNetworkStatus, usePageVisibility, useWindowSize } from './index'

function channel<T>() {
  const listeners = new Set<(value: T) => void>()
  return {
    on: (listen: (value: T) => void) => listeners.add(listen),
    off: (listen: (value: T) => void) => listeners.delete(listen),
    emit: (value: T) => listeners.forEach(listener => listener(value)),
    get listeners() { return [...listeners] },
  }
}

function networkHost(platform: 'wx' | 'my' = 'wx') {
  const change = channel<{ networkType: string, isConnected: boolean }>()
  let resolve!: (result: { networkType: string, networkAvailable?: boolean }) => void
  vi.stubGlobal(platform, {
    getNetworkType({ success }: { success: typeof resolve }) { resolve = success },
    onNetworkStatusChange: change.on,
    offNetworkStatusChange: change.off,
  })
  return { change, resolve: (networkType: string, networkAvailable?: boolean) => resolve({ networkType, networkAvailable }) }
}

afterEach(() => {
  api.setAdapter(undefined)
  vi.unstubAllGlobals()
})

describe('@wevu/hooks', () => {
  it('updates visibility as Wevu shows and hides the owner', async () => {
    const wrapper = mountComposable(() => ({ visible: usePageVisibility() }))
    try {
      expect(wrapper.vm.visible.value).toBe(false)
      await wrapper.triggerHook('onShow')
      expect(wrapper.vm.visible.value).toBe(true)
      await wrapper.triggerHook('onHide')
      expect(wrapper.vm.visible.value).toBe(false)
      await wrapper.triggerHook('onShow')
      expect(wrapper.vm.visible.value).toBe(true)
    }
    finally {
      wrapper.unmount()
    }
  })

  it('reads window size and stops only the unmounted instance', () => {
    const change = channel<{ size: { windowWidth: number, windowHeight: number } }>()
    const host = {
      currentSize: { windowWidth: 390, windowHeight: 700 },
      getWindowInfo() { return this.currentSize },
      onWindowResize: change.on,
      offWindowResize: change.off,
    }
    vi.stubGlobal('wx', host)
    const wrapper = mountComposable(() => useWindowSize())
    const other = useWindowSize()
    try {
      expect(wrapper.vm.width.value).toBe(390)
      change.emit({ size: { windowWidth: 700, windowHeight: 390 } })
      expect([wrapper.vm.width.value, wrapper.vm.height.value]).toEqual([700, 390])
      wrapper.unmount()
      change.emit({ size: { windowWidth: 360, windowHeight: 640 } })
      expect([other.width.value, other.height.value]).toEqual([360, 640])
      expect(change.listeners).toHaveLength(1)
    }
    finally {
      wrapper.unmount()
      other.stop()
    }
    expect(change.listeners).toHaveLength(0)
  })

  it('does not register a host callback without its matching remover', () => {
    const onWindowResize = vi.fn()
    vi.stubGlobal('wx', {
      getWindowInfo: () => ({ windowWidth: 320, windowHeight: 480 }),
      onWindowResize,
    })
    const windowSize = useWindowSize()
    expect(windowSize.isSupported).toBe(true)
    expect([windowSize.width.value, windowSize.height.value]).toEqual([320, 480])
    expect(onWindowResize).not.toHaveBeenCalled()
  })

  it('keeps missing host data unknown', () => {
    vi.stubGlobal('wx', {})
    const windowSize = useWindowSize()
    const network = useNetworkStatus()
    expect(windowSize.isSupported).toBe(false)
    expect(windowSize.width.value).toBeUndefined()
    expect(network.isSupported).toBe(false)
    expect(network.isOnline.value).toBeUndefined()
  })

  it.each([
    { platform: 'wx', connected: 'wifi', disconnected: 'none' },
    { platform: 'my', connected: 'WIFI', disconnected: 'NOTREACHABLE' },
  ] as const)('never overwrites a network event with an older initial query on $platform', ({ platform, connected, disconnected }) => {
    const { change, resolve } = networkHost(platform)
    const scope = effectScope()
    const status = scope.run(useNetworkStatus)!
    expect(status.isOnline.value).toBeUndefined()
    change.emit({ networkType: connected, isConnected: true })
    resolve(disconnected)
    expect([status.isOnline.value, status.networkType.value]).toEqual([true, 'wifi'])
    change.emit({ networkType: disconnected, isConnected: false })
    expect([status.isOnline.value, status.networkType.value]).toEqual([false, 'none'])
    const [queuedSignal] = change.listeners
    scope.stop()
    status.stop()
    queuedSignal!({ networkType: '4g', isConnected: true })
    expect(change.listeners).toHaveLength(0)
    expect([status.isOnline.value, status.networkType.value]).toEqual([false, 'none'])
  })

  it.each([
    ['unknown', undefined],
    ['none', false],
    ['wifi', true],
  ] as const)('interprets the initial network result %s as %s', (type, online) => {
    const { resolve } = networkHost()
    const status = useNetworkStatus()
    try {
      resolve(type)
      expect([status.isOnline.value, status.networkType.value]).toEqual([online, type])
    }
    finally {
      status.stop()
    }
  })

  it.each([
    { type: 'NOTREACHABLE', available: false, expected: [false, 'none'] },
    { type: 'NOTREACHABLE', available: undefined, expected: [false, 'none'] },
    { type: 'WIFI', available: false, expected: [false, 'wifi'] },
    { type: 'UNKNOWN', available: true, expected: [true, 'unknown'] },
    { type: 'UNKNOWN', available: undefined, expected: [undefined, 'unknown'] },
  ])('reads the initial Alipay result $type with networkAvailable=$available', ({ type, available, expected }) => {
    const { resolve } = networkHost('my')
    const scope = effectScope()
    const status = scope.run(useNetworkStatus)!
    try {
      resolve(type, available)
      expect([status.isOnline.value, status.networkType.value]).toEqual(expected)
    }
    finally {
      scope.stop()
    }
  })

  it('ignores an initial response that arrives after manual stop', () => {
    const { change, resolve } = networkHost()
    const status = useNetworkStatus()
    status.stop()
    resolve('wifi')
    expect(change.listeners).toHaveLength(0)
    expect(status.networkType.value).toBeUndefined()
  })
})
