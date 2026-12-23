import type { InlineConfig, Plugin, ViteDevServer } from 'vite'
import { Buffer } from 'node:buffer'
import { realpathSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { WEAPP_VITE_CLASSIC_SETTLEMENT_KEY } from '@weapp-core/constants'
import { createServer } from 'vite'
import { afterEach, expect, it, vi } from 'vitest'
import { resolveStatefulHmrStartupFallback } from '../src/runtime/hmrRuntimeHostCapabilities'
import { weapp } from '../src/vite'
import { observeClassicFallback } from '../src/vite/hmrFallback/settlementProbe'

const roots: string[] = []
const servers: ViteDevServer[] = []
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => server.close()))
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture(plugins: Plugin[] = [], initialScript = 'Page({ data: { message: "initial-message" } })', setup?: (root: string) => Promise<InlineConfig>) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-dev-'))
  roots.push(root)
  const files = {
    'package.json': '{"name":"dev-host-fixture","type":"module"}',
    'project.config.json': '{"miniprogramRoot":"dist"}',
    'src/app.ts': 'App({})',
    'src/app.json': '{"pages":["pages/home/index"]}',
    'src/pages/home/index.ts': initialScript,
    'src/pages/home/index.json': '{}',
    'src/pages/home/index.wxml': '<view>{{message}}</view>',
    'src/pages/home/index.wxss': 'view { color: red; }',
  }
  for (const [file, content] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await writeFile(path.join(root, file), content)
  }
  const overrides = await setup?.(root)
  const { server: serverOverrides, ...restOverrides } = overrides ?? {}
  const server = await createServer({
    root,
    configFile: false,
    plugins: [weapp(), ...plugins],
    logLevel: 'silent',
    server: { middlewareMode: true, watch: { usePolling: true, interval: 50, binaryInterval: 50 }, ...serverOverrides },
    weapp: { srcRoot: 'src', autoRoutes: false, vue: { enable: false }, hmr: { runtime: 'classic' } },
    ...restOverrides,
  })
  servers.push(server)
  return { root, server, read: (file: string) => readFile(path.join(root, 'dist', file), 'utf8') }
}

it('writes initial classic output and updates scripts in middleware mode', async ({ onTestFailed, signal }) => {
  const startedAt = performance.now()
  let phase = 'fixture-setup'
  let inputRoot: string | undefined
  let canonicalRoot: string | undefined
  let resolvedRoot: string | undefined
  let host: ViteDevServer | undefined
  const snapshot = () => {
    let watched: Record<string, string[]> | undefined
    let watchedError: string | undefined
    try {
      watched = host?.watcher.getWatched()
    }
    catch (error) {
      watchedError = String(error)
    }
    return { phase, elapsedMs: Math.round(performance.now() - startedAt), inputRoot, canonicalRoot, resolvedRoot, hostRoot: host?.config.root, watcherCwd: host?.watcher.options.cwd, watched, watchedError }
  }
  let failureState: ReturnType<typeof snapshot> | undefined
  const captureFailure = () => {
    failureState ??= snapshot()
  }
  // 失败回调晚于 afterEach；在超时或原始断言失败时先保留关闭前的监听状态。
  signal.addEventListener('abort', captureFailure, { once: true })
  onTestFailed(() => {
    process.stderr.write(`[classic-middleware-readiness] ${JSON.stringify(failureState ?? snapshot())}\n`)
  })
  const probe: Plugin = {
    name: 'test:classic-middleware-readiness-probe',
    configResolved(config) {
      resolvedRoot = config.root
      phase = 'config-resolved'
    },
    configureServer: {
      order: 'pre',
      handler(server) {
        host = server
        phase = 'configure-server'
      },
    },
  }
  try {
    const { root, server, read } = await fixture([probe], undefined, async (root) => {
      inputRoot = root
      canonicalRoot = realpathSync.native(root)
      phase = 'create-server'
      return {}
    })
    phase = 'read-initial-output'
    expect(await read('pages/home/index.js')).toContain('initial-message')
    phase = 'save-source'
    await writeFile(path.join(root, 'src/pages/home/index.ts'), 'Page({ data: { message: "updated-message" } })')
    phase = 'wait-for-updated-output'
    await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('updated-message')
    phase = 'close-first'
    await server.close()
    phase = 'close-second'
    await server.close()
    phase = 'complete'
  }
  catch (error) {
    captureFailure()
    throw error
  }
  finally {
    signal.removeEventListener('abort', captureFailure)
  }
}, 30_000)

