export function installAudioHarness() {
  window.gameAudioHistory = []
  window.createNativeGameAudio = () => {
    const media = new Audio()
    const record = { plays: 0, ends: 0, endedAt: 0, destroyed: false, error: '' }
    window.gameAudioHistory.push(record)
    media.addEventListener('playing', () => {
      record.plays++
      window.onGameAudioPlaying?.()
    })
    media.addEventListener('ended', () => {
      record.ends++
      record.endedAt = media.currentTime
    })
    let onError
    const report = (error) => {
      if (!record.destroyed) {
        record.error = String(error?.message ?? error)
        onError?.(error)
      }
    }
    media.addEventListener('error', () => report(media.error))
    return {
      get src() { return media.src },
      set src(value) { media.src = value },
      get loop() { return media.loop },
      set loop(value) { media.loop = value },
      get volume() { return media.volume },
      set volume(value) { media.volume = value },
      play: () => { void media.play().catch(report) },
      stop() {
        media.pause()
        media.currentTime = 0
      },
      onEnded: callback => media.addEventListener('ended', callback),
      onError: (callback) => { onError = callback },
      destroy() {
        record.destroyed = true
        media.pause()
        media.removeAttribute('src')
        media.load()
      },
    }
  }
}

export async function waitForHitAudio(page, plays) {
  try {
    await page.waitForFunction(plays => window.gameAudioHistory.length === 2
      && window.gameAudioHistory.every(record => record.plays >= 1 && record.plays === record.ends && record.endedAt >= 0.15)
      && window.gameAudioHistory.reduce((total, record) => total + record.ends, 0) === plays
      && window.gameAudioHistory.filter(record => record.destroyed).length === 1, plays, { polling: 25, timeout: 3000 })
  }
  catch (error) {
    const playback = await page.evaluate(() => window.gameAudioHistory)
    throw new Error(`Training audio did not complete ${plays} plays: ${JSON.stringify(playback)}`, { cause: error })
  }
}
