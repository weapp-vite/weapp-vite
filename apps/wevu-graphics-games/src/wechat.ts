import type { CreateMiniGame } from '@wevu/graphics/game'
import { startMiniGame } from '@wevu/graphics/game'

declare const wx: {
  showModal: (options: { title: string, content: string, showCancel: boolean }) => void
}

export function startWeChatGame(createGame: CreateMiniGame) {
  try {
    startMiniGame(createGame)
  }
  catch (error) {
    wx.showModal({
      title: '小游戏无法启动',
      content: error instanceof Error ? error.message : String(error),
      showCancel: false,
    })
  }
}
