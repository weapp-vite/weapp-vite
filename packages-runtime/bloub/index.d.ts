import type { ShapeId } from '@meowsora/bloub-core'
import type { DefineComponent } from 'wevu'

export type BloubCharacter = ShapeId | 'glasses' | 'hoodie' | 'mecha' | 'starlight'
export type BloubState = 'idle' | 'thinking' | 'replying' | 'wink' | 'wide' | 'notify' | 'asleep' | 'failed' | 'spin'

export interface BloubProps {
  character?: BloubCharacter
  state?: BloubState
  size?: number
  plush?: boolean
  paused?: boolean
}

declare const Bloub: DefineComponent<BloubProps>
export { Bloub, Bloub as default }
