import assert from 'node:assert/strict'
import { assertDormantGame } from './frameDemandCheck.mjs'

export function installSubpackageHarness() {
  const modules = new Map()
  window.registerGameSubpackage = (file, exports) => modules.set(file, exports)
  window.require = (file) => {
    if (!modules.has(file)) {
      throw new Error(`Mini-game module was accessed before loading: ${file}`)
    }
    return modules.get(file)
  }
  window.loadGameSubpackage = ({ name, success, fail }) => {
    const script = document.createElement('script')
    const file = `./${name}/game.js`
    script.src = file
    script.onload = () => {
      if (modules.has(file)) {
        window.gameSubpackageReady = name
        success()
      }
      else {
        fail(new Error(`Mini-game subpackage did not register: ${name}`))
      }
    }
    script.onerror = () => {
      window.gameSubpackageFailed = name
      fail(new Error(`Could not download mini-game subpackage: ${name}`))
    }
    document.head.append(script)
  }
}

export async function verifyDeferredRoof({ page, release, waitForImage, drive, play, frame, winningFrame, screenshot }) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.evaluate(() => window.advanceGame(1))
  await assertDormantGame(page, 'architecture before subpackage delivery')
  assert.equal(await page.evaluate(() => window.gameImage), undefined, 'no image starts before its package loads')
  const initial = await frame()
  await drive(play.slice(0, 1))
  assert.notEqual(await frame(), initial, 'the first build step works before the package is delivered')
  const pending = await page.screenshot()
  release()
  await waitForImage()
  await page.waitForFunction(() => window.pendingGameFrames() === 1, undefined, { polling: 20 })
  await page.evaluate(() => window.advanceGame(1))
  const ready = await page.screenshot(screenshot && { path: screenshot })
  assert.notDeepEqual(ready, pending, 'the native subpackage exposes the texture and changes actual game pixels')
  await assertDormantGame(page, 'architecture after subpackage delivery')
  await drive(play.slice(1))
  assert.equal(await frame(), winningFrame, 'late texture preserves the complete building journey')
}
