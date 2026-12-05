import type { MiniGame } from '@wevu/pixijs/game'

export type { CanvasTarget } from '@wevu/pixijs'
export type { MiniGameViewport as Viewport } from '@wevu/pixijs/game'

export interface GameSnapshot {
  phase: 'ready' | 'playing' | 'won' | 'lost'
  score: number
}

export interface Game extends MiniGame {
  snapshot: () => GameSnapshot
}
