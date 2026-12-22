import type { RenderedEye } from '@meowsora/bloub-core'
import type { Character } from './characters'
import { BotEngine, EXPRESSIONS, SHAPES, SPIN_TIME, spinLook } from '@meowsora/bloub-core'
import { onMounted, onUnmounted, shallowRef, watch } from 'wevu'

export type Motion = 'idle' | 'thinking' | 'replying' | 'wink' | 'wide' | 'notify' | 'asleep' | 'failed' | 'spin'

const expressions = {
  asleep: EXPRESSIONS.find(face => face.id === 'sleepy'),
  failed: EXPRESSIONS.find(face => face.id === 'sad'),
  replying: EXPRESSIONS.find(face => face.id === 'happy'),
}

// 引擎坐标以头像中心为原点，缩放为 100 × 100，避免每帧传递路径和纹理。
function eyeStyle(eye: RenderedEye) {
  const [a, b, c, d, x, y] = eye.coefficients
  const matrix = [a, b, c, d].map(n => n.toFixed(3)).join(',')
  return `width:${eye.w}%;height:${eye.h}%;left:${50 + x}%;top:${50 + y}%;opacity:${eye.alpha};transform:translate(-50%,-50%) matrix(${matrix},0,0)`
}

export function useBloub(props: { character: Character, state: Motion, paused?: boolean }) {
  const eyes = shallowRef<string[] | null>(null)
  let engine: BotEngine | undefined
  let cancel: (() => void) | undefined
  let elapsed = 0
  let entered = 0
  let last = 0
  let previous: Motion | undefined

  function stop() {
    cancel?.()
    cancel = undefined
  }

  function paint() {
    if (!engine) {
      return
    }
    const now = Date.now()
    elapsed += (now - last) / 1000
    last = now
    if (props.state === 'spin') {
      engine.setLook(spinLook((elapsed - entered) % (SPIN_TIME + 1)), elapsed, 0)
    }
    eyes.value = engine.sample(elapsed).eyes.map(eyeStyle)
  }

  function sync() {
    stop()
    const shape = SHAPES.find(item => item.id === props.character)
    if (!shape || (props.paused && !engine && props.state === 'idle')) {
      eyes.value = null
      engine = undefined
      previous = undefined
      return
    }
    engine ??= new BotEngine(32, 'idle', shape.radii)
    engine.setShape(shape.radii, elapsed)
    const state = props.state
    if (previous !== state) {
      entered = elapsed
      previous = state
      engine.setState(state === 'wink' || state === 'wide' || state === 'notify' ? state : 'idle', elapsed)
      engine.setExpression(state === 'asleep' || state === 'failed' || state === 'replying' ? expressions[state] ?? null : null, elapsed)
      const thinking = state === 'thinking'
      engine.setLook({ yaw: thinking ? 18 : 0, pitch: thinking ? 22 : 0, mix: thinking ? 1 : 0.55, spin: 0, wander: thinking ? 0 : 0.6 }, elapsed)
      if (props.paused) {
        elapsed += 0.8
      }
    }
    last = Date.now()
    paint()
    if (!props.paused) {
      const timer = setInterval(paint, 40)
      cancel = () => clearInterval(timer)
    }
  }

  onMounted(sync)
  watch(() => [props.character, props.state, props.paused], sync)
  onUnmounted(stop)
  return eyes
}
