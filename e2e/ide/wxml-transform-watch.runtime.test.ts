import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import { access, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { launchAutomator } from '../utils/automator'
import { startDevProcess } from '../utils/dev-process'
import { createDevProcessEnv } from '../utils/dev-process-env'
import { createDomAcceptance } from '../utils/domAcceptance'
import { replaceFileByRename } from '../utils/hmr-helpers'
import { createWxmlTransformProject } from '../utils/wxmlTransformProject'

describe.each([false, true])('WXML dependency watch recovery runtime (outside project: %s)', { concurrent: false }, (externalRules) => {
  let project: string
  let dev: ReturnType<typeof startDevProcess> | undefined
  let host: MiniProgram | undefined
  const kinds = ['native', 'vue']

  // 产物恢复必须先完成；惰性创建后同一 suite 的两个页面复用唯一宿主。
  async function ensureHost() {
    host ??= await launchAutomator({ projectPath: project, warmupRoute: '/pages/native/index', warmupRootSelectors: ['#transform-root'] }) as MiniProgram
    return host
  }

  async function templates() {
    return Promise.all(kinds.map(kind => readFile(path.join(project, `dist/pages/${kind}/index.wxml`), 'utf8').catch(() => '')))
  }

  async function waitForRule(label: string) {
    await vi.waitFor(async () => {
      expect((await templates()).every(code => code.includes(`data-rule="${label}"`))).toBe(true)
    }, { timeout: 45_000 })
  }

  beforeAll(async () => {
    project = await createWxmlTransformProject(externalRules)
    const root = path.resolve(import.meta.dirname, '../..')
    dev = startDevProcess(process.execPath, [path.join(root, 'packages/weapp-vite/bin/weapp-vite.js'), 'dev', '--non-interactive'], {
      cwd: project,
      // 当前 macOS 主机的 native fs.watch/FSEvents 不产生事件；使用生产支持的 polling 后端验证同一恢复语义。
      env: createDevProcessEnv(),
      all: true,
    })
    await dev.waitForInitialBuild()
    await waitForRule('initial')
  }, 180_000)

  afterAll(async () => {
    await host?.close()
    await dev?.stop()
    if (project) {
      await rm(externalRules ? path.dirname(project) : project, { recursive: true, force: true })
    }
  }, 60_000)

  it('renders restored dependency attributes and keeps events in native and Vue pages', async (context) => {
    const acceptance = createDomAcceptance(context, 'e2e-apps/github-issues/fixtures/wxml-transform', kinds.map(kind => ({
      id: kind,
      route: `/pages/${kind}/index`,
      action: '验证外部依赖删除后自然重建恢复的模板与点击事件',
      nodes: [{ selector: '#renamed', text: 'renamed', attributes: { 'data-rule': 'restored' } }, { selector: '#result', text: '1:track' }],
      expectedErrors: kind === 'native' ? [{ source: 'build', level: 'error', channel: 'dev-process', text: '[error] Build failed with 1 error:', count: 1 }] : [],
    })))
    context.onTestFailed(() => {
      process.stdout.write(dev!.getOutput().slice(-12_000))
    })
    const rules = path.join(project, externalRules ? '../transform-rules.json' : 'transform-rules.json')
    await replaceFileByRename(rules, JSON.stringify({ label: 'changed' }))
    await waitForRule('changed')
    const validTemplates = await templates()
    await acceptance.act('native', async () => {
      const outputOffset = dev!.getOutput().length
      await rm(rules)
      await expect.poll(() => dev!.getOutput().slice(outputOffset), { timeout: 45_000 }).toMatch(/ENOENT[^\n]*transform-rules\.json/)
      expect(await templates()).toEqual(validTemplates)
      await replaceFileByRename(rules, JSON.stringify({ label: 'restored' }))
      await waitForRule('restored')
      await dev!.stop()
    })
    // 验证自然 watch 恢复产物的运行时语义，不把重新启动宿主称为页面热更新。
    for (const kind of kinds) {
      for (const extension of ['js', 'json', 'wxml']) {
        await access(path.join(project, `dist/pages/${kind}/index.${extension}`))
      }
    }
    const session = await ensureHost()
    for (const kind of kinds) {
      const page = await session.reLaunch(`/pages/${kind}/index`)
      await (await page.$('#tap'))?.tap()
      await acceptance.check(kind, session, page)
    }
  }, 180_000)
})
