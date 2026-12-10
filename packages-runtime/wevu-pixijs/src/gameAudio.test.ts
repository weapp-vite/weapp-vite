import type { MiniGameAudio, MiniGameAudioInterruptionHost } from './gameAudio'
import { describe, expect, it, vi } from 'vitest'
import { createGameAudio } from './gameAudio'

function nativeAudio() {
  let end: (() => void) | undefined
  let error: ((value: unknown) => void) | undefined
  const audio = {
    src: '',
    loop: false,
    volume: 1,
    play: vi.fn(),
    stop: vi.fn(),
    destroy: vi.fn(),
    onEnded: (callback) => { end = callback },
    onError: (callback) => { error = callback },
  } satisfies MiniGameAudio
  return { audio, end: () => end?.(), fail: (value: unknown) => error?.(value) }
}

function interruptionFixture() {
  const begin = new Set<() => void>()
  const end = new Set<() => void>()
  const host = {
    onAudioInterruptionBegin: (listener: () => void) => { begin.add(listener) },
    offAudioInterruptionBegin: (listener: () => void) => { begin.delete(listener) },
    onAudioInterruptionEnd: (listener: () => void) => { end.add(listener) },
    offAudioInterruptionEnd: (listener: () => void) => { end.delete(listener) },
  } satisfies MiniGameAudioInterruptionHost
  return { host, begin, end, interrupt: () => begin.forEach(listener => listener()), resume: () => end.forEach(listener => listener()) }
}

