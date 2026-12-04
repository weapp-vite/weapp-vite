import type { MiniGame } from '@wevu/graphics/game'

export type { CanvasTarget } from '@wevu/graphics'
export type { MiniGameViewport as Viewport } from '@wevu/graphics/game'

export interface GameSnapshot {
  phase: 'ready' | 'playing' | 'won' | 'lost'
  score: number
}

export interface Game extends MiniGame {
  snapshot: () => GameSnapshot
}