it('rejects bundled development before starting a classic host', async () => {
  await expect(fixture([], undefined, async () => ({ experimental: { bundledDev: true } })))
    .rejects
    .toThrow('暂不支持 experimental.bundledDev')
})

// 两次保存可能落在同一个 change 节流窗口内。让监听器按写入稳定性区分错误和纠正两次保存。
const recoveryWatch = {
  usePolling: true,
  interval: 50,
  awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 20 },
}

it('updates template/style, reports script failures, and rebuilds after correction', async ({ onTestFailed }) => {
  const failures: unknown[] = []
  const trace: string[] = []
  let sourceFile = ''
  const { root, server, read } = await fixture([{
    name: 'observe-build-failures',
    configureServer(server) {
      server.watcher.on('all', (event, file) => {
        if (file === sourceFile) {
          trace.push(`watch:${event}`)
        }
      })
    },
    async buildStart() {
      trace.push(`buildStart:${await readFile(sourceFile, 'utf8').catch(() => '<missing>')}`)
    },
    async buildEnd(error) {
      trace.push(`buildEnd:${error ? 'error' : 'ok'}:${await readFile(sourceFile, 'utf8').catch(() => '<missing>')}`)
      if (error) {
        failures.push(error)
      }
    },
  }], undefined, async () => ({ server: { watch: recoveryWatch } }))
  sourceFile = path.join(root, 'src/pages/home/index.ts')
  onTestFailed(() => process.stderr.write(`[classic-middleware-recovery] ${JSON.stringify(trace)}\n`))
  await writeFile(path.join(root, 'src/pages/home/index.wxml'), '<view>updated-template {{message}}</view>')
  await expect.poll(() => read('pages/home/index.wxml'), { timeout: 10_000 }).toContain('updated-template')
  await writeFile(path.join(root, 'src/pages/home/index.wxss'), 'view { color: green; }')
  await expect.poll(() => read('pages/home/index.wxss'), { timeout: 10_000 }).toContain('green')
  await writeFile(sourceFile, 'Page({ syntax error')
  await expect.poll(() => failures.length, { timeout: 10_000 }).toBeGreaterThan(0)
  const settlement = Reflect.get(server, Symbol.for(WEAPP_VITE_CLASSIC_SETTLEMENT_KEY)) as { whenSettled: () => Promise<void> }
  await expect(settlement.whenSettled()).rejects.toThrow()
  await writeFile(sourceFile, 'Page({ data: { message: "recovered-message" } })')
  // 覆盖率分片负载较高时，保留完整产物断言并给串行 watcher 留出发布预算。
  await expect.poll(() => read('pages/home/index.js'), { timeout: 30_000 }).toContain('recovered-message')
}, 60_000)

it('keeps a corrective source save observed while a failed classic build is settling', async () => {
  const failureStarted = Promise.withResolvers<void>()
  const releaseFailure = Promise.withResolvers<void>()
  const buildInputs: string[] = []
  let sourceFile = ''
  let holdFailure = true
  const { read, server } = await fixture([{
    name: 'hold-failed-build-settlement',
    async buildStart() {
      buildInputs.push(await readFile(sourceFile, 'utf8').catch(() => '<missing>'))
    },
    async buildEnd(error) {
      if (error && holdFailure) {
        holdFailure = false
        failureStarted.resolve()
        await releaseFailure.promise
      }
    },
  }], undefined, async (root) => {
    sourceFile = path.join(root, 'src/pages/home/index.ts')
    return { server: { watch: recoveryWatch } }
  })

  const correctedSource = 'Page({ data: { message: "recovered-during-failure" } })'
  const canonicalSource = realpathSync.native(sourceFile)
  let observed = false
  const onChange = (file: string) => {
    const changed = path.normalize(file)
    if (changed === canonicalSource || changed === sourceFile) {
      observed = true
    }
  }
  try {
    await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('initial-message')
    await writeFile(sourceFile, 'Page({ syntax error')
    await failureStarted.promise
    server.watcher.on('change', onChange)
    await writeFile(sourceFile, correctedSource)
    await expect.poll(() => observed, { timeout: 10_000 }).toBe(true)
  }
  finally {
    server.watcher.off('change', onChange)
    releaseFailure.resolve()
  }

  await expect.poll(() => buildInputs, { timeout: 10_000 }).toContain(correctedSource)
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('recovered-during-failure')
}, 30_000)