describe('stopping game sounds', () => {
  it('retires only this game’s active and idle voices and allows fresh playback', () => {
    const native = interruptionFixture()
    const hit = nativeAudio()
    const loop = nativeAudio()
    const idle = nativeAudio()
    const next = nativeAudio()
    const other = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(hit.audio).mockReturnValueOnce(loop.audio).mockReturnValueOnce(idle.audio).mockReturnValueOnce(next.audio)
    const game = createGameAudio(create, () => true, native.host)
    const neighbor = createGameAudio(() => other.audio, () => true, native.host)
    const onError = vi.fn()
    game.attach()
    neighbor.attach()
    try {
      const oldStop = game.playSound('hit.wav', { onError })
      game.playSound('wind.wav', { loop: true })
      game.playSound('chime.wav')
      idle.end()
      neighbor.playSound('other.wav')
      game.stopAll()
      game.stopAll()
      hit.fail(new Error('late playback error'))
      oldStop?.()
      for (const clip of [hit, loop, idle]) {
        expect(clip.audio.destroy).toHaveBeenCalledOnce()
      }
      expect(onError).not.toHaveBeenCalled()
      expect(other.audio.destroy).not.toHaveBeenCalled()
      game.playSound('hit.wav')
      expect(next.audio.play).toHaveBeenCalledOnce()
    }
    finally {
      game.dispose()
      neighbor.dispose()
    }
  })

  it('does not play a request that is stopped inside its native factory', () => {
    const pending = nativeAudio()
    const subsequent = nativeAudio()
    const factory = vi.fn<() => MiniGameAudio>()
    const game = createGameAudio(factory, () => true)
    factory
      .mockImplementationOnce(() => {
        game.stopAll()
        return pending.audio
      })
      .mockReturnValueOnce(subsequent.audio)
    expect(game.playSound('before.wav')).toBeUndefined()
    expect(pending.audio.play).not.toHaveBeenCalled()
    expect(pending.audio.destroy).toHaveBeenCalledOnce()
    game.playSound('after.wav')
    expect(subsequent.audio.play).toHaveBeenCalledOnce()
    game.dispose()
  })

  it('keeps a newer request made while releasing the previous sounds', () => {
    const previous = nativeAudio()
    const next = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(previous.audio).mockReturnValueOnce(next.audio)
    const game = createGameAudio(create, () => true)
    previous.audio.destroy.mockImplementationOnce(() => {
      game.playSound('next.wav')
    })
    const staleStop = game.playSound('previous.wav', { loop: true })
    game.stopAll()
    staleStop?.()
    expect(next.audio.play).toHaveBeenCalledOnce()
    expect(next.audio.destroy).not.toHaveBeenCalled()
    game.stopAll()
    expect(previous.audio.destroy).toHaveBeenCalledOnce()
    expect(next.audio.destroy).toHaveBeenCalledOnce()
  })

  it.each(['native event', 'throw from play'] as const)('reports the original playback error when destroy also fails (%s)', (mode) => {
    const clip = nativeAudio()
    const next = nativeAudio()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const create = vi.fn().mockReturnValueOnce(clip.audio).mockReturnValueOnce(next.audio)
    const game = createGameAudio(create, () => true)
    const failure = new Error('decoder failed')
    const cleanup = new Error('host destroy failed')
    const onError = vi.fn()
    clip.audio.destroy.mockImplementationOnce(() => {
      throw cleanup
    })
    try {
      if (mode === 'throw from play') {
        clip.audio.play.mockImplementationOnce(() => {
          throw failure
        })
        expect(game.playSound('bad.wav', { onError })).toBeUndefined()
      }
      else {
        const stop = game.playSound('bad.wav', { onError })!
        clip.fail(failure)
        stop()
      }
      clip.fail(new Error('late decoder error'))
      expect(onError).toHaveBeenCalledExactlyOnceWith(failure)
      expect(onError.mock.calls[0][0]).toBe(failure)
      expect(warning).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('bad.wav'), cleanup)
      expect(clip.audio.destroy).toHaveBeenCalledOnce()

      game.playSound('next.wav')
      expect(next.audio.play).toHaveBeenCalledOnce()
    }
    finally {
      game.dispose()
      warning.mockRestore()
    }
  })

  it('does not turn a manual stop or idle eviction failure into a playback error', () => {
    const stopped = nativeAudio()
    const previous = nativeAudio()
    const next = nativeAudio()
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const create = vi.fn().mockReturnValueOnce(stopped.audio).mockReturnValueOnce(previous.audio).mockReturnValueOnce(next.audio)
    const game = createGameAudio(create, () => true)
    const onError = vi.fn()
    const cleanup = new Error('host destroy failed')
    function failCleanup() {
      throw cleanup
    }
    stopped.audio.destroy.mockImplementationOnce(failCleanup)
    previous.audio.destroy.mockImplementationOnce(failCleanup)
    try {
      const stop = game.playSound('stopped.wav', { onError })!
      stop()
      stop()
      game.playSound('previous.wav', { onError })
      previous.end()
      game.playSound('next.wav')
      next.end()
      game.playSound('next.wav')
      expect(next.audio.play).toHaveBeenCalledTimes(2)
      expect(previous.audio.destroy).toHaveBeenCalledOnce()
      expect(stopped.audio.destroy).toHaveBeenCalledOnce()
      expect(onError).not.toHaveBeenCalled()
      expect(warning.mock.calls).toEqual([
        [expect.stringContaining('stopped.wav'), cleanup],
        [expect.stringContaining('previous.wav'), cleanup],
      ])
    }
    finally {
      game.dispose()
      warning.mockRestore()
    }
  })
})

