import type { RolldownWatcher } from 'rolldown'
import type { InlineConfig } from 'vite'
import { access, cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { build, createServer } from 'vite'
import { afterEach, expect, it } from 'vitest'
import { resolveStatefulHmrStartupFallback } from '../src/runtime/hmrRuntimeHostCapabilities'
import { weapp } from '../src/vite'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-independent-host-'))
  roots.push(root)
  const files = {
    'package.json': JSON.stringify({ name: 'independent-host', private: true, type: 'module' }),
    'project.config.json': JSON.stringify({ miniprogramRoot: 'dist/', srcMiniprogramRoot: 'src/', compileType: 'miniprogram' }),
    'vite.config.mjs': 'throw new Error("child must reuse loaded host config")',
    'weapp-vite.config.mjs': 'throw new Error("host must not load shadow config")',
    'src/app.ts': 'App({})',
    'src/app.json': JSON.stringify({ pages: ['pages/home/index'], subPackages: [{ root: 'standalone', pages: ['pages/home/index'], independent: true }] }),
    'src/pages/home/index.ts': 'Page({})',
    'src/pages/home/index.wxml': '<view>main page</view>',
    'src/pages/home/index.json': '{}',
    'src/standalone/message.ts': 'export const message = "independent original"',
    'src/standalone/pages/home/index.ts': 'import { message } from "../../message"; Page({ data: { message } })',
    'src/standalone/pages/home/index.json': '{}',
    'src/standalone/pages/home/index.wxml': '<view>independent template {{message}}</view>',
    'src/standalone/pages/home/index.wxss': 'view { color: red; }',
  }
  for (const [file, source] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), source)
  }
  const config: InlineConfig = {
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [weapp()],
    weapp: { srcRoot: 'src', npm: { enable: false }, hmr: { runtime: 'classic' } },
    build: { minify: false },
    server: { middlewareMode: true, watch: { usePolling: true, interval: 50, binaryInterval: 50 } },
  }
  const read = (file: string) => readFile(path.join(root, 'dist', file), 'utf8')
  const edit = (file: string, source: string) => writeFile(path.join(root, 'src', file), source)
  return { root, config, read, edit }
}

it('builds an independent target from the loaded host config without evaluating either config file', async () => {
  const { config, read } = await fixture()
  await build(config)
  expect(JSON.parse(await read('app.json')).subPackages).toEqual([{ root: 'standalone', pages: ['pages/home/index'], independent: true }])
  expect(await read('standalone/pages/home/index.wxml')).toContain('independent template')
  expect(await read('standalone/pages/home/index.js')).toContain('independent original')
  expect(await read('pages/home/index.wxml')).toContain('main page')
}, 30_000)

async function sharedAssets() {
  const host = await fixture()
  host.config.build = { ...host.config.build, assetsDir: '[subpackage]/assets', assetsInlineLimit: 0 }
  await host.edit('shared.png', 'shared bytes')
  await host.edit('private.png', 'private bytes')
  await host.edit('standalone/pages/home/index.wxml', '<image src="/shared.png"/><image src="/private.png"/>')
  const images = async () => (await readdir(path.join(host.root, 'dist'), { recursive: true }))
    .filter(file => file.endsWith('.png'))
    .map(file => file.replaceAll('\\', '/'))
    .sort()
  return { ...host, images }
}

it('keeps the original tab icon alongside independent assets without copying child-only sources', async () => {
  const { config, edit, read, images } = await sharedAssets()
  await edit('app.json', JSON.stringify({
    pages: ['pages/home/index'],
    tabBar: { list: [{ pagePath: 'pages/home/index', text: 'Home', iconPath: 'shared.png' }] },
    subPackages: [{ root: 'standalone', pages: ['pages/home/index'], independent: true }],
  }))
  await build(config)
  expect(await read('shared.png')).toBe('shared bytes')
  expect(await images()).toEqual(['shared.png', expect.stringMatching(/^standalone\/assets\/private-/), expect.stringMatching(/^standalone\/assets\/shared-/)])
}, 30_000)

