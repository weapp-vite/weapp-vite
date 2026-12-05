/** 微信原生音频上下文中小游戏音效所需的接口。 */
export interface MiniGameAudio {
  src: string
  loop: boolean
  volume: number
  play: () => void
  stop: () => void
  destroy: () => void
  onEnded: (callback: () => void) => void
  onError: (callback: (error: unknown) => void) => void
}

export interface MiniGameSoundOptions {
  /** 是否循环；默认仅播放一次。 */
  loop?: boolean
  /** 音量，范围 0–1，默认为 1。 */
  volume?: number
  /** 播放失败时接收宿主错误；省略时记录警告。 */
  onError?: (error: unknown) => void
}

/** 播放一个独立音效；返回可重复调用的停止函数。未开始播放时返回 undefined。 */
export type PlayMiniGameSound = (src: string, options?: MiniGameSoundOptions) => (() => void) | undefined

interface Voice {
  audio: MiniGameAudio
  src: string
  stop?: () => void
  report?: (error: unknown) => void
}

export function createGameAudio(create: () => MiniGameAudio | undefined, isRunning: () => boolean) {
  let active: Set<Voice> | undefined
  let idle: Voice | undefined

  function release(voice: Voice, reuse: boolean) {
    active?.delete(voice)
    voice.stop = undefined
    voice.report = undefined
    if (reuse) {
      // 仅保留最后一个自然结束的音效；不限制同时播放的数量。
      const previous = idle
      idle = voice
      previous?.audio.destroy()
    }
    else {
      if (idle === voice) {
        idle = undefined
      }
      voice.audio.destroy()
    }
  }

  const playSound: PlayMiniGameSound = (src, { loop = false, volume = 1, onError } = {}) => {
    if (!isRunning()) {
      return
    }
    const report = onError ?? ((error: unknown) => {
      // eslint-disable-next-line no-console
      console.warn(`Could not play mini-game sound: ${src}`, error)
    })
    let voice: Voice | undefined
    let stop: (() => void) | undefined
    try {
      if (!src) {
        throw new TypeError('Mini-game sound source must not be empty')
      }
      if (!(volume >= 0 && volume <= 1)) {
        throw new RangeError('Mini-game sound volume must be between 0 and 1')
      }
      const cached = idle?.src === src ? idle : undefined
      const audio = cached?.audio ?? create()
      if (!audio) {
        throw new Error('Mini-game host does not provide createInnerAudioContext')
      }
      const clip = cached ?? { audio, src }
      voice = clip
      if (cached) {
        idle = undefined
      }
      stop = () => {
        if (clip.stop === stop) {
          release(clip, false)
        }
      }
      clip.stop = stop
      clip.report = report
      active ??= new Set()
      active.add(clip)
      if (!cached) {
        audio.onEnded(() => {
          if (clip.stop) {
            release(clip, true)
          }
        })
        audio.onError((error) => {
          const listener = clip.report
          if (clip.stop || idle === clip) {
            release(clip, false)
            listener?.(error)
          }
        })
        audio.src = src
      }
      else {
        audio.stop()
      }
      if (clip.stop === stop) {
        audio.loop = loop
        audio.volume = volume
        audio.play()
      }
      return clip.stop === stop ? stop : undefined
    }
    catch (error) {
      if (voice && voice.stop !== stop) {
        throw error
      }
      stop?.()
      report(error)
    }
  }

  return {
    playSound,
    stopAll() {
      active?.forEach(voice => release(voice, false))
      if (idle) {
        release(idle, false)
      }
    },
  }
}
