import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import process from 'node:process'
import { fs } from '@weapp-core/shared/node'
import path from 'pathe'
import { afterAll, describe, expect, it } from 'vitest'
import { launchAutomator } from '../utils/automator'
import { closeAutoRoutesTopologyResources, createAutoRoutesTopologyDiagnostics } from '../utils/autoRoutesTopologyDiagnostics'
import { runWeappViteBuildWithLogCapture } from '../utils/buildLog'
import { startDevProcess } from '../utils/dev-process'
import { createDevProcessEnv } from '../utils/dev-process-env'
import { createDevBuildCompletion } from '../utils/devBuildCompletion'
import { createDomAcceptance } from '../utils/domAcceptance'
import { createIssue1015Project } from '../utils/issue1015Project'

const CLI_PATH = path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js')
const APP_ROOT = path.resolve(import.meta.dirname, '../../e2e-apps/auto-routes-define-app-json')
const HOME_ROUTE = '/pages/home/index'
export const AUTO_ROUTES_VARIANT_ENV = 'WEAPP_VITE_E2E_AUTO_ROUTES_VARIANT'
const requestedVariant = process.env[AUTO_ROUTES_VARIANT_ENV]
if (requestedVariant !== undefined && requestedVariant !== 'route-links' && requestedVariant !== 'topology') {
  throw new Error(`Unknown auto-routes variant: ${requestedVariant}`)
}
const ROUTES = [
  'pages/dashboard/index',
  'pages/detail/index',
  'pages/home/index',
  'pages/logs/index',
  'subpackages/lab/pages/state-playground/index',
  'subpackages/marketing/pages/campaign/index',
]
let miniProgram: Awaited<ReturnType<typeof launchAutomator>> | undefined

// 两个 suite 使用不同项目；每个项目只启动一次，后续页面共用 reLaunch。
async function launchAutoRoutesProject(projectPath: string, warmupRoute: string, warmupRootSelectors: string[], direct = false) {
  return await launchAutomator({ projectPath, warmupRoute, warmupRootSelectors, ...(direct ? { bridgeProjectMode: 'direct' as const } : {}) })
}

async function getSharedMiniProgram() {
  if (!miniProgram) {
    await fs.remove(path.join(APP_ROOT, 'dist'))
    await runWeappViteBuildWithLogCapture({ cliPath: CLI_PATH, projectRoot: APP_ROOT, platform: 'weapp', label: 'ide:auto-routes-define-app-json' })
    miniProgram = await launchAutoRoutesProject(APP_ROOT, HOME_ROUTE, ['#auto-routes-home'])
  }
  return miniProgram
}

describe.skipIf(requestedVariant === 'topology')('auto-routes define app json runtime (weapp e2e)', { concurrent: false }, () => {
  afterAll(async () => {
    await miniProgram?.close()
  })

  it('renders routeLinks for home page with main package and subpackage routes', async (context) => {
    const acceptance = createDomAcceptance(context, 'e2e-apps/auto-routes-define-app-json', [{
      id: 'route-links',
      route: HOME_ROUTE,
      action: 'reLaunch home and inspect all generated navigation links',
      nodes: [
        { selector: '.title', text: 'auto-routes 导航中心' },
        { selector: '.meta', text: '主包页面：4，总入口：6' },
        { selector: 'navigator', count: 6 },
        ...ROUTES.map(route => ({
          selector: `navigator[url="/${route}${route === 'pages/detail/index' ? '?id=42&from=home' : ''}"] .link-path`,
          text: route,
        })),
      ],
    }])
    const miniProgram = await getSharedMiniProgram()
    const page = await miniProgram.reLaunch(HOME_ROUTE)
    await acceptance.check('route-links', miniProgram, page)
    const routeLinks = await page.data('routeLinks') as Array<{ route: string }>
    expect(routeLinks.map(item => item.route).sort()).toEqual([...ROUTES].sort())
  })
})

