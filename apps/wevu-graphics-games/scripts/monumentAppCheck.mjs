import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { PNG } from 'pngjs'
import { journeys } from './journeys.mjs'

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

function hasBeacon(frame, [x, y], raised = false) {
  // 系统屏幕按 2× DPR 捕获；胜利时检查原信标上方的新位置。
  const firstRow = 2 * (y + (raised ? -12 : -3))
  const lastRow = 2 * (y + (raised ? -9 : 3))
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = 2 * (x - 3); column <= 2 * (x + 3); column++) {
      const i = (frame.width * row + column) * 4
      const r = frame.data[i]
      const g = frame.data[i + 1]
      const b = frame.data[i + 2]
      // 橙色桥面的红绿差比金色信标大，不能算作信标。
      if (r >= 130 && r - g >= 12 && r - g <= 45 && g - b >= 28) {
        return true
      }
    }
  }
  return false
}

function hasConnectedFirstBridge(frame) {
  // 连接后的青色桥面覆盖原本悬空的一点，与角色或动画像素无关。
  const offset = (740 * frame.width + 330) * 4
  const r = frame.data[offset]
  const g = frame.data[offset + 1]
  const b = frame.data[offset + 2]
  return r <= 90 && g >= 160 && b >= 160
}

export async function verifyMonumentApp({ launch, background, capture, tap, signal }) {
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
  let checkpoint = initial
  const { play, restart } = journeys.monument
  const [turnFirst, crossFirst, turnSecond, crossSecond] = play.filter(Array.isArray)
  if (tap) {
    assert.deepEqual([initial.width, initial.height], [720, 1440], 'Android touch journey needs the configured 2× viewport')
    assert.ok(hasBeacon(initial, crossFirst) && !hasBeacon(initial, crossSecond) && !hasConnectedFirstBridge(initial), 'the first bridge is initially disconnected')
    await tap(turnFirst)
    await waitForFrame('the first bridge to connect', frame => hasBeacon(frame, crossFirst) && hasConnectedFirstBridge(frame))
    await tap(crossFirst)
    checkpoint = await waitForFrame('the beacon to reach the second bridge', frame => hasBeacon(frame, crossSecond) && !hasBeacon(frame, crossFirst))
    assert.ok(!hasBeacon(checkpoint, crossSecond, true), 'the victory beacon is not raised before the second crossing')
  }
  await background()
  await waitForFrame('the system screen to replace Monument', frame => !hasMonumentScene(frame))
  await launch()
  await waitForFrame('the current Monument scene to reappear', frame => sameScene(checkpoint, frame))
  if (tap) {
    await tap(turnSecond)
    await waitForFrame('the second bridge to rotate', frame => hasBeacon(frame, crossSecond) && !sameScene(checkpoint, frame))
    await tap(crossSecond)
    await waitForFrame('the raised victory beacon at the exit', frame => hasBeacon(frame, crossSecond, true))
    await tap(restart)
    await waitForFrame('the first bridge to reappear after replay', frame => sameScene(initial, frame))
  }
}