it('adds and deletes page outputs and supports an explicit middleware server restart', async () => {
  const { root, server, read } = await fixture([], undefined, async () => ({ build: { sourcemap: true } }))
  await mkdir(path.join(root, 'src/pages/extra'), { recursive: true })
  await writeFile(path.join(root, 'src/pages/extra/index.ts'), 'Page({ data: { message: "extra-page" } })')
  await writeFile(path.join(root, 'src/pages/extra/index.json'), '{}')
  await writeFile(path.join(root, 'src/pages/extra/index.wxml'), '<view>{{message}}</view>')
  await writeFile(path.join(root, 'src/app.json'), '{"pages":["pages/home/index","pages/extra/index"]}')
  await expect.poll(() => read('app.json'), { timeout: 10_000 }).toContain('pages/extra/index')
  await expect.poll(() => read('pages/extra/index.js'), { timeout: 10_000 }).toContain('extra-page')
  await expect.poll(() => read('pages/extra/index.js.map'), { timeout: 10_000 }).toContain('index.ts')
  await writeFile(path.join(root, 'src/app.json'), '{"pages":["pages/home/index"]}')
  await rm(path.join(root, 'src/pages/extra'), { recursive: true })
  await expect.poll(() => read('app.json'), { timeout: 10_000 }).not.toContain('pages/extra/index')
  await expect.poll(async () => read('pages/extra/index.js').catch(error => error.code), { timeout: 10_000 }).toBe('ENOENT')
  await expect.poll(async () => read('pages/extra/index.js.map').catch(error => error.code), { timeout: 10_000 }).toBe('ENOENT')
  await server.restart()
  await writeFile(path.join(root, 'src/pages/home/index.ts'), 'Page({ data: { message: "after-restart" } })')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('after-restart')
}, 30_000)

it('keeps a recoverable host after an initial syntax failure', async () => {
  const { root, read } = await fixture([], 'Page({ syntax error')
  await writeFile(path.join(root, 'src/pages/home/index.ts'), 'Page({ data: { message: "fixed-initial-error" } })')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('fixed-initial-error')
}, 30_000)

it('rebuilds an immediate save after stateful polling startup', async () => {
  const { root, read } = await fixture([], undefined, async () => ({
    weapp: { srcRoot: 'src', autoRoutes: false, vue: { enable: false }, hmr: { runtime: 'stateful-experimental' } },
  }))
  await writeFile(path.join(root, 'src/pages/home/index.ts'), 'Page({ data: { message: "stateful-immediate-save" } })')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('stateful-immediate-save')
}, 30_000)