describe.skipIf(requestedVariant === 'route-links')('classic automatic route topology output runtime', { concurrent: false }, () => {
  const route = 'pages/topology-added/index'
  const vueRoute = 'pages/topology-vue/index'
  let project: string
  let dev: ReturnType<typeof startDevProcess> | undefined
  let host: Awaited<ReturnType<typeof launchAutomator>> | undefined
  let diagnostics: ReturnType<typeof createAutoRoutesTopologyDiagnostics> | undefined

  async function prepareTopologyProject() {
    project = await createIssue1015Project()
    const appSource = path.join(project, 'src/app.vue')
    const originalApp = await readFile(appSource, 'utf8')
    await writeFile(appSource, originalApp
      .replace('<script setup>', '<script setup>\nimport { pages } from "weapp-vite/auto-routes"')
      .replace('pages: [\'pages/issue-1015/index\']', 'pages'))
    const privateConfigPath = path.join(project, 'project.private.config.json')
    const privateConfig = JSON.parse(await readFile(privateConfigPath, 'utf8')) as {
      condition: { miniprogram: { list: unknown[] } }
    }
    for (const pathName of [route, vueRoute]) {
      privateConfig.condition.miniprogram.list.push({ name: `automatic route topology ${pathName}`, pathName, query: '', scene: null })
    }
    await writeFile(privateConfigPath, JSON.stringify(privateConfig))
    const profilePath = path.join(project, 'hmr-profile.jsonl')
    dev = startDevProcess(process.execPath, [CLI_PATH, 'dev', '--non-interactive'], {
      cwd: project,
      env: { ...createDevProcessEnv(), WEAPP_GITHUB_ISSUE_1015_HMR_RUNTIME: 'classic', WEAPP_VITE_HMR_PROFILE_JSON: profilePath },
    })
    diagnostics = createAutoRoutesTopologyDiagnostics({ project, profilePath, routes: [route, vueRoute], getDevOutput: () => dev!.getOutput() })
    await dev.waitForInitialBuild()

    const marker = 'automatic-route-app-script-updated'
    const readTopologyOutputs = async () => {
      const config = JSON.parse(await readFile(path.join(project, 'dist/app.json'), 'utf8')) as { pages: string[] }
      const outputs = await Promise.all([route, vueRoute].flatMap(pageRoute => ['js', 'json', 'wxml'].map(extension => access(path.join(project, `dist/${pageRoute}.${extension}`))
        .then(() => true, (error) => {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
            throw error
          }
          return false
        }))))
      const app = await readFile(path.join(project, 'dist/app.js'), 'utf8')
      return { registered: [route, vueRoute].map(pageRoute => config.pages.includes(pageRoute)), outputs, appUpdated: app.includes(marker) }
    }
    const appPublication = createDevBuildCompletion(dev, { completed: '小程序已重新构建', source: { file: appSource, profilePath } })
    await writeFile(appSource, (await readFile(appSource, 'utf8')).replace('</script>', `console.log('${marker}')\n</script>`))
    await appPublication.wait()
    await expect.poll(async () => (await readFile(path.join(project, 'dist/app.js'), 'utf8')).includes(marker), { timeout: 30_000 }).toBe(true)
    const directory = path.join(project, 'src/pages/topology-added')
    const vueDirectory = path.join(project, 'src/pages/topology-vue')
    for (const stage of ['added', 'removed', 'restored']) {
      diagnostics.record(stage, 'begin')
      const present = stage !== 'removed'
      const publication = createDevBuildCompletion(dev, {
        completed: '小程序已重新构建',
        source: { file: path.join(vueDirectory, 'index.vue'), profilePath },
      })
      diagnostics.record(stage, 'publication-captured')
      try {
        if (present) {
          // 先在项目外完整生成两个路由目录，再一次性 rename，避免目录 watcher 读到半写入的 JSON。
          const stagingRoot = await mkdtemp(path.join(path.dirname(project), 'issue-1015-topology-stage-'))
          try {
            const stagedDirectory = path.join(stagingRoot, 'topology-added')
            const stagedVueDirectory = path.join(stagingRoot, 'topology-vue')
            await mkdir(stagedDirectory, { recursive: true })
            await writeFile(path.join(stagedDirectory, 'index.json'), '{}\n')
            await writeFile(path.join(stagedDirectory, 'index.wxml'), '<view id="topology-result">{{message}}</view>\n')
            await writeFile(path.join(stagedDirectory, 'index.js'), `Page({ data: { message: '${stage}' } })\n`)
            await mkdir(stagedVueDirectory, { recursive: true })
            await writeFile(path.join(stagedVueDirectory, 'index.vue'), `<template><view id="topology-vue-result">${stage}</view></template>\n`)
            await rename(stagedDirectory, directory)
            await rename(stagedVueDirectory, vueDirectory)
          }
          finally {
            await rm(stagingRoot, { recursive: true, force: true })
          }
        }
        else {
          await rm(directory, { recursive: true })
          await rm(vueDirectory, { recursive: true })
        }
        // 不触碰 App 触发补偿构建；只靠本轮页面源文件变化发布路由和完整页面。
        await publication.wait()
        diagnostics.record(stage, 'publication-complete')
        // emptyOutDir 的中间态不能算删除完成，App 脚本也必须随完整产物恢复。
        await expect.poll(readTopologyOutputs, { timeout: 30_000 }).toEqual({ registered: [present, present], outputs: Array.from({ length: 6 }).fill(present), appUpdated: true })
        diagnostics.record(stage, 'complete')
      }
      catch (error) {
        diagnostics.record(stage, 'failure')
        await diagnostics.captureFailure(stage, error)
        throw error
      }
    }
    try {
      // 三轮动态发布已经逐轮验证；新 AppService 只读取停止写出后的最终恢复产物。
      // stop 会等待在途构建，但可能取消未开始的重复通知，不能视为消费全部通知的证明。
      await dev.stop()
      expect(dev.getBuildErrors()).toEqual([])
      expect(await readTopologyOutputs()).toEqual({ registered: [true, true], outputs: Array.from({ length: 6 }).fill(true), appUpdated: true })
      diagnostics.record('restored', 'outputs-frozen')
      // 路由拓扑改变需要完整 AppService 装载；两种 provider 共用最终恢复产物，不重复启动 IDE。
      host = await launchAutoRoutesProject(project, `/${route}`, ['#topology-result'], true)
    }
    catch (error) {
      await diagnostics.captureFailure('runtime-launch', error)
      throw error
    }
  }

  afterAll(async () => {
    await closeAutoRoutesTopologyResources({ host, dev, diagnostics, project })
  }, 60_000)

  it('renders the restored page and keeps the original page reachable', async (context) => {
    const acceptance = createDomAcceptance(context, 'e2e-apps/github-issues/fixtures/issue-1015', [
      { id: 'topology-restored', route: `/${route}`, action: '打开仅由自动路由恢复的原生页面', nodes: [{ selector: '#topology-result', text: 'restored' }] },
      { id: 'topology-vue-restored', route: '/pages/topology-vue/index', action: '打开删除缓存后重新恢复的 Vue 页面', nodes: [{ selector: '#topology-vue-result', text: 'restored' }] },
      { id: 'topology-original', route: '/pages/issue-1015/index', action: '返回原有页面验证路由共存', nodes: [{ selector: '#issue-1015-state', text: 'external css vars initial' }] },
    ])
    await prepareTopologyProject()
    try {
      await acceptance.check('topology-restored', host!, await host!.reLaunch(`/${route}`))
      await acceptance.check('topology-vue-restored', host!, await host!.reLaunch(`/${vueRoute}`))
      await acceptance.check('topology-original', host!, await host!.reLaunch('/pages/issue-1015/index'))
    }
    catch (error) {
      await diagnostics!.captureFailure('runtime-restored', error)
      throw error
    }
  }, 180_000)
})
