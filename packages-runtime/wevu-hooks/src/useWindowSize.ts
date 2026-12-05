import type { WindowSize } from './host'
import { computed, shallowRef } from 'wevu'
import { getHooksHost, useHostSubscription } from './host'

/** 读取小程序可用窗口尺寸；宿主支持配对监听时会随窗口变化自动更新。 */
export function useWindowSize() {
  const host = getHooksHost()
  const getWindowInfo = host?.getWindowInfo
  const canRead = typeof getWindowInfo === 'function'
  function read(size: WindowSize) {
    return { windowWidth: size.windowWidth, windowHeight: size.windowHeight }
  }
  const size = shallowRef(canRead ? read(getWindowInfo.call(host)) : undefined)
  const { isListening, stop } = useHostSubscription(host, host?.onWindowResize, host?.offWindowResize, ({ size: nextSize }) => {
    const previous = size.value
    if (!previous || nextSize.windowWidth !== previous.windowWidth || nextSize.windowHeight !== previous.windowHeight) {
      size.value = read(nextSize)
    }
  })
  return {
    width: computed(() => size.value?.windowWidth),
    height: computed(() => size.value?.windowHeight),
    isSupported: canRead || isListening,
    stop,
  }
}
