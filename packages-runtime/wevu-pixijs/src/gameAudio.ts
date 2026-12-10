/** 宿主用于播放与释放单个小游戏音效的接口。 */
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

/** 提供完整中断监听对时，内建音效可以感知系统占用和恢复。 */
export interface MiniGameAudioInterruptionHost {
  onAudioInterruptionBegin?: (listener: () => void) => void
  offAudioInterruptionBegin?: (listener: () => void) => void
  onAudioInterruptionEnd?: (listener: () => void) => void
  offAudioInterruptionEnd?: (listener: () => void) => void
}

export interface MiniGameSoundOptions {
  /** 是否循环；默认仅播放一次。 */
  loop?: boolean
  /** 音量，范围 0–1。省略时使用默认音量；音量只读的宿主不接受显式设置。 */
  volume?: number
  /** 播放失败时接收宿主错误；省略时记录警告。 */
  onError?: (error: unknown) => void
}

/** 请求播放独立音效并返回停止函数；不能发起请求时返回 undefined，异步失败交给 onError。 */
export type PlayMiniGameSound = (src: string, options?: MiniGameSoundOptions) => (() => void) | undefined

interface Voice {
  audio: MiniGameAudio
  src: string
  generation: number
  stop?: () => void
  report?: (error: unknown) => void
}

function watchInterruption(host: MiniGameAudioInterruptionHost, begin: (ongoing: boolean) => void, end: () => void) {
  const { onAudioInterruptionBegin, offAudioInterruptionBegin, onAudioInterruptionEnd, offAudioInterruptionEnd } = host
  if (!onAudioInterruptionBegin || !offAudioInterruptionBegin || !onAudioInterruptionEnd || !offAudioInterruptionEnd) {
    return
  }
  let listening = true
  let subscribedEnd = false
  let registered = false
  let pending: 'none' | 'began' | 'ended' = 'none'
  const onBegin = () => {
    if (!listening) {
      return
    }
    if (registered) {
      begin(true)
    }
    else {
      pending = 'began'
    }
  }
  const onEnd = () => {
    if (!listening) {
      return
    }
    if (registered) {
      end()
    }
    else if (pending === 'began') {
      pending = 'ended'
    }
  }
  function unsubscribe(off: (listener: () => void) => void, listener: () => void) {
    try {
      off.call(host, listener)
    }
    catch {
      // 即使宿主解绑失败，也不再派发这局的中断事件。
    }
  }
  const detach = () => {
    listening = false
    unsubscribe(offAudioInterruptionBegin, onBegin)
    if (subscribedEnd) {
      unsubscribe(offAudioInterruptionEnd, onEnd)
    }
  }
  function commitRegistration() {
    // 注册失败时回滚监听，不把注册过程中的中断应用到其他游戏。
    registered = true
    if (pending !== 'none') {
      begin(pending === 'began')
    }
  }
  try {
    onAudioInterruptionBegin.call(host, onBegin)
    subscribedEnd = true
    onAudioInterruptionEnd.call(host, onEnd)
  }
  catch {
    detach()
    return
  }
  commitRegistration()
  return detach
}

interface AudioFocus {
  generation: number
  interrupted: boolean
  owners: Set<(before: number) => void>
  detach?: () => void
}

const audioFocusByHost = new WeakMap<MiniGameAudioInterruptionHost, AudioFocus>()

function joinAudioFocus(host: MiniGameAudioInterruptionHost, owner: (before: number) => void) {
  const current = audioFocusByHost.get(host)
  if (current) {
    current.owners.add(owner)
    return current
  }
  const focus: AudioFocus = { interrupted: false, generation: 0, owners: new Set([owner]) }
  audioFocusByHost.set(host, focus)
  focus.detach = watchInterruption(host, (ongoing) => {
    focus.interrupted = ongoing
    const generation = ++focus.generation
    focus.owners.forEach(stop => stop(generation))
  }, () => {
    focus.interrupted = false
  })
  return focus
}

function retire(voice: Voice) {
  voice.stop = undefined
  voice.report = undefined
}

