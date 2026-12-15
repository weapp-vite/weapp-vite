import type { MiniGameAcceleration, MiniGameAccelerometerHost } from './gameAccelerometer'

function hasFiniteAxes(sample: DeviceMotionEventAcceleration): sample is MiniGameAcceleration {
  return Number.isFinite(sample.x) && Number.isFinite(sample.y) && Number.isFinite(sample.z)
}

export function createWebAccelerometer(view: Window & typeof globalThis, isVisible: () => boolean): MiniGameAccelerometerHost | undefined {
  if (!view.isSecureContext || typeof view.DeviceMotionEvent !== 'function') {
    return
  }

  let listener: Parameters<NonNullable<MiniGameAccelerometerHost['onAccelerometerChange']>>[0] | undefined
  function onMotion(event: DeviceMotionEvent) {
    const notify = listener
    if (!notify || !isVisible()) {
      return
    }
    const sample = event.accelerationIncludingGravity
    if (sample && hasFiniteAxes(sample)) {
      notify(sample)
    }
  }

  return {
    startAccelerometer({ success }) {
      // 浏览器授权需由应用在用户操作时请求；这里只监听已获准的数据。
      view.addEventListener('devicemotion', onMotion)
      success()
    },
    stopAccelerometer({ success }) {
      view.removeEventListener('devicemotion', onMotion)
      success()
    },
    onAccelerometerChange(callback) {
      listener = callback
    },
    offAccelerometerChange(callback) {
      if (listener === callback) {
        listener = undefined
      }
    },
  }
}
