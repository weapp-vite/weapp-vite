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

function gamePoint({ data, width, height }, [x, y]) {
  // 竖屏恢复后系统可能保留顶部黑边。投影以可用高度为比例，横向仍在屏幕中心。
  const middle = Math.floor(width / 2)
  let top = 0
  while (top < height) {
    const i = (width * top + middle) * 4
    if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0) {
      break
    }
    top++
  }
  const scale = (height - top) / height
  const center = middle / 2
  return [Math.round(center + (x - center) * scale), Math.round(top / 2 + y * scale)]
}

function hasBeacon(frame, point, raised = false) {
  const [x, y] = gamePoint(frame, point)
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
  const [x, y] = gamePoint(frame, [165, 370])
  const offset = 4 * (2 * y * frame.width + 2 * x)
  const r = frame.data[offset]
  const g = frame.data[offset + 1]
  const b = frame.data[offset + 2]
  return r <= 90 && g >= 160 && b >= 160
}

function hasCheckpointLight({ width, height, data }) {
  const left = Math.floor(width / 2)
  const right = Math.floor(width * 0.82)
  const top = Math.floor(height * 0.28)
  const bottom = Math.floor(height / 2)
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      const i = (width * y + x) * 4
      if (data[i + 1] >= 225 && data[i + 1] - data[i] >= 28 && data[i + 2] < 130) {
        return true
      }
    }
  }
  return false
}

function frameReader(capture, signal) {
  return async function waitForFrame(description, matches) {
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
}

export async function verifyMonumentApp({ launch, background, capture, tap, configureDisplay, signal }) {
  const waitForFrame = frameReader(capture, signal)

  await launch()
  const initial = await waitForFrame('the offline Monument bridge and beacon', hasMonumentScene)
  let checkpoint = initial
  const { play, restart } = journeys.monument
  const [turnFirst, crossFirst, turnSecond, crossSecond] = play.filter(Array.isArray)
  const atFirstBridge = frame => hasBeacon(frame, crossFirst) && !hasBeacon(frame, crossSecond) && !hasConnectedFirstBridge(frame) && !hasCheckpointLight(frame)
  const atSecondBridge = frame => hasBeacon(frame, crossSecond) && !hasBeacon(frame, crossFirst) && hasCheckpointLight(frame)
  if (tap) {
    assert.deepEqual([initial.width, initial.height], [720, 1440], 'Android touch journey needs the configured 2× viewport')
    assert.ok(atFirstBridge(initial), 'the first bridge is initially disconnected')
    await tap(gamePoint(initial, turnFirst))
    const connected = await waitForFrame('the first bridge to connect', frame => hasBeacon(frame, crossFirst) && hasConnectedFirstBridge(frame))
    await tap(gamePoint(connected, crossFirst))
    checkpoint = await waitForFrame('the beacon to reach the second bridge', atSecondBridge)
    assert.ok(!hasBeacon(checkpoint, crossSecond, true), 'the victory beacon is not raised before the second crossing')
  }
  if (configureDisplay) {
    const expandedWidth = 900
    const expandedHeight = 1800
    await configureDisplay(expandedWidth, expandedHeight, 280)
    // 画布随密度变窄，但仍居中、填满高度，且保留过桥进度。
    await waitForFrame('the centered, full-height second bridge at the expanded display size and density', (frame) => {
      if (frame.width !== expandedWidth || frame.height !== expandedHeight) {
        return false
      }
      const bottom = Math.floor(frame.height * 0.92) * frame.width * 4
      const right = bottom + (frame.width - 1) * 4
      const center = bottom + Math.floor(frame.width / 2) * 4
      const isGutter = i => frame.data[i] === 16 && frame.data[i + 1] === 24 && frame.data[i + 2] === 42
      return isGutter(bottom) && isGutter(right) && !isGutter(center)
        && hasMonumentScene(frame) && hasCheckpointLight(frame)
    })
    await configureDisplay(initial.width, initial.height, 320)
    checkpoint = await waitForFrame('the restored viewport to show the second bridge', atSecondBridge)
  }
  await background()
  await waitForFrame('the system screen to replace Monument', frame => !hasMonumentScene(frame))
  await launch()
  const resumed = await waitForFrame('the current Monument scene to reappear', tap ? atSecondBridge : frame => sameScene(checkpoint, frame))
  if (tap) {
    await tap(gamePoint(resumed, turnSecond))
    const turned = await waitForFrame('the second bridge to rotate', frame => atSecondBridge(frame) && !sameScene(resumed, frame))
    await tap(gamePoint(turned, crossSecond))
    const won = await waitForFrame('the raised victory beacon at the exit', frame => hasBeacon(frame, crossSecond, true))
    await tap(gamePoint(won, restart))
    await waitForFrame('the first bridge to reappear after replay', atFirstBridge)
  }
}

function hasKartScene(frame) {
  const { left, right, top, bottom } = sceneBounds(frame)
  let road = 0
  let car = 0
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      const i = (frame.width * y + x) * 4
      const r = frame.data[i]
      const g = frame.data[i + 1]
      const b = frame.data[i + 2]
      if (r === 38 && g === 53 && b === 74) {
        road++
      }
      if (r >= 36 && r <= 63 && g >= 140 && g <= 220 && g > b && b >= 125 && b <= 204) {
        car++
      }
    }
  }
  return road > 30 && car > 20
}

function hasKartCrash(frame) {
  const { left, right, top } = sceneBounds(frame)
  const bottom = Math.floor(frame.height * 0.92)
  let mark = 0
  // 撞车标记比橙色路障和路缘更偏红；同时要求实际赛道仍可见。
  for (let y = top; y < bottom; y += 2) {
    for (let x = left; x < right; x += 2) {
      const i = (frame.width * y + x) * 4
      const r = frame.data[i]
      const g = frame.data[i + 1]
      const b = frame.data[i + 2]
      if (r >= 175 && g >= r * 0.42 && g <= r * 0.48 && b >= r * 0.28 && b <= r * 0.34) {
        mark++
      }
    }
  }
  return mark > 10 && hasKartScene(frame)
}

export async function verifyKartApp({ launch, background, capture, tap, signal }) {
  const waitForFrame = frameReader(capture, signal)
  await launch()
  const ready = await waitForFrame('the offline Kart track and car', hasKartScene)
  assert.equal(hasKartCrash(ready), false, 'the starting screen does not show the crash marker')
  const { restart } = journeys.kart
  let checkpoint = ready
  if (tap) {
    assert.deepEqual([ready.width, ready.height], [720, 1440], 'Android touch journey needs the configured 2× viewport')
    await tap(gamePoint(ready, restart))
    checkpoint = await waitForFrame('the Kart to hit the center barrier', frame => !sameScene(ready, frame) && hasKartCrash(frame))
  }
  await background()
  await waitForFrame('the system screen to replace Kart', frame => !hasKartScene(frame))
  await launch()
  const resumed = await waitForFrame('the previous Kart scene after resume', frame => sameScene(checkpoint, frame))
  if (tap) {
    await tap(gamePoint(resumed, restart))
    await waitForFrame('the Kart to return to the start after replay', frame => sameScene(ready, frame))
  }
}