it.each([
  { type: 'WXML', mixed: false, style: false, runtime: 'classic' },
  { type: 'JS, WXSS and WXML', mixed: true, style: true, runtime: 'classic' },
  { type: 'JS, WXSS and WXML', mixed: true, style: true, runtime: 'stateful-experimental' },
  { type: 'JS and WXML', mixed: true, style: false, runtime: 'stateful-experimental' },
] as const)('moves shared images used by $type between packages in $runtime', async ({ mixed, runtime, style }) => {
  const hostSupportsStatefulHmr = !(await resolveStatefulHmrStartupFallback({ platform: 'weapp', runtime: 'stateful-experimental' }))
  const home = 'pages/home/index'
  const feature = 'packages/feature/pages/home/index'
  const pic = '<image src="/packages/feature/image.png"/>'
  const image = Buffer.from('asset update fixture')
  const { root, read, server } = await fixture([], undefined, async (root) => {
    await mkdir(path.join(root, 'src', path.dirname(feature)), { recursive: true })
    for (const [file, content] of Object.entries({
      'app.json': JSON.stringify({ pages: [home], subpackages: [{ root: 'packages/feature', pages: ['pages/home/index'] }] }),
      [`${feature}.ts`]: mixed
        ? 'import image from "../../image.png"; Page({ data: { image } })'
        : 'Page({})',
      [`${feature}.json`]: '{}',
      [`${feature}.wxml`]: pic,
      ...(style && { [`${feature}.wxss`]: 'view { background: url("../../image.png"); }' }),
      'packages/feature/image.png': image,
    })) {
      await writeFile(path.join(root, 'src', file), content)
    }
    return {
      weapp: { srcRoot: 'src', autoRoutes: false, vue: { enable: false }, hmr: { runtime } },
      build: mixed
        ? { assetsInlineLimit: 0, rolldownOptions: { output: { assetFileNames: () => '[subpackage]/assets/[name]-[hash][extname]' } } }
        : { assetsDir: '[subpackage]/assets', assetsInlineLimit: 0 },
    }
  })
  expect(server.config.experimental.bundledDev).toBe(runtime === 'stateful-experimental' && hostSupportsStatefulHmr)
  const outputImage = async (route: string) => {
    const src = /<image\s+src="([^"]+)"/.exec(await read(`${route}.wxml`))?.[1]
    return src?.startsWith('/') ? src.slice(1) : src && path.posix.normalize(path.posix.join(path.posix.dirname(route), src))
  }
  const payload = (file: string) => readFile(path.join(root, 'dist', file))
  const expectFeature = async (file: string) => {
    expect(await outputImage(feature)).toBe(file)
    expect(await payload(file)).toEqual(image)
    if (mixed) {
      expect(await read(`${feature}.js`)).toContain(`/${file}`)
    }
    if (style) {
      expect(await read(`${feature}.wxss`)).toContain(`/${file}`)
    }
  }
  const local = await outputImage(feature)
  expect(local).toMatch(/^packages\/feature\/assets\/image-[^/]+\.png$/)
  await expectFeature(local!)

  const mainTemplate = path.join(root, 'src', `${home}.wxml`)
  if (runtime === 'stateful-experimental' && style && hostSupportsStatefulHmr) {
    const settled = await observeClassicFallback(server, () => writeFile(mainTemplate, pic))
    expect(settled.phase).toBe('classic')
    expect(settled.fallback?.code).toBe('stylesheet-output')
  }
  else {
    await writeFile(mainTemplate, pic)
  }
  await expect.poll(async () => (await outputImage(home)) ?? '', { timeout: 10_000 }).toMatch(/^assets\/image-[^/]+\.png$/)
  const shared = (await outputImage(home))!
  await expect.poll(() => payload(local!).catch(error => error.code), { timeout: 10_000 }).toBe('ENOENT')
  await expectFeature(shared)

  await writeFile(mainTemplate, '<view/>')
  await expect.poll(() => outputImage(feature), { timeout: 10_000 }).toBe(local)
  await expect.poll(() => payload(shared).catch(error => error.code), { timeout: 10_000 }).toBe('ENOENT')
  expect(await outputImage(home)).toBeUndefined()
  await expectFeature(local!)
  expect(server.config.experimental.bundledDev).toBe(runtime === 'stateful-experimental' && hostSupportsStatefulHmr && !style)
}, 35_000)

it('reloads imported config exactly once through the host before rebuilding', async () => {
  const { root, read } = await fixture([], 'Page({ data: { message: CONFIG_MESSAGE } })', async (projectRoot) => {
    await writeFile(path.join(projectRoot, 'config-value.mjs'), 'export const message = "first-config"')
    const configFile = path.join(projectRoot, 'vite.config.mjs')
    await writeFile(configFile, `import { appendFileSync } from 'node:fs'
import { message } from './config-value.mjs'
appendFileSync(new URL('./config-calls.txt', import.meta.url), 'loaded\\n')
export default { define: { CONFIG_MESSAGE: JSON.stringify(message) } }
`)
    return { configFile, build: { watch: { include: ['src/**'] } } }
  })
  expect(await read('pages/home/index.js')).toContain('first-config')
  expect(await readFile(path.join(root, 'config-calls.txt'), 'utf8')).toBe('loaded\n')
  await writeFile(path.join(root, 'config-value.mjs'), 'export const message = "second-config"')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('second-config')
  expect(await readFile(path.join(root, 'config-calls.txt'), 'utf8')).toBe('loaded\nloaded\n')
}, 30_000)

it.each([false, true])('rebuilds linked workspace sources selected by build.watch.include with preserveSymlinks=%s', async (preserveSymlinks) => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-dev-workspace-'))
  roots.push(workspace)
  await mkdir(path.join(workspace, 'src'), { recursive: true })
  await writeFile(path.join(workspace, 'package.json'), '{"name":"@scope/dev-workspace","type":"module","exports":"./src/message.js"}')
  await writeFile(path.join(workspace, 'src/message.js'), 'export const message = "linked-initial"')
  const { read } = await fixture([], 'import { message } from "@scope/dev-workspace"; Page({ data: { message } })', async (projectRoot) => {
    await mkdir(path.join(projectRoot, 'node_modules/@scope'), { recursive: true })
    await symlink(workspace, path.join(projectRoot, 'node_modules/@scope/dev-workspace'), 'junction')
    return {
      resolve: { preserveSymlinks },
      build: { watch: { include: [path.join(workspace, '**')] } },
    }
  })
  expect(await read('pages/home/index.js')).toContain('linked-initial')
  await writeFile(path.join(workspace, 'src/message.js'), 'export const message = "linked-updated"')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('linked-updated')
}, 30_000)

