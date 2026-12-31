import type { RolldownWatcher } from 'rolldown'
import type { InlineConfig } from 'vite'
import { readFileSync } from 'node:fs'
import { access, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { set } from '@weapp-core/shared'
import { build, createServer } from 'vite'
import { afterEach, expect, it } from 'vitest'
import { weapp } from '../src/vite'

const roots: string[] = []
const fixtureRoot = path.resolve(import.meta.dirname, '../../../e2e-apps/react-runtime-spike')
const entriesSource = path.resolve(import.meta.dirname, '../../../e2e-apps/github-issues/fixtures/react-tsx-entries/src')
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture(srcRoot = 'src', source = path.join(fixtureRoot, 'src')) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-react-host-'))
  roots.push(root)
  await cp(source, path.join(root, srcRoot), { recursive: true })
  for (const file of ['package.json', 'project.config.json', 'project.private.config.json']) {
    await cp(path.join(fixtureRoot, file), path.join(root, file))
  }
  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8')) as {
    dependencies: Record<string, string>
  }
  // Windows 整目录 junction 会破坏包内的相对 workspace 链接，逐依赖保留真实目标。
  for (const name of Object.keys(manifest.dependencies)) {
    const target = path.join(root, 'node_modules', name)
    await mkdir(path.dirname(target), { recursive: true })
    await symlink(await realpath(path.join(fixtureRoot, 'node_modules', name)), target, 'junction')
  }
  // 先验证夹具入口可读，不把缺失依赖伪装成 Vite/React 转换失败。
  await access(path.join(root, 'node_modules/@weapp-vite/react/dist/index.mjs'))
  const config: InlineConfig = {
    root,
    configFile: false,
    plugins: [weapp()],
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    weapp: { srcRoot, npm: { enable: false }, react: { compiler: false, renderMode: 'auto', devWarnings: false }, hmr: { runtime: 'classic' } },
    build: { minify: true },
    server: { middlewareMode: true, watch: { usePolling: true, interval: 50, binaryInterval: 50 } },
  }
  const read = (file: string) => readFile(path.join(root, 'dist', file), 'utf8')
  return { root, config, read }
}

it.each(['src', 'miniprogram'])('builds mixed React pages and native/Wevu bridges from %s', async (srcRoot) => {
  const { config, read } = await fixture(srcRoot)
  await build(config)
  expect(JSON.parse(await read('app.json')).pages).toEqual(expect.arrayContaining(['pages/index/index', 'pages/static/index', 'pages/interop/index']))
  expect(await read('pages/static/index.wxml')).toContain('weapp-vite React static bindings')
  expect(await read('runtime/base.wxml')).toContain('react_root')
  expect(JSON.parse(await read('pages/interop/index.json')).usingComponents).toBeDefined()
  expect(await read('pages/static/index.js')).not.toContain('/@vite/client')
}, 30_000)

/** 执行构建产物并收集原生注册选项，验证模板与运行时能配合工作。 */
function createHost(root: string) {
  const registered: { app?: Record<string, any>, pages: Record<string, Record<string, any>> } = { pages: {} }
  const modules = new Map<string, { exports: any }>()
  // 宿主按正在加载的页面归属 Page()，与调用发生在哪个共享 chunk 无关。
  let currentRoute = ''
  const context = vm.createContext({
    App: (options: Record<string, any>) => registered.app = options,
    Page: (options: Record<string, any>) => registered.pages[currentRoute] = options,
    clearTimeout,
    console,
    queueMicrotask,
    setTimeout,
  })
  function load(file: string) {
    const cached = modules.get(file)
    if (cached) {
      return cached.exports
    }
    const module = { exports: {} }
    modules.set(file, module)
    const run = vm.compileFunction(readFileSync(file, 'utf8'), ['require', 'module', 'exports'], { filename: file, parsingContext: context })
    run((id: string) => load(path.resolve(path.dirname(file), id)), module, module.exports)
    return module.exports
  }
  return {
    registered,
    load(name: string) {
      currentRoute = name
      load(path.join(root, 'dist', `${name}.js`))
    },
    open(route: string, params: Record<string, string>) {
      const options = registered.pages[route]!
      const page = {
        ...options,
        route,
        data: structuredClone(options.data) as Record<string, any>,
        setData(payload: Record<string, unknown>) {
          for (const [key, value] of Object.entries(payload)) {
            set(page.data, key, value)
          }
        },
      } as Record<string, any>
      page.onLoad(params)
      page.onShow()
      page.onReady()
      return page
    },
  }
}

