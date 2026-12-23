import type { ExpressionId, ShapeId } from '@meowsora/bloub-core'
import type { DefineComponent } from 'wevu'

export type BloubCharacter = ShapeId | 'glasses' | 'hoodie' | 'mecha' | 'starlight'
export type BloubState = 'idle' | 'thinking' | 'replying' | 'wink' | 'wide' | 'notify' | 'asleep' | 'failed' | 'spin'

export interface BloubFrame {
  x?: number
  y?: number
  rotate?: number
  scale?: number
}

export interface BloubAnimation {
  duration: number
  frames: readonly BloubFrame[]
}

export interface BloubPreset {
  color?: string
  eyeColor?: string
  eyeScale?: number
  eyeStyle?: 'capsule' | 'dot' | 'arc'
  eyeBox?: { x: number, y: number, width: number }
  expression?: ExpressionId
  follow?: boolean
  bodySrc?: string
  eyeSrc?: string
  animation?: BloubAnimation
  character?: BloubCharacter
  state?: BloubState
  size?: number
  plush?: boolean
  paused?: boolean
}

export interface BloubProps extends BloubPreset {
  preset?: BloubPreset
}

declare const Bloub: DefineComponent<BloubProps>
export { Bloub, Bloub as default }
