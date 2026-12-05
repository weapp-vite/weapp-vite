import { computed, shallowRef } from 'wevu'
import { getHooksHost, useHostSubscription } from './host'

interface NetworkStatus {
  readonly isOnline: boolean | undefined
  readonly networkType: string
}

/** 跟踪宿主网络状态；未取得结果时保持未知，不当作离线。 */
export function useNetworkStatus() {
  const host = getHooksHost()
  const status = shallowRef<NetworkStatus | undefined>(undefined)
  const getNetworkType = host?.getNetworkType
  const canRead = typeof getNetworkType === 'function'
  let receivedChange = false
  function update(networkType: string, isOnline: boolean | undefined) {
    const previous = status.value
    if (!previous || previous.networkType !== networkType || previous.isOnline !== isOnline) {
      status.value = { networkType, isOnline }
    }
  }
  const { isActive, isListening, stop } = useHostSubscription(host, host?.onNetworkStatusChange, host?.offNetworkStatusChange, (event) => {
    receivedChange = true
    update(event.networkType, event.isConnected)
  })
  if (canRead && !receivedChange) {
    getNetworkType.call(host, {
      success({ networkType }) {
        if (isActive() && !receivedChange) {
          update(networkType, networkType === 'unknown' ? undefined : networkType !== 'none')
        }
      },
    })
  }
  return {
    isOnline: computed(() => status.value?.isOnline),
    networkType: computed(() => status.value?.networkType),
    isSupported: canRead || isListening,
    stop,
  }
}