it('reloads env files while a restrictive build watch include is active', async () => {
  const { root, read } = await fixture([], 'Page({ data: { message: import.meta.env.VITE_MESSAGE } })', async (projectRoot) => {
    await writeFile(path.join(projectRoot, '.env'), 'VITE_MESSAGE="env-initial"')
    return { build: { watch: { include: ['src/**'] } } }
  })
  expect(await read('pages/home/index.js')).toContain('env-initial')
  await writeFile(path.join(root, '.env'), 'VITE_MESSAGE="env-updated"')
  await expect.poll(() => read('pages/home/index.js'), { timeout: 10_000 }).toContain('env-updated')
}, 30_000)

it('waits for an in-flight snapshot before closing the middleware host', async () => {
  const started = Promise.withResolvers<void>()
  const finish = Promise.withResolvers<void>()
  let hold = false
  const { root, server } = await fixture([{ name: 'hold-native-write', async writeBundle() {
    if (hold) {
      started.resolve()
      await finish.promise
    }
  } }])
  hold = true
  await writeFile(path.join(root, 'src/pages/home/index.ts'), 'Page({ data: { message: "closing-write" } })')
  await started.promise
  const settled = vi.fn()
  const closing = server.close().then(settled)
  await Promise.resolve()
  await Promise.resolve()
  expect(settled).not.toHaveBeenCalled()
  finish.resolve()
  await closing
  expect(settled).toHaveBeenCalledOnce()
}, 30_000)

it('keeps two active hosts isolated when one closes', async () => {
  const first = await fixture()
  const second = await fixture()
  await first.server.close()
  await writeFile(path.join(second.root, 'src/pages/home/index.ts'), 'Page({ data: { message: "second-survives" } })')
  await expect.poll(() => second.read('pages/home/index.js'), { timeout: 10_000 }).toContain('second-survives')
  expect(await first.read('pages/home/index.js')).toContain('initial-message')
}, 30_000)

it('updates copied public files and new source assets when server.hmr is disabled', async () => {
  const { root, read } = await fixture([], undefined, async (projectRoot) => {
    await mkdir(path.join(projectRoot, 'public'), { recursive: true })
    await writeFile(path.join(projectRoot, 'public/existing.txt'), 'public-initial')
    return { server: { hmr: false } }
  })
  expect(await read('existing.txt')).toBe('public-initial')
  // 关闭 HMR 后 Vite 不再调用 hotUpdate，资产复制仍须收到同一个宿主 watcher 的 change/add。
  await writeFile(path.join(root, 'public/existing.txt'), 'public-updated')
  await expect.poll(() => read('existing.txt'), { timeout: 10_000 }).toBe('public-updated')
  await writeFile(path.join(root, 'src/added.svg'), '<svg>added-source</svg>')
  await expect.poll(() => read('added.svg'), { timeout: 10_000 }).toContain('added-source')
}, 30_000)

it('copies a root-outside public directory created after startup', async () => {
  let publicDir = ''
  const { root, read } = await fixture([], undefined, async (projectRoot) => {
    const outside = path.join(path.dirname(projectRoot), `weapp-vite-dev-outside-${path.basename(projectRoot)}`)
    roots.push(outside)
    await mkdir(outside, { recursive: true })
    publicDir = path.join(outside, 'static')
    return { publicDir, server: { hmr: false } }
  })
  // 启动时目录缺失：宿主先登记最近存在的父目录，目录随后创建时不能落入 ignoreInitial 窗口。
  await mkdir(publicDir, { recursive: true })
  await writeFile(path.join(publicDir, 'example.data'), 'outside-public')
  await expect.poll(() => read('example.data'), { timeout: 10_000 }).toBe('outside-public')
  await writeFile(path.join(root, 'src/after-public.svg'), '<svg>after-public</svg>')
  await expect.poll(() => read('after-public.svg'), { timeout: 10_000 }).toContain('after-public')
}, 30_000)
