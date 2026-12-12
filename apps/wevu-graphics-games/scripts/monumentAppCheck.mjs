import { setTimeout as delay } from 'node:timers/promises'
import { PNG } from 'pngjs'

function sceneBounds({ width, height }) {
  return {
    left: Math.floor(width * 0.13),
    right: Math.floor(width * 0.90),
    top: Math.floor(height * 0.25),
    bottom: Math.floor(height * 0.75),
  }
}

function hasMonumentScene(frame) {
  const { left, right, top, bottom } = sceneBounds(frame)
  let teal = 0
  let gold = 0
  let samples = 0
  // 桥面和金色机关同时可见，避开状态栏与系统手势区域。
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      const i = (frame.width * y + x) * 4
      const r = frame.data[i]
      const g = frame.data[i + 1]
      const b = frame.data[i + 2]
      if (r >= 50 && r <= 90 && g >= 180 && g <= 230 && b >= 175 && b <= 230) {
        teal++
      }
      if (r >= 210 && g >= 170 && g <= 235 && b >= 110 && b <= 170) {
        gold++
      }
      samples++
    }
  }
  return teal > samples / 1500 && gold > samples / 6000
}

function sameScene(first, next) {
  if (first.width !== next.width || first.height !== next.height) {
    return false
  }
  const { left, right, top, bottom } = sceneBounds(first)
  for (let y = top; y < bottom; y++) {
    const start = (first.width * y + left) * 4
    const end = (first.width * y + right) * 4
    if (first.data.compare(next.data, start, end, start, end) !== 0) {
      return false
    }
  }
  return true
}

export async function verifyMonumentApp({ launch, background, capture, signal }) {
  async function waitForFrame(description, matches) {
    const deadline = Date.now() + 15_000
    do {
      signal.throwIfAborted()
      const frame = PNG.sync.read(await capture())
      if (matches(frame)) {
        return frame
      }
      await delay(150, undefined, { signal })
    } while (Date.now() < deadline)
    throw new Error(`Timed out waiting for ${description}`)
  }

  await launch()
  const initial = await waitForFrame('the offline Monument bridge and beacon', hasMonumentScene)
  await background()
  await waitForFrame('the system screen to replace Monument', frame => !sameScene(initial, frame))
  await launch()
  await waitForFrame('the original Monument scene to reappear', frame => sameScene(initial, frame))
}
