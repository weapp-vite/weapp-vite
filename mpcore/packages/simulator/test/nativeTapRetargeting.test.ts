import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { launch } from '../src/testing'
import { nativeTapRetargetingCases, nativeTapRetargetingFiles } from './helpers/nativeTapRetargeting'

it.each(nativeTapRetargetingCases)('retargets a tap on $label to the visible node and marks in each receiver scope', async (scenario) => {
  const projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'mpcore-tap-retargeting-'))
  try {
    for (const [file, contents] of nativeTapRetargetingFiles) {
      const target = path.join(projectPath, file)
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, contents)
    }
    const session = await launch({ projectPath })
    try {
      const page = (await session.currentPage())!
      const [first, ...children] = scenario.path
      let button = (await page.$(first!))!
      for (const selector of children) {
        button = (await button.$(selector))!
      }
      await button.tap()
      expect(await page.callMethod('takeTaps')).toEqual(scenario.trace)
    }
    finally {
      await session.close()
    }
  }
  finally {
    fs.rmSync(projectPath, { recursive: true, force: true })
  }
})
