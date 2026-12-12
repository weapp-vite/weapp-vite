import type { CreateMiniGame, MiniGameHost } from '@wevu/pixijs/game'
import { startMiniGame } from '@wevu/pixijs/game'

declare const wx: Pick<MiniGameHost, 'onShareAppMessage' | 'offShareAppMessage'> & {
  showModal: (options: { title: string, content: string, showCancel: boolean }) => void
  showShareMenu?: (options: { withShareTicket?: boolean }) => void
}

export function startWeChatGame(createGame: CreateMiniGame) {
  let enableShareMenu = false
  try {
    startMiniGame((canvas, context) => {
      const game = createGame(canvas, context)
      enableShareMenu = Boolean(game.share && wx.onShareAppMessage && wx.offShareAppMessage)
      return game
    })
  }
  catch (error) {
    wx.showModal({
      title: '小游戏无法启动',
      content: error instanceof Error ? error.message : String(error),
      showCancel: false,
    })
    return
  }
  if (enableShareMenu) {
    wx.showShareMenu?.({})
  }
}