it('adds and releases original paths as main consumers switch between static and bundled references', async () => {
  const { config, edit, read, images } = await sharedAssets()
  const watcher = await build({ ...config, build: { ...config.build, emptyOutDir: false, watch: { chokidar: { usePolling: true, interval: 50 } } } }) as RolldownWatcher
  const page = 'pages/home/index'
  try {
    await expect.poll(() => read('standalone/pages/home/index.wxml'), { timeout: 10_000 }).toContain('/standalone/assets/shared-')
    const options = { timeout: 10_000 }
    const child = await images()
    expect(child).toEqual([expect.stringMatching(/^standalone\/assets\/private-/), expect.stringMatching(/^standalone\/assets\/shared-/)])
    await edit(`${page}.ts`, 'Page({ data: { icon: "/shared.png" } })')
    await expect.poll(() => read('shared.png'), options).toBe('shared bytes')
    await edit(`${page}.ts`, 'Page({ data: { icon: "removed" } })')
    await expect.poll(images, options).toEqual(child)
    await edit(`${page}.wxml`, '<video poster="../../shared.png?version=2"/>')
    await expect.poll(() => read('shared.png'), options).toBe('shared bytes')
    await edit(`${page}.ts`, 'import icon from "../../shared.png"; Page({ data: { icon } })')
    await expect.poll(images, options).toEqual([expect.stringMatching(/^assets\/shared-/), 'shared.png', ...child])
    await edit(`${page}.wxml`, '<view>no poster</view>')
    await expect.poll(images, options).toEqual([expect.stringMatching(/^assets\/shared-/), ...child])
    await edit(`${page}.ts`, 'Page({})')
    await expect.poll(images, options).toEqual(child)
    await expect(Promise.all(child.map(read))).resolves.toEqual(['private bytes', 'shared bytes'])
  }
  finally {
    await watcher.close()
  }
}, 30_000)

it('applies host user transforms to the isolated child without installing another weapp session', async () => {
  const { config, read } = await fixture()
  config.plugins!.push({
    name: 'fixture:message-transform',
    transform(code, id) {
      if (id.endsWith('/message.ts')) {
        return code.replace('independent original', 'host transform applied')
      }
    },
  })
  await build(config)
  expect(await read('standalone/pages/home/index.js')).toContain('host transform applied')
}, 30_000)

it('watches independent script and sidecar inputs through the host production watcher', async () => {
  const { root, config, read, edit } = await fixture()
  const watcher = await build({ ...config, build: { ...config.build, watch: { chokidar: { usePolling: true, interval: 50, binaryInterval: 50 } } } }) as RolldownWatcher
  let rounds = 0
  const errors: unknown[] = []
  watcher.on('event', (event) => {
    if (event.code === 'BUNDLE_END') {
      rounds++
    }
    if (event.code === 'ERROR') {
      errors.push(event.error)
    }
  })
  try {
    await expect.poll(() => rounds, { timeout: 15_000 }).toBeGreaterThan(0)
    await edit('standalone/message.ts', 'export const message = "independent updated"')
    await expect.poll(() => read('standalone/pages/home/index.js'), { timeout: 15_000 }).toContain('independent updated')
    await edit('standalone/pages/home/index.wxml', '<view>updated template {{message}}</view>')
    await expect.poll(() => read('standalone/pages/home/index.wxml'), { timeout: 15_000 }).toContain('updated template')
    expect(errors).toEqual([])
    await edit('standalone/message.ts', 'export const message = ;')
    await expect.poll(() => errors.length, { timeout: 15_000 }).toBeGreaterThan(0)
    await edit('standalone/message.ts', 'export const message = "independent recovered"')
    await expect.poll(() => read('standalone/pages/home/index.js'), { timeout: 15_000 }).toContain('independent recovered')
    await edit('app.json', JSON.stringify({ pages: ['pages/home/index'] }))
    await expect.poll(async () => JSON.parse(await read('app.json')).subPackages ?? [], { timeout: 15_000 }).toEqual([])
    await expect.poll(() => access(path.join(root, 'dist/standalone/pages/home/index.js')).then(() => true, () => false), { timeout: 15_000 }).toBe(false)
  }
  finally {
    await watcher.close()
  }
}, 45_000)

