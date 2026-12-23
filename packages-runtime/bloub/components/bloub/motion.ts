import type { RenderedEye } from '@meowsora/bloub-core'
import type { BloubPreset } from '../../index'
import { BotEngine, EXPRESSIONS, SHAPES, SPIN_TIME, spinLook } from '@meowsora/bloub-core'
import { onMounted, onUnmounted, shallowRef, useNativeInstance, watch } from 'wevu'
import { sampleAnimation } from './timeline'

const expressions = { asleep: 'sleepy', failed: 'sad', replying: 'happy' } as const

// 引擎坐标以头像中心为原点，眼位使用百分比，避免每帧传递路径和纹理。
function eyeStyle(eye: RenderedEye, config: BloubPreset) {
  const [a, b, c, d, x, y] = eye.coefficients
  const matrix = [a, b, c, d].map(n => n.toFixed(3)).join(',')
  const box = config.eyeBox
  const ratio = (box?.width ?? 100) / 100
  const scale = (config.eyeScale ?? 1) * ratio
  const round = config.eyeSrc || config.eyeStyle === 'dot'
  const w = eye.w * scale
  const h = (round ? Math.min(eye.w, eye.h) : eye.h) * scale
  return `width:${w}%;height:${h}%;left:${(box?.x ?? 50) + x * ratio}%;top:${(box?.y ?? 50) + y * ratio}%;opacity:${eye.alpha};transform:translate(-50%,-50%) matrix(${matrix},0,0)`
}

interface TouchPoint { clientX: number, clientY: number }
interface Bounds { left: number, top: number, width: number, height: number }

export function useBloub(read: () => BloubPreset) {
  const instance = useNativeInstance()
  const eyes = shallowRef<string[] | null>(null)
  const transform = shallowRef('')
  let engine: BotEngine | undefined
  let cancel: (() => void) | undefined
  let elapsed = 0
  let entered = 0
  let started = 0
  let last = 0
  let bounds: Bounds | undefined
  let point: TouchPoint | undefined
  let gesture = 0

  function stop() {
    cancel?.()
    cancel = undefined
    gesture++
    bounds = point = undefined
  }

  function look() {
    const thinking = read().state === 'thinking'
    engine?.setLook({ yaw: thinking ? 18 : 0, pitch: thinking ? 22 : 0, mix: thinking ? 1 : 0.55, spin: 0, wander: thinking ? 0 : 0.6 }, elapsed)
  }

  function aim() {
    if (!bounds || !point || !engine) {
      return
    }
    const clamp = (n: number) => Math.max(-1, Math.min(1, n * 2 - 1))
    const yaw = clamp((point.clientX - bounds.left) / bounds.width) * 26
    const pitch = clamp((point.clientY - bounds.top) / bounds.height) * -20
    engine.setLook({ yaw, pitch, mix: 1, spin: 0, wander: 0 }, elapsed, 0.1)
  }

  function touchStart(event: { touches: TouchPoint[] }) {
    const config = read()
    if (!engine || !config.follow || config.paused || config.state !== 'idle') {
      return
    }
    const id = ++gesture
    point = event.touches[0]
    const query = instance.createSelectorQuery()
    query?.select('.avatar').boundingClientRect()
    query?.exec(([rect]) => {
      if (id === gesture && rect) {
        bounds = rect as Bounds
        aim()
      }
    })
  }

  function touchMove(event: { touches: TouchPoint[] }) {
    if (point) {
      point = event.touches[0]
      aim()
    }
  }

  function touchEnd() {
    if (point) {
      gesture++
      bounds = point = undefined
      look()
    }
  }

  function paint() {
    const config = read()
    const now = Date.now()
    elapsed += (now - last) / 1000
    last = now
    transform.value = sampleAnimation(config.animation, (elapsed - started) * 1000)
    if (engine) {
      if (config.state === 'spin') {
        engine.setLook(spinLook((elapsed - entered) % (SPIN_TIME + 1)), elapsed, 0)
      }
      eyes.value = engine.sample(elapsed).eyes.map(eye => eyeStyle(eye, config))
    }
  }

  function sync(config: BloubPreset, previous?: BloubPreset) {
    stop()
    const { state = 'idle', paused, character, animation } = config
    const shape = SHAPES.find(item => item.id === character)
    const resting = paused && !engine && state === 'idle' && !config.expression && !config.eyeBox
    if (shape && !resting) {
      engine ??= new BotEngine(32, 'idle', shape.radii)
      engine.setShape(shape.radii, elapsed)
      if (previous?.state !== state) {
        entered = elapsed
      }
      engine.setState(state === 'wink' || state === 'wide' || state === 'notify' ? state : 'idle', elapsed)
      const expression = state === 'asleep' || state === 'failed' || state === 'replying' ? expressions[state] : state === 'idle' ? config.expression : undefined
      engine.setExpression(EXPRESSIONS.find(face => face.id === expression) ?? null, elapsed)
      look()
      if (paused && (previous?.state !== state || previous?.expression !== config.expression || previous?.character !== character)) {
        elapsed += 0.8
        started += 0.8
      }
    }
    else {
      eyes.value = null
      engine = undefined
    }
    if (animation !== previous?.animation) {
      started = elapsed
    }
    last = Date.now()
    paint()
    if (!paused && (engine || animation)) {
      const timer = setInterval(paint, 40)
      cancel = () => clearInterval(timer)
    }
  }

  onMounted(() => sync(read()))
  watch(read, sync)
  onUnmounted(stop)
  return { eyes, transform, touchStart, touchMove, touchEnd }
}
