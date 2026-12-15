import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { expect } from 'vitest'
import { componentScenarios } from '../../e2e-apps/uview-plus-compat/src/scenarios'
import { defineComponentLibraryWebSuite } from '../component-library/webSuite'

defineComponentLibraryWebSuite({
  appRoot: 'e2e-apps/uview-plus-compat',
  baselineRoot: 'e2e/web-runtime/baselines/uview-plus-compat/web',
  componentFilterEnv: 'UVIEW_PLUS_COMPONENT_FILTER',
  defaultPort: 5183,
  expectedCount: 139,
  outputRoot: '.tmp/uview-plus-compat/web',
  portEnv: 'UVIEW_PLUS_WEB_E2E_PORT',
  async prepareContext(context, appRoot) {
    const require = createRequire(path.join(appRoot, 'package.json'))
    const font = await readFile(require.resolve('uview-plus/components/u-icon/upicon.ttf'))
    // 使用锁文件对应组件包内的真实字体，精确替代同一字体的 CDN 请求。
    await context.route('https://at.alicdn.com/t/font_2225171_8kdcwk4po24.ttf', route => route.fulfill({
      body: font,
      contentType: 'font/ttf',
    }))
  },
  progressEnv: 'UVIEW_PLUS_E2E_PROGRESS',
  progressLabel: 'uview-plus-web',
  scenarios: componentScenarios,
  serverPortEnv: 'UVIEW_PLUS_WEB_PORT',
  suiteName: 'uview-plus 3.8.130 Web 全组件兼容',
  updateBaselinesEnv: 'UVIEW_PLUS_UPDATE_BASELINES',
  async verifyRendered(page, scenario) {
    if (scenario.component === 'up-short-video') {
      // 单帧素材循环到开头时 readyState 会退回 HAVE_METADATA；已呈现的帧不会再次触发首帧回调。
      const player = page.locator('#e2e-target video')
      await expect.poll(() => player.evaluate((element) => {
        const { totalVideoFrames, droppedVideoFrames } = (element as HTMLVideoElement).getVideoPlaybackQuality()
        return totalVideoFrames - droppedVideoFrames
      }), { timeout: 8_000, message: 'up-short-video: 播放器尚未输出首帧' }).toBeGreaterThan(0)
    }
    if (scenario.component === 'up-video') {
      // 播放器可能连续数帧都是黑屏，等首帧解码后再比对视觉基线。
      const player = page.locator('#e2e-target video')
      await expect.poll(() => player.evaluate((element) => {
        const video = element as HTMLVideoElement
        return video.readyState >= video.HAVE_CURRENT_DATA
      }), { timeout: 8_000, message: 'up-video: 首帧未就绪' }).toBe(true)
    }
    if (scenario.component === 'up-barcode') {
      // 横向扫描条码主体，确认真实画布中存在交替黑白条纹，避免空画布基线掩盖绘制失败。
      await expect.poll(() => page.locator('#e2e-component canvas').first().evaluate((element) => {
        const canvas = element as HTMLCanvasElement
        const context = canvas.getContext('2d')
        if (!context || !canvas.width || !canvas.height) {
          return 0
        }
        const row = context.getImageData(0, Math.floor(canvas.height / 3), canvas.width, 1).data
        let transitions = 0
        let previous = false
        for (let offset = 0; offset < row.length; offset += 4) {
          const dark = row[offset + 3]! > 128
            && row[offset]! < 128 && row[offset + 1]! < 128 && row[offset + 2]! < 128
          if (offset > 0 && dark !== previous) {
            transitions++
          }
          previous = dark
        }
        return transitions
      })).toBeGreaterThan(40)
    }
    if (scenario.component === 'up-icon') {
      expect(await page.evaluate(() => Array.from(document.fonts).some(
        font => font.family === 'uicon-iconfont' && font.status === 'loaded',
      ))).toBe(true)
    }
  },
})