it.each(['classic', 'stateful-experimental'] as const)('updates independent assets through %s and closes all child work', async (runtime) => {
  const { config, read, edit } = await fixture()
  config.weapp!.hmr = { runtime }
  const server = await createServer(config)
  try {
    expect(await read('standalone/pages/home/index.wxml')).toContain('independent template')
    await edit('standalone/pages/home/index.wxml', '<view>dev template {{message}}</view>')
    await expect.poll(() => read('standalone/pages/home/index.wxml'), { timeout: 15_000 }).toContain('dev template')
  }
  finally {
    await server.close()
  }
}, 30_000)

it.each(['classic', 'stateful-experimental'] as const)('refreshes both copies of a shared image and retires old outputs in %s development', async (runtime) => {
  const hostSupportsStatefulHmr = !(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' }))
  const { config, read, edit } = await fixture()
  const main = 'pages/home/index'
  const independent = 'standalone/pages/home/index'
  const image = 'standalone/logo.png'
  const copied = 'standalone/runtime.png'
  config.weapp!.hmr = { runtime }
  config.build = { ...config.build, assetsDir: '[subpackage]/assets', assetsInlineLimit: 0 }
  await edit(image, 'first image')
  await edit(copied, 'unbundled image')
  await edit(`${main}.wxml`, `<image src="/${image}"/>`)
  await edit(`${independent}.wxml`, `<image src="/${image}"/>`)
  const server = await createServer(config)
  try {
    expect(server.config.experimental.bundledDev).toBe(runtime === 'stateful-experimental' && hostSupportsStatefulHmr)
    const imagePath = async (route: string) => /<image\s+src="\/([^"]+)"/.exec(await read(`${route}.wxml`))?.[1] ?? ''
    const routes = [main, independent]
    const before = await Promise.all(routes.map(imagePath))
    expect(before).toEqual([
      expect.stringMatching(/^assets\/logo-[^/]+\.png$/),
      expect.stringMatching(/^standalone\/assets\/logo-[^/]+\.png$/),
    ])
    await expect(Promise.all(before.map(read))).resolves.toEqual(['first image', 'first image'])
    await expect(read(image)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await read(copied)).toBe('unbundled image')
    await edit(image, 'second image')
    await expect.poll(async () => {
      const after = await Promise.all(routes.map(imagePath))
      const bytes = await Promise.all(after.map(file => read(file).catch(error => error.code)))
      return after.every((file, index) => file && file !== before[index]) && bytes.join('|')
    }, { timeout: 15_000 }).toBe('second image|second image')
    const after = await Promise.all(routes.map(imagePath))
    expect(after.map(file => file.slice(0, file.lastIndexOf('/')))).toEqual(['assets', 'standalone/assets'])
    for (const old of [...before, image]) {
      await expect.poll(() => read(old).catch(error => error.code), { timeout: 10_000, message: old }).toBe('ENOENT')
    }
    expect(await read(copied)).toBe('unbundled image')
    await edit(copied, 'updated unbundled image')
    await expect.poll(() => read(copied), { timeout: 10_000 }).toBe('updated unbundled image')
    expect(server.config.experimental.bundledDev).toBe(runtime === 'stateful-experimental' && hostSupportsStatefulHmr)
  }
  finally {
    await server.close()
  }
}, 45_000)

it('updates independent Vue sources outside the stateful host module graph', async () => {
  const { root, config, read } = await fixture()
  const source = path.resolve(import.meta.dirname, '../../../e2e-apps/wevu-subpackage-placement')
  await rm(path.join(root, 'src'), { recursive: true })
  await cp(path.join(source, 'src'), path.join(root, 'src'), { recursive: true })
  await symlink(path.join(source, 'node_modules'), path.join(root, 'node_modules'), 'junction')
  config.weapp!.hmr = { runtime: 'stateful-experimental' }
  const server = await createServer(config)
  try {
    const file = 'subpackages/independent-wevu/pages/entry/index'
    expect(await read(`${file}.wxml`)).toContain('__WSP_INDEPENDENT_ENTRY__')
    const original = await readFile(path.join(root, 'src', `${file}.vue`), 'utf8')
    await writeFile(path.join(root, 'src', `${file}.vue`), original.replace('__WSP_INDEPENDENT_ENTRY__', 'updated independent Vue'))
    await expect.poll(() => read(`${file}.wxml`), { timeout: 15_000 }).toContain('updated independent Vue')
  }
  finally {
    await server.close()
  }
}, 30_000)
