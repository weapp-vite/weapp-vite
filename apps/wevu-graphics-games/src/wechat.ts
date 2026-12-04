import type { GameHost } from './host'
import type { CreateGame } from './types'
import { runGame } from './host'

declare const wx: GameHost

export function startWeChatGame(createGame: CreateGame) {
  try {
    runGame(createGame, wx, {
      now: Date.now,
      request: callback => requestAnimationFrame(callback),
      cancel: id => cancelAnimationFrame(id),
    })
  }
  catch (error) {
    wx.showModal({
      title: '小游戏无法启动',
      content: error instanceof Error ? error.message : String(error),
      showCancel: false,
    })
  }
}
