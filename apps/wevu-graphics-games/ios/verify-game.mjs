import { hasDungeonRecord } from './journeys.mjs'

async function waitFor(description, predicate) {
  const deadline = performance.now() + 5000
  while (!predicate()) {
    if (performance.now() >= deadline) {
      throw new Error(`Timed out waiting for ${description}`)
    }
    await new Promise(resolve => requestAnimationFrame(resolve))
  }
}

export default async function verify(journey, restoreScore) {
  if (location.protocol !== 'wevu-game:' || 'wx' in window || 'tt' in window || 'my' in window || 'swan' in window) {
    throw new Error('Expected a local game page with no mini-game SDK')
  }
  const canvas = document.querySelector('canvas')
  const context = canvas.getContext('2d')
  function locationFor([x, y]) {
    const { width } = canvas.getBoundingClientRect()
    // 复用微信旅程的格子坐标，WebView 不使用微信的 64px 顶部留白。
    return [x + (width - 360) / 2, y - 64]
  }
  function readPixels([x, y], radius) {
    const { width, height } = canvas.getBoundingClientRect()
    const scaleX = canvas.width / width
    const scaleY = canvas.height / height
    const left = Math.round((x - radius) * scaleX)
    const top = Math.round((y - radius) * scaleY)
    const cols = Math.max(1, Math.round(2 * radius * scaleX))
    const rows = Math.max(1, Math.round(2 * radius * scaleY))
    return context.getImageData(left, top, cols, rows).data
  }
  function hasTorch(point) {
    const pixels = readPixels(locationFor(point), 11)
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] >= 248 && pixels[i + 1] >= 235 && pixels[i + 2] <= 185 && pixels[i + 3] === 255) {
        return true
      }
    }
    return false
  }
  function showsBundledDigits() {
    const family = [...document.fonts].find(font => font.family.startsWith('wevu-game-font-') && font.status === 'loaded')?.family
    if (!family) {
      return false
    }
    const [x, y] = locationFor([66, 146])
    const { width, height } = canvas.getBoundingClientRect()
    const scaleX = canvas.width / width
    const scaleY = canvas.height / height
    const left = Math.floor(x * scaleX) - 1
    const top = Math.floor((y - 10) * scaleY)
    const cols = Math.ceil(59 * scaleX)
    const rows = Math.ceil(20 * scaleY)
    const live = context.getImageData(left, top, cols, rows).data
    const reference = document.createElement('canvas')
    reference.width = cols
    reference.height = rows
    const expected = reference.getContext('2d')
    function difference(font) {
      expected.resetTransform()
      expected.fillStyle = '#10182a'
      expected.fillRect(0, 0, cols, rows)
      expected.setTransform(scaleX, 0, 0, scaleY, -left, -top)
      expected.font = `16px ${font}`
      expected.textBaseline = 'middle'
      expected.fillStyle = '#ffcd7c'
      expected.fillText('10/12', x, y)
      const pixels = expected.getImageData(0, 0, cols, rows).data
      return pixels.reduce((distance, value, i) => distance + Math.abs(value - live[i]), 0)
    }
    // 验证屏幕读数实际使用包内字形，而非只验证 FontFace 对象加载完成。
    return difference(family) * 2 < difference('sans-serif')
  }
  function didWin() {
    const [r, g, b] = readPixels(locationFor([35, 164]), 0)
    const [br, bg, bb] = readPixels(locationFor([60, journey.restart[1]]), 0)
    return r === 249 && g === 167 && b === 74 && br === 129 && bg === 80 && bb === 50
  }
  function tap(point) {
    const [x, y] = locationFor(point)
    const { left, top } = canvas.getBoundingClientRect()
    const options = { pointerId: 1, pointerType: 'touch', button: 0, clientX: left + x, clientY: top + y, bubbles: true }
    canvas.dispatchEvent(new PointerEvent('pointerdown', options))
    canvas.dispatchEvent(new PointerEvent('pointerup', options))
  }

  const { play, restart, spawn, score } = journey
  await waitFor('the initial torch and the rendered local digits', () => hasTorch(spawn) && showsBundledDigits())
  const readScore = () => JSON.parse(localStorage.getItem('wevu:save:dungeon:best-score'))
  const storedScore = readScore()
  if (restoreScore) {
    if (storedScore !== score) {
      throw new Error(`Expected saved iOS score ${score} after process restart, got ${storedScore}`)
    }
    const pixelRatio = canvas.width / canvas.getBoundingClientRect().width
    await waitFor('the restored score on a fresh game board', () => hasDungeonRecord({ pixelRatio, topInset: 0 }))
    return true
  }
  if (storedScore !== null) {
    throw new Error(`Expected no initial iOS score, got ${storedScore}`)
  }
  tap(play[0])
  await waitFor('the first move', () => hasTorch(play[0]))

  await new Promise((resolve) => {
    let wasHidden = false
    function observe() {
      if (document.hidden) {
        wasHidden = true
        tap(play[1])
        window.webkit.messageHandlers.wevuGameProgress.postMessage('observed-background')
      }
      else if (wasHidden) {
        document.removeEventListener('visibilitychange', observe)
        resolve()
      }
    }
    document.addEventListener('visibilitychange', observe)
    window.webkit.messageHandlers.wevuGameProgress.postMessage('await-background')
  })
  await waitFor('the same tile after ignoring a background touch', () => hasTorch(play[0]) && !hasTorch(play[1]))

  for (const point of play.slice(1)) {
    tap(point)
  }
  await waitFor('the visible win at the exit', () => didWin() && hasTorch(play.at(-1)))
  tap(restart)
  await waitFor('restart at the initial tile', () => !didWin() && hasTorch(spawn))
  for (const point of play) {
    tap(point)
  }
  await waitFor('a second win after restart', () => didWin() && hasTorch(play.at(-1)))
  await waitFor('the winning score in local storage', () => readScore() === score)
  return true
}