describe('native audio interruption', () => {
  it('drops active and idle voices without replaying them', () => {
    const native = interruptionFixture()
    const first = nativeAudio()
    const loop = nativeAudio()
    const idle = nativeAudio()
    const fresh = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(first.audio).mockReturnValueOnce(loop.audio).mockReturnValueOnce(idle.audio).mockReturnValueOnce(fresh.audio)
    const audio = createGameAudio(create, () => true, native.host)
    audio.attach()
    const stopFirst = audio.playSound('hit.wav')
    audio.playSound('motor.wav', { loop: true })
    audio.playSound('bird.wav')
    idle.end()
    native.interrupt()
    native.interrupt()
    stopFirst?.()
    first.end()
    expect(audio.playSound('blocked.wav')).toBeUndefined()
    expect(create).toHaveBeenCalledTimes(3)
    for (const clip of [first, loop, idle]) {
      expect(clip.audio.destroy).toHaveBeenCalledOnce()
      expect(clip.audio.play).toHaveBeenCalledOnce()
    }
    native.resume()
    expect(fresh.audio.play).not.toHaveBeenCalled()
    audio.playSound('bird.wav')
    expect(fresh.audio.play).toHaveBeenCalledOnce()
    audio.dispose()
  })

  it.each([false, true])('drops a request when its factory interrupts playback (immediate end: %s)', (ended) => {
    const native = interruptionFixture()
    const clip = nativeAudio()
    const audio = createGameAudio(() => {
      native.interrupt()
      if (ended) {
        native.resume()
      }
      return clip.audio
    }, () => true, native.host)
    audio.attach()
    expect(audio.playSound('hit.wav')).toBeUndefined()
    expect(clip.audio.destroy).toHaveBeenCalledOnce()
    expect(clip.audio.play).not.toHaveBeenCalled()
    audio.dispose()
  })

  it('rolls back a partial registration without touching unrelated listeners', () => {
    const native = interruptionFixture()
    const listen = native.host.onAudioInterruptionEnd
    const external = vi.fn()
    native.begin.add(external)
    let staleBegin: (() => void) | undefined
    native.host.onAudioInterruptionEnd = (listener) => {
      staleBegin = [...native.begin].find(callback => callback !== external)
      staleBegin?.()
      listen(listener)
      throw new Error('unsupported subscription')
    }
    const clip = nativeAudio()
    const audio = createGameAudio(() => clip.audio, () => true, native.host)
    audio.attach()
    audio.playSound('hit.wav')
    staleBegin?.()
    native.interrupt()
    expect(clip.audio.play).toHaveBeenCalledOnce()
    expect(clip.audio.destroy).not.toHaveBeenCalled()
    expect(native.begin).toEqual(new Set([external]))
    expect(native.end.size).toBe(0)
    expect(external).toHaveBeenCalledOnce()
    audio.dispose()
  })

  it.each(['began', 'ended', 'failed'])('applies interruptions received during registration only after success (%s)', (mode) => {
    const native = interruptionFixture()
    const predecessor = nativeAudio()
    const next = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(predecessor.audio).mockReturnValueOnce(next.audio)
    const second = createGameAudio(create, () => true, native.host)
    const listen = native.host.onAudioInterruptionEnd
    native.host.onAudioInterruptionEnd = (listener) => {
      listen(listener)
      second.attach()
      second.playSound('during-setup.wav')
      native.interrupt()
      if (mode === 'ended') {
        native.resume()
      }
      if (mode === 'failed') {
        throw new Error('unsupported subscription')
      }
    }
    const first = createGameAudio(() => undefined, () => true, native.host)
    first.attach()
    if (mode === 'failed') {
      expect(predecessor.audio.destroy).not.toHaveBeenCalled()
      expect(native.begin.size).toBe(0)
      expect(native.end.size).toBe(0)
    }
    else {
      expect(predecessor.audio.destroy).toHaveBeenCalledOnce()
      if (mode === 'began') {
        expect(second.playSound('blocked.wav')).toBeUndefined()
        expect(create).toHaveBeenCalledTimes(1)
        native.resume()
      }
    }
    second.playSound('explicit.wav')
    expect(next.audio.play).toHaveBeenCalledOnce()
    first.dispose()
    second.dispose()
  })

  it('releases only the voices present when bulk teardown starts', () => {
    const retiring = nativeAudio()
    const next = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(retiring.audio).mockReturnValueOnce(next.audio)
    const audio = createGameAudio(create, () => true)
    let stopNew: (() => void) | undefined
    retiring.audio.destroy.mockImplementation(() => {
      stopNew = audio.playSound('new.wav')
    })
    audio.playSound('old.wav')
    audio.stopAll()
    expect(retiring.audio.destroy).toHaveBeenCalledOnce()
    expect(next.audio.play).toHaveBeenCalledOnce()
    expect(next.audio.destroy).not.toHaveBeenCalled()
    stopNew?.()
    expect(next.audio.destroy).toHaveBeenCalledOnce()
    audio.dispose()
  })

  it('shares one observed interruption across simultaneous games on the same host', () => {
    const { host, begin, end, interrupt, resume } = interruptionFixture()
    const first = createGameAudio(() => nativeAudio().audio, () => true, host)
    const next = nativeAudio()
    const create = vi.fn(() => next.audio)
    first.attach()
    interrupt()
    const second = createGameAudio(create, () => true, host)
    second.attach()
    expect(second.playSound('blocked.wav')).toBeUndefined()
    expect(create).not.toHaveBeenCalled()
    expect(begin.size).toBe(1)
    first.dispose()
    expect(begin.size).toBe(1)
    resume()
    second.playSound('next.wav')
    expect(next.audio.play).toHaveBeenCalledOnce()
    second.dispose()
    expect(begin.size).toBe(0)
    expect(end.size).toBe(0)
  })

  it('invalidates all old stop handles before a native destroy can call another stop handle', () => {
    const native = interruptionFixture()
    const first = nativeAudio()
    const second = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(first.audio).mockReturnValueOnce(second.audio)
    const audio = createGameAudio(create, () => true, native.host)
    audio.attach()
    audio.playSound('first.wav')
    const stopSecond = audio.playSound('second.wav')
    first.audio.destroy.mockImplementation(() => stopSecond?.())
    native.interrupt()
    expect(first.audio.destroy).toHaveBeenCalledOnce()
    expect(second.audio.destroy).toHaveBeenCalledOnce()
    audio.dispose()
  })

  it('does not continue configuring a context interrupted while registering its callbacks', () => {
    const native = interruptionFixture()
    const clip = nativeAudio()
    clip.audio.onError = () => native.interrupt()
    const setSource = vi.fn(() => {
      throw new Error('Used a disposed audio context')
    })
    Object.defineProperty(clip.audio, 'src', { get: () => '', set: setSource })
    const audio = createGameAudio(() => clip.audio, () => true, native.host)
    audio.attach()
    expect(audio.playSound('hit.wav')).toBeUndefined()
    expect(setSource).not.toHaveBeenCalled()
    expect(clip.audio.play).not.toHaveBeenCalled()
    expect(clip.audio.destroy).toHaveBeenCalledOnce()
    audio.dispose()
  })

  it('preserves a new playback requested during another game’s interruption cleanup', () => {
    const native = interruptionFixture()
    const firstClip = nativeAudio()
    const retired = nativeAudio()
    const fresh = nativeAudio()
    const first = createGameAudio(() => firstClip.audio, () => true, native.host)
    const create = vi.fn().mockReturnValueOnce(retired.audio).mockReturnValueOnce(fresh.audio)
    const second = createGameAudio(create, () => true, native.host)
    first.attach()
    second.attach()
    first.playSound('first.wav')
    second.playSound('same.wav')
    retired.end()
    firstClip.audio.destroy.mockImplementation(() => {
      native.resume()
      second.playSound('same.wav')
    })
    native.interrupt()
    expect(retired.audio.play).toHaveBeenCalledOnce()
    expect(retired.audio.destroy).toHaveBeenCalledOnce()
    expect(fresh.audio.play).toHaveBeenCalledOnce()
    expect(fresh.audio.destroy).not.toHaveBeenCalled()
    first.dispose()
    second.dispose()
  })
})

