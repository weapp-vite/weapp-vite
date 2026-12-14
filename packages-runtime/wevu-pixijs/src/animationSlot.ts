export interface AnimationSlot {
  /** 当前有播放实例；注册回调执行期间也占用播放位。 */
  readonly playing: boolean
  /** 取消上一段并启动新的。驱动自然完成时调用 finish；只有仍占有播放位才返回 true。 */
  readonly play: (start: (finish: () => boolean) => () => void) => void
  /** 停止当前播放，不触发完成。 */
  readonly stop: () => void
}

interface Playback {
  stop?: () => void
}

/** 管理一次可替换的动画订阅，不注册宿主事件或计时器。 */
export function createAnimationSlot(): AnimationSlot {
  let current: Playback | undefined
  return {
    get playing() { return current !== undefined },
    play(start) {
      const previous = current
      const playback: Playback = {}
      current = playback
      try {
        previous?.stop?.()
        // 取消旧实例本身可能重入并开始另一段动画。
        if (current !== playback) {
          return
        }
        const stop = start(() => {
          if (current !== playback) {
            return false
          }
          current = undefined
          return true
        })
        if (current === playback) {
          playback.stop = stop
        }
        else {
          // 同步完成或被替换的启动，不得将迟到的取消函数留在播放位。
          stop()
        }
      }
      catch (error) {
        if (current === playback) {
          current = undefined
        }
        throw error
      }
    },
    stop() {
      const playback = current
      current = undefined
      playback?.stop?.()
    },
  }
}