function destroyOwned(audio: MiniGameAudio, src: string) {
  try {
    audio.destroy()
  }
  catch (error) {
    // eslint-disable-next-line no-console
    console.warn(`Could not release mini-game sound: ${src}`, error)
  }
}

export function createGameAudio(create: () => MiniGameAudio | undefined, isRunning: () => boolean, interruptionHost?: MiniGameAudioInterruptionHost, supportsVolume = true) {
  let active: Set<Voice> | undefined
  let idle: Voice | undefined
  let focus: AudioFocus | undefined
  let stopVersion = 0

  function canPlay(generation: number, version: number) {
    return version === stopVersion && !focus?.interrupted && generation === (focus?.generation ?? 0) && isRunning()
  }

  function release(voice: Voice, reuse: boolean) {
    active?.delete(voice)
    retire(voice)
    if (reuse) {
      // 仅保留最后一个自然结束的音效；不限制同时播放的数量。
      const previous = idle
      idle = voice
      if (previous) {
        destroyOwned(previous.audio, previous.src)
      }
    }
    else {
      if (idle === voice) {
        idle = undefined
      }
      destroyOwned(voice.audio, voice.src)
    }
  }

  const playSound: PlayMiniGameSound = (src, { loop = false, volume, onError } = {}) => {
    const generation = focus?.generation ?? 0
    const version = stopVersion
    if (!canPlay(generation, version)) {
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
      if (volume !== undefined) {
        if (typeof volume !== 'number' || !(volume >= 0 && volume <= 1)) {
          throw new RangeError('Mini-game sound volume must be between 0 and 1')
        }
        if (!supportsVolume) {
          throw new Error('Mini-game host does not support explicit sound volume')
        }
      }
      const cached = idle?.src === src && idle.generation === generation ? idle : undefined
      const audio = cached?.audio ?? create()
      if (!audio) {
        throw new Error('Mini-game host does not provide createInnerAudioContext')
      }
      if (!cached && !canPlay(generation, version)) {
        // 工厂可能同步停止音效或派发中断；尚未启动的旧请求也应取消。
        destroyOwned(audio, src)
        return
      }
      const clip = cached ?? { audio, src, generation }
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
        if (clip.stop !== stop) {
          return
        }
        audio.onError((error) => {
          const listener = clip.report
          if (clip.stop || idle === clip) {
            release(clip, false)
            listener?.(error)
          }
        })
        if (clip.stop !== stop) {
          return
        }
        audio.src = src
      }
      else {
        audio.stop()
      }
      if (clip.stop !== stop) {
        return
      }
      audio.loop = loop
      if (clip.stop !== stop) {
        return
      }
      if (supportsVolume) {
        audio.volume = volume ?? 1
      }
      if (clip.stop === stop) {
        audio.play()
      }
      return clip.stop === stop ? stop : undefined
    }
    catch (error) {
      if (!canPlay(generation, version)) {
        stop?.()
        return
      }
      if (voice && voice.stop !== stop) {
        throw error
      }
      stop?.()
      report(error)
    }
  }

  function stopAll(before = Infinity) {
    if (before === Infinity) {
      stopVersion++
    }
    const cached = idle && idle.generation < before ? idle : undefined
    if (cached) {
      idle = undefined
    }
    const retiring = active
    active = undefined
    if (retiring) {
      // 先分离待释放的实例；宿主回调可以恢复游戏并新建音效。
      for (const voice of retiring) {
        if (voice.generation < before) {
          retire(voice)
        }
        else {
          retiring.delete(voice)
          active ??= new Set()
          active.add(voice)
        }
      }
      for (const voice of retiring) {
        destroyOwned(voice.audio, voice.src)
      }
    }
    if (cached) {
      destroyOwned(cached.audio, cached.src)
    }
  }

  return {
    playSound,
    stopAll,
    attach() {
      if (interruptionHost) {
        focus = joinAudioFocus(interruptionHost, stopAll)
      }
    },
    dispose() {
      if (focus && interruptionHost) {
        focus.owners.delete(stopAll)
        if (focus.owners.size === 0) {
          audioFocusByHost.delete(interruptionHost)
          focus.detach?.()
        }
        focus = undefined
      }
      stopAll()
    },
  }
}