describe('game sound playback', () => {
  it('plays the same clip twice independently and only releases each playback once', () => {
    const first = nativeAudio()
    const second = nativeAudio()
    const create = vi.fn().mockReturnValueOnce(first.audio).mockReturnValueOnce(second.audio)
    const { playSound, stopAll } = createGameAudio(create, () => true)
    const stopFirst = playSound('assets/hit.wav', { volume: 0.35 })
    const stopSecond = playSound('assets/hit.wav', { loop: true })
    expect(first.audio).toMatchObject({ src: 'assets/hit.wav', loop: false, volume: 0.35 })
    expect(second.audio).toMatchObject({ src: 'assets/hit.wav', loop: true, volume: 1 })
    expect(first.audio.play).toHaveBeenCalledOnce()
    expect(second.audio.play).toHaveBeenCalledOnce()
    first.end()
    stopFirst?.()
    expect(first.audio.destroy).not.toHaveBeenCalled()
    expect(second.audio.destroy).not.toHaveBeenCalled()
    stopSecond?.()
    second.end()
    stopAll()
    expect(second.audio.destroy).toHaveBeenCalledOnce()
    expect(first.audio.destroy).toHaveBeenCalledOnce()
  })

  it('reuses the finished clip from the start, resetting options without letting old handles stop it', () => {
    const clip = nativeAudio()
    const create = vi.fn(() => clip.audio)
    const { playSound, stopAll } = createGameAudio(create, () => true)
    const stopFirst = playSound('assets/hit.wav', { volume: 0.35 })
    clip.end()
    playSound('assets/hit.wav')
    stopFirst?.()
    expect(create).toHaveBeenCalledOnce()
    expect(clip.audio.play).toHaveBeenCalledTimes(2)
    expect(clip.audio.stop).toHaveBeenCalledOnce()
    expect(clip.audio.volume).toBe(1)
    expect(clip.audio.destroy).not.toHaveBeenCalled()
    clip.end()
    stopAll()
    expect(clip.audio.destroy).toHaveBeenCalledOnce()
  })

  it('releases a failed decode and reports its native error, ignoring delayed events', () => {
    const clip = nativeAudio()
    const report = vi.fn()
    const failure = { errCode: 10004, errMsg: 'format not supported' }
    const { playSound } = createGameAudio(() => clip.audio, () => true)
    const stop = playSound('assets/hit.wav', { onError: report })
    clip.fail(failure)
    clip.fail(failure)
    stop?.()
    expect(clip.audio.destroy).toHaveBeenCalledOnce()
    expect(report.mock.calls).toEqual([[failure]])
  })

  it('releases a context if native play throws and does not block a later play', () => {
    const broken = nativeAudio()
    const working = nativeAudio()
    const failure = new Error('no decoder')
    broken.audio.play.mockImplementationOnce(() => {
      throw failure
    })
    const create = vi.fn().mockReturnValueOnce(broken.audio).mockReturnValueOnce(working.audio)
    const { playSound } = createGameAudio(create, () => true)
    const report = vi.fn()
    expect(playSound('bad.wav', { onError: report })).toBeUndefined()
    expect(broken.audio.destroy).toHaveBeenCalledOnce()
    expect(report).toHaveBeenCalledWith(failure)
    const stop = playSound('good.wav')
    expect(working.audio.play).toHaveBeenCalledOnce()
    stop?.()
    expect(working.audio.destroy).toHaveBeenCalledOnce()
  })

  it('rejects invalid sources and volumes before allocating native audio and reports unavailable audio', () => {
    const create = vi.fn(() => undefined)
    const { playSound } = createGameAudio(create, () => true)
    const report = vi.fn()
    expect(playSound('', { onError: report })).toBeUndefined()
    expect(playSound('hit.wav', { volume: Number.NaN, onError: report })).toBeUndefined()
    expect(create).not.toHaveBeenCalled()
    expect(playSound('hit.wav', { onError: report })).toBeUndefined()
    expect(report.mock.calls).toEqual([[expect.any(TypeError)], [expect.any(RangeError)], [expect.objectContaining({ message: expect.stringContaining('createInnerAudioContext') })]])
  })
})
