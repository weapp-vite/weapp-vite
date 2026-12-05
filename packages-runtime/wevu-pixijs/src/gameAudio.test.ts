import type { MiniGameAudio } from './gameAudio'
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
