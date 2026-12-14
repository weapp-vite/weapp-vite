import { startMiniGame } from '@wevu/pixijs/game'

/** 用游戏自己的帧订阅契约绘制参考画面，由测试显式推进毫秒时钟。 */
export function createRenderProbe(canvas, createGame, host = window.wx) {
  let game
  let time = 0
  let nextFrame
  const stop = startMiniGame((canvas, context) => {
    game = createGame(canvas, context)
    return { resize() {}, frame: seconds => game.frame(seconds), dispose: () => game.dispose?.() }
  }, {
    canvas,
    host,
    clock: {
      now: () => time,
      request(callback) {
        nextFrame = callback
        return 1
      },
      cancel() {
        nextFrame = undefined
      },
    },
  })
  return {
    game,
    draw(milliseconds = 0) {
      time += milliseconds
      const callback = nextFrame
      nextFrame = undefined
      callback()
    },
    stop,
  }
}
