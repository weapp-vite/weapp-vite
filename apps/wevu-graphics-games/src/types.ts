import type { CanvasTarget } from '@wevu/graphics'

export type { CanvasTarget }

export interface Viewport {
  width: number
  height: number
  pixelRatio: number
  topInset: number
  bottomInset: number
}

export interface GameSnapshot {
  phase: 'ready' | 'playing' | 'won' | 'lost'
  score: number
}

export interface Game {
  resize: (viewport: Viewport) => void
  input: (kind: 'start' | 'move', x: number, y: number) => void
  frame: (seconds: number) => void
  snapshot: () => GameSnapshot
  dispose?: () => void
}

export type CreateGame = (canvas: CanvasTarget) => Game