it.each([false, true])('registers default-exported TSX entries and runs their hooks (minify: %s)', async (minify) => {
  const { root, config, read } = await fixture('src', entriesSource)
  await build({ ...config, build: { minify } })
  expect(await read('pages/entry/index.wxml')).toContain('id="log"')
  expect(await read('pages/entry/index.wxml')).not.toContain('react_root')
  expect(await read('pages/entry-dynamic/index.wxml')).toContain('react_root')
  await expect(access(path.join(root, 'dist/app.wxml'))).rejects.toThrow()

  const host = createHost(root)
  host.load('app')
  host.load('pages/entry/index')
  host.load('pages/entry-dynamic/index')
  host.registered.app!.onLaunch({})
  host.registered.app!.onShow({})

  const first = host.open('pages/entry/index', { id: '1' })
  await expect.poll(() => JSON.stringify(first.data.slots)).toContain('app:launch app:show entry-1:load(1) entry-1:show entry-1:ready')
  expect(JSON.stringify(first.data.slots)).toContain('/pages/entry/index?id=1')
  const dynamic = host.open('pages/entry-dynamic/index', {})
  await expect.poll(() => JSON.stringify(dynamic.data.root)).toContain('child:load dynamic:load child:show')
})

it('keeps handwritten TSX registration and prefers an entry over its sibling view template', async () => {
  const { root, config, read } = await fixture('src', entriesSource)
  const pages = path.join(root, 'src/pages')
  await writeFile(path.join(pages, 'entry/view.tsx'), 'import { View } from \'@weapp-vite/react\'\nexport function Panel() { return <View className="panel-only" /> }')
  const entry = path.join(pages, 'entry/index.tsx')
  await writeFile(entry, (await readFile(entry, 'utf8')).replace('export default function EntryPage', 'import { Panel } from \'./view\'\nexport const panel = Panel\nexport default function EntryPage'))
  await writeFile(path.join(pages, 'entry-dynamic/index.tsx'), 'export default function View() { return null }\nPage({ data: { handwritten: true } })')
  await build(config)
  expect(await read('pages/entry/index.wxml')).toContain('id="log"')
  expect(await read('pages/entry/index.wxml')).not.toContain('panel-only')

  const host = createHost(root)
  host.load('pages/entry/index')
  host.load('pages/entry-dynamic/index')
  expect(host.registered.pages['pages/entry/index']).toMatchObject({ data: { slots: {} } })
  expect(host.registered.pages['pages/entry-dynamic/index']).toEqual({ data: { handwritten: true } })
})

it('refreshes React templates through native production watch', async () => {
  const { root, config, read } = await fixture()
  const watcher = await build({ ...config, build: { ...config.build, watch: { chokidar: { usePolling: true, interval: 50, binaryInterval: 50 } } } }) as RolldownWatcher
  let rounds = 0
  watcher.on('event', (event) => {
    if (event.code === 'BUNDLE_END') {
      rounds++
    }
  })
  try {
    await expect.poll(() => rounds, { timeout: 15_000 }).toBeGreaterThan(0)
    expect(await read('pages/static/index.wxml')).toContain('weapp-vite React static bindings')
    const file = path.join(root, 'src/pages/static/view.tsx')
    await writeFile(file, (await readFile(file, 'utf8')).replace('weapp-vite React static bindings', 'watched React template'))
    await expect.poll(() => rounds, { timeout: 15_000 }).toBeGreaterThan(1)
    expect(await read('pages/static/index.wxml')).toContain('watched React template')
  }
  finally {
    await watcher.close()
  }
}, 30_000)

it.each(['classic', 'stateful-experimental'] as const)('updates a React static template through %s and releases the host', async (runtime) => {
  const { root, config, read } = await fixture()
  config.weapp!.hmr = { runtime }
  const server = await createServer(config)
  try {
    expect(await read('pages/static/index.wxml')).toContain('weapp-vite React static bindings')
    const file = path.join(root, 'src/pages/static/view.tsx')
    const source = await readFile(file, 'utf8')
    await writeFile(file, source.replace('weapp-vite React static bindings', 'updated React host template'))
    await expect.poll(() => read('pages/static/index.wxml'), { timeout: 15_000 }).toContain('updated React host template')
  }
  finally {
    await server.close()
  }
}, 30_000)
