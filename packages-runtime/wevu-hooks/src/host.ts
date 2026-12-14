import { api } from '@weapp-core/api'
import { onScopeDispose } from 'wevu'

export interface WindowSize {
  windowWidth: number
  windowHeight: number
}

export interface HostNetworkStatus {
  isConnected: boolean
  networkType: string
}

interface HooksHost {
  getWindowInfo?: () => WindowSize
  onWindowResize?: (listener: (event: { size: WindowSize }) => void) => void
  offWindowResize?: (listener: (event: { size: WindowSize }) => void) => void
  getNetworkType?: (options: { success: (result: { networkType: string, networkAvailable?: boolean }) => void }) => void
  onNetworkStatusChange?: (listener: (event: HostNetworkStatus) => void) => void
  offNetworkStatusChange?: (listener: (event: HostNetworkStatus) => void) => void
}

export function getHooksHost(): HooksHost | undefined {
  // 微信解绑时接收注册时的同一回调；原始类型将解绑回调的事件误写为通用结果。
  return api.raw as HooksHost | undefined
}

type Listener<T> = (event: T) => void
type Register<T> = (listener: Listener<T>) => void

export function useHostSubscription<T>(
  host: HooksHost | undefined,
  on: Register<T> | undefined,
  off: Register<T> | undefined,
  receive: Listener<T>,
) {
  let active = true
  const isListening = typeof on === 'function' && typeof off === 'function'
  const listener: Listener<T> = (event) => {
    if (active) {
      receive(event)
    }
  }
  const stop = () => {
    if (!active) {
      return
    }
    active = false
    if (isListening) {
      off.call(host, listener)
    }
  }
  onScopeDispose(stop)
  if (isListening) {
    on.call(host, listener)
  }
  return { isListening, isActive: () => active, stop }
}
