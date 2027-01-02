import type { OutputBundle } from 'rolldown'
import type { CompilerGenerateRequest } from 'weapp-tailwindcss/core'
import { realpathSync } from 'node:fs'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileVueStyleToWxss, readAndParseSfc } from 'wevu/compiler'
import { engines } from '../../package.json'
import { createTailwindGenerateResult } from '../../test/helpers/tailwindCompiler'
import { createLogicalEntryId, createSidecarModuleId, createSidecarSourceSpecifier } from '../moduleGraph/protocol'
import { createTailwindcssPlugin, resolveManagedTailwindcssOptions } from './tailwindcss'
import { hasManagedTailwindcssEntries } from './tailwindcssMarker'
import { buildWeappVueStyleRequest } from './vue/transform/styleRequest'

const mocks = vi.hoisted(() => ({
  createCompiler: vi.fn(),
  packageInfo: undefined as { version?: string } | undefined,
  parseCss: vi.fn((source: string) => ({
    source,
    toString() {
      return this.source
    },
  })),
  removeTailwindSourceDirectivesRoot: vi.fn((root: { source: string }) => {
    root.source = root.source.replace(/@theme[^{}]*\{[^{}]*\}\s*/g, '')
    return true
  }),
}))

vi.mock('weapp-tailwindcss/core', () => ({
  createCompiler: mocks.createCompiler,
  postcss: {
    parse: mocks.parseCss,
  },
  removeTailwindSourceDirectivesRoot: mocks.removeTailwindSourceDirectivesRoot,
}))

vi.mock('../runtime/localPkg', () => ({
  safeGetPackageInfoSync: vi.fn(() => mocks.packageInfo),
}))

function createContext(tailwindcss: any, cwd = '/project') {
  return {
    configService: {
      absoluteSrcRoot: path.join(cwd, 'src'),
      cwd,
      outputExtensions: {
        wxml: 'wxml',
        wxss: 'wxss',
      },
      platform: 'weapp',
      weappViteConfig: { tailwindcss },
    },
  } as any
}

function getHookHandler<T extends (...args: any[]) => any>(hook: T | { handler: T } | undefined) {
  return typeof hook === 'function' ? hook : hook?.handler
}

function getPlugins(tailwindcss: any, cwd = '/project') {
  return createTailwindcssPlugin(createContext(tailwindcss, cwd))
}

async function withRuntimeVersions(node: string, bun: unknown, run: () => Promise<void>) {
  const descriptor = Object.getOwnPropertyDescriptor(process, 'versions')!
  Object.defineProperty(process, 'versions', {
    ...descriptor,
    value: { ...process.versions, node, bun },
  })
  try {
    await run()
  }
  finally {
    Object.defineProperty(process, 'versions', descriptor)
  }
}

function expectNodeVersionWarning(warn: ReturnType<typeof vi.fn>, nodeVersion: string) {
  expect(warn).toHaveBeenCalledOnce()
  const message = stripVTControlCharacters(String(warn.mock.calls[0]?.[0] ?? ''))
  expect(message).toContain('weapp.tailwindcss')
  expect(message).toContain('当前 Node.js 版本')
  expect(message).toContain(nodeVersion)
  expect(message).toContain('推荐版本：')
  expect(message).toContain(engines.node)
  expect(message).toContain('为获得安全修复，建议升级至受支持 LTS 分支的最新补丁版本。')
  expect(message).toContain('本次将继续运行')
}

describe('managed Tailwind integration', () => {
  const temporaryRoots: string[] = []

  beforeEach(() => {
    mocks.createCompiler.mockReset()
    mocks.parseCss.mockClear()
    mocks.removeTailwindSourceDirectivesRoot.mockClear()
    mocks.packageInfo = undefined
  })

  afterEach(async () => {
    await Promise.all(temporaryRoots.splice(0).map(root => fs.rm(root, { force: true, recursive: true })))
  })

  it('skips disk lookup for graph wrappers and avoids resolving unrelated sidecar owners', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-lookup-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    const owner = path.join(root, 'index.ts')
    const template = path.join(root, 'index.wxml')
    await Promise.all([fs.writeFile(entry, '.app{}'), fs.writeFile(owner, 'Page({})'), fs.writeFile(template, '<view/>')])
    const manager = getPlugins({ cssEntries: [entry] }, root)[0]!
    const wrappers = [createLogicalEntryId(owner, 'page'), createSidecarModuleId(owner, template, 'template')]
    const source = createSidecarSourceSpecifier(owner, template, 'template')
    const dependency = createSidecarSourceSpecifier(owner, entry, 'style', true)
    const style = createSidecarSourceSpecifier(owner, entry, 'style')
    const load = getHookHandler(manager.load)!
    const transform = getHookHandler(manager.transform)!
    const resolveId = getHookHandler(manager.resolveId)!
    const native = vi.spyOn(realpathSync, 'native')
    try {
      for (const id of wrappers) {
        expect(await load.call({} as any, id)).toBeNull()
        expect(await transform.call({} as any, 'export {}', id)).toBeNull()
      }
      for (const id of [source, dependency]) {
        expect(await resolveId.call({} as any, id, undefined, {} as any)).toBeNull()
      }
      expect(await load.call({} as any, dependency)).toBeNull()
      expect(native).not.toHaveBeenCalled()
      expect(await resolveId.call({} as any, style, undefined, {} as any)).toBe(style)
      expect(await load.call({} as any, style)).toMatchObject({ code: 'export default ""' })
      expect(native).not.toHaveBeenCalledWith(expect.stringMatching(/index\.ts$/))
      expect(await load.call({} as any, entry)).toBe('.app{}')
      await fs.writeFile(entry, '.changed{}')
      expect(await load.call({} as any, entry)).toBe('.changed{}')
    }
    finally {
      native.mockRestore()
    }
  })

  it('reuses successful lookups only in a single build and reads changed links on the next build', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-paths-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'styles', 'app.css')
    const other = path.join(root, 'other')
    const link = path.join(root, 'link')
    const request = path.join(link, 'app.css')
    await fs.mkdir(path.dirname(entry))
    await fs.mkdir(other)
    await fs.writeFile(entry, 'body{}')
    await fs.writeFile(path.join(other, 'app.css'), 'other{}')
    const [plugin] = getPlugins({ cssEntries: [entry] }, root)
    const start = () => getHookHandler(plugin!.buildStart)!.call({ addWatchFile: vi.fn() } as any, {} as any)
    const load = () => getHookHandler(plugin!.load)!.call({} as any, request)
    const transform = getHookHandler(plugin!.transform)!
    const configure = (command: 'serve' | 'build') =>
      getHookHandler(plugin!.configResolved)!.call({} as any, { command, build: {} } as any)
    const native = vi.spyOn(realpathSync, 'native')
    try {
      configure('build')
      await start()
      expect(await load()).toBeNull()
      await fs.symlink(path.dirname(entry), link, 'junction')
      expect(await load()).toBe('body{}')
      await transform.call({} as any, 'body{}', request, {} as any)
      expect(native.mock.calls.filter(([file]) => file === request.replaceAll('\\', '/'))).toHaveLength(2)
      await fs.unlink(link)
      await fs.symlink(other, link, 'junction')
      await start()
      expect(await load()).toBeNull()
      configure('serve')
      await start()
      expect(await load()).toBeNull()
      await fs.unlink(link)
      await fs.symlink(path.dirname(entry), link, 'junction')
      expect(await load()).toBe('body{}')
    }
    finally {
      native.mockRestore()
    }
  })

  it('stays disabled when explicitly disabled or when Tailwind is unavailable', () => {
    expect(resolveManagedTailwindcssOptions(createContext(false))).toBeUndefined()
    mocks.packageInfo = { version: '3.4.19' }
    expect(createTailwindcssPlugin(createContext(undefined))).toEqual([])
  })

  it.each([
    ['22.23.4', true],
    ['24.22.1', true],
    ['26.12.1', true],
    ['20.19.0', false],
    ['22.23.3', false],
    ['23.11.0', false],
    ['24.22.0', false],
    ['25.9.0', false],
    ['26.3.0', false],
    ['26.12.0', false],
  ] as const)('prepares Tailwind with an advisory Node range check on %s', async (nodeVersion, supported) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-node-requirements-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    await fs.writeFile(entry, '@import "tailwindcss";')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const warn = vi.fn()
    await withRuntimeVersions(nodeVersion, undefined, async () => {
      await expect(getHookHandler(plugin.buildStart)!.call({ addWatchFile, warn } as any, {} as any)).resolves.toBeUndefined()
    })
    expect(addWatchFile).toHaveBeenCalledExactlyOnceWith(entry.replaceAll('\\', '/'))
    if (supported) {
      expect(warn).not.toHaveBeenCalled()
    }
    else {
      expectNodeVersionWarning(warn, nodeVersion)
    }
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('warns once across rebuilds while keeping warnings local to each plugin instance', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-node-warning-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    await fs.writeFile(entry, '@import "tailwindcss";')
    const first = getPlugins({ cssEntries: [entry] }, root)[0]!
    const second = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const firstWarning = vi.fn()
    const secondWarning = vi.fn()
    await withRuntimeVersions('24.22.0', undefined, async () => {
      const buildStart = getHookHandler(first.buildStart)!
      await buildStart.call({ addWatchFile, warn: firstWarning } as any, {} as any)
      await buildStart.call({ addWatchFile, warn: firstWarning } as any, {} as any)
      await getHookHandler(second.buildStart)!.call({ addWatchFile, warn: secondWarning } as any, {} as any)
    })
    expectNodeVersionWarning(firstWarning, '24.22.0')
    expectNodeVersionWarning(secondWarning, '24.22.0')
    expect(addWatchFile).toHaveBeenCalledTimes(3)
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it.each(['1.4.2', '1.4.4'])('prepares Tailwind under Bun %s independently of its Node compatibility version', async (bun) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-bun-requirements-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    await fs.writeFile(entry, '@import "tailwindcss";')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const warn = vi.fn()
    await withRuntimeVersions('26.3.0', bun, async () => {
      await expect(getHookHandler(plugin.buildStart)!.call({ addWatchFile, warn } as any, {} as any)).resolves.toBeUndefined()
    })
    expect(addWatchFile).toHaveBeenCalledExactlyOnceWith(entry.replaceAll('\\', '/'))
    expect(warn).not.toHaveBeenCalled()
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it.each([undefined, '', true, {}])('warns about Node when the Bun marker is invalid: %j', async (bun) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-invalid-bun-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    await fs.writeFile(entry, '@import "tailwindcss";')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const warn = vi.fn()
    await withRuntimeVersions('26.3.0', bun, async () => {
      await expect(getHookHandler(plugin.buildStart)!.call({ addWatchFile, warn } as any, {} as any)).resolves.toBeUndefined()
    })
    expectNodeVersionWarning(warn, '26.3.0')
    expect(addWatchFile).toHaveBeenCalledExactlyOnceWith(entry.replaceAll('\\', '/'))
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('does not treat a global Bun polyfill as the actual Tailwind runtime identity', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-global-bun-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'app.css')
    await fs.writeFile(entry, '@import "tailwindcss";')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const warn = vi.fn()
    vi.stubGlobal('Bun', { version: '1.4.4' })
    try {
      await withRuntimeVersions('26.3.0', undefined, async () => {
        await expect(getHookHandler(plugin.buildStart)!.call({ addWatchFile, warn } as any, {} as any)).resolves.toBeUndefined()
      })
      expectNodeVersionWarning(warn, '26.3.0')
      expect(addWatchFile).toHaveBeenCalledExactlyOnceWith(entry.replaceAll('\\', '/'))
      expect(mocks.createCompiler).not.toHaveBeenCalled()
    }
    finally {
      vi.unstubAllGlobals()
    }
  })

  it.each([undefined, '1.4.4'])('retains CSS entry validation with Bun marker %j', async (bun) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-bun-entry-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'missing.css')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const addWatchFile = vi.fn()
    const warn = vi.fn()
    await withRuntimeVersions('26.3.0', bun, async () => {
      await expect(getHookHandler(plugin.buildStart)!.call({ addWatchFile, warn } as any, {} as any))
        .rejects
        .toThrow(`weapp.tailwindcss CSS entry does not exist: ${entry.replaceAll('\\', '/')}`)
    })
    expect(warn).toHaveBeenCalledTimes(bun ? 0 : 1)
    expect(addWatchFile).not.toHaveBeenCalled()
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('clears managed output ownership when configuration disables the integration', () => {
    const ctx = createContext(true)
    createTailwindcssPlugin(ctx)
    expect(hasManagedTailwindcssEntries(ctx)).toBe(true)
    ctx.configService.weappViteConfig.tailwindcss = false
    expect(createTailwindcssPlugin(ctx)).toEqual([])
    expect(hasManagedTailwindcssEntries(ctx)).toBe(false)
  })

  it('auto-detects Tailwind v4 but stays dormant until a CSS import is found', () => {
    mocks.packageInfo = { version: '4.3.3' }
    expect(resolveManagedTailwindcssOptions(createContext(undefined))).toMatchObject({
      autoDetected: true,
      cssEntries: [],
    })

    const plugins = getPlugins(undefined)
    expect(plugins).toHaveLength(2)
    const transform = getHookHandler(plugins[0]!.transform)
    expect(transform?.call({}, '.author { color: red; }', '/project/src/app.css', {} as any)).toBeNull()
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it.each(['watchChange', 'handleHotUpdate', 'buildStart'] as const)('keeps unused auto-detected Tailwind dormant during %s', async (hook) => {
    mocks.packageInfo = { version: '4.3.3' }
    mocks.createCompiler.mockReturnValue({ invalidate: vi.fn() })
    const ctx = createContext(undefined)
    ctx.configService.isDev = true
    ctx.moduleGraphService = { getPendingChanges: () => [{ file: '/project/src/page.vue', event: 'update' }] }
    const plugin = createTailwindcssPlugin(ctx)[0]!
    if (hook === 'buildStart') {
      await getHookHandler(plugin.buildStart)?.call({ addWatchFile: vi.fn() } as any, {} as any)
    }
    else if (hook === 'watchChange') {
      await plugin.watchChange?.('/project/src/page.vue', { event: 'update' } as any)
    }
    else {
      await getHookHandler(plugin.handleHotUpdate)?.call({} as any, { file: '/project/src/page.vue' } as any)
    }
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('keeps pre-generation style invalidation without creating a compiler', async () => {
    mocks.packageInfo = { version: '4.3.3' }
    mocks.createCompiler.mockReturnValue({ invalidate: vi.fn() })
    const plugin = getPlugins(undefined)[0]!
    const entry = '/project/src/app.css'
    getHookHandler(plugin.transform)?.call({} as any, '@import "tailwindcss";', entry, {} as any)
    await plugin.watchChange?.(entry, { event: 'update' } as any)
    expect(getHookHandler(plugin.shouldTransformCachedModule)?.call({} as any, { id: entry } as any)).toBe(true)
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('activates on the first Tailwind import after earlier dormant source updates', async () => {
    mocks.packageInfo = { version: '4.3.3' }
    const entry = '/project/src/app.css'
    const snapshot = { classSet: new Set<string>(), dependencies: [entry], roots: [{ id: 'late-root', revision: 1 }], sources: [], target: 'weapp' as const }
    const compiler = {
      generate: vi.fn(async () => createTailwindGenerateResult('.late { color: red; }', snapshot)),
      mergeSnapshots: vi.fn(() => snapshot),
      transformCss: vi.fn(async (source: string) => ({ css: source })),
      invalidate: vi.fn(),
      remove: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    }
    mocks.createCompiler.mockReturnValue(compiler)
    const [plugin, outputPlugin] = getPlugins(undefined)
    await plugin!.watchChange?.('/project/src/page.vue', { event: 'update' } as any)
    expect(mocks.createCompiler).not.toHaveBeenCalled()
    const marker = getHookHandler(plugin!.transform)?.call({} as any, '@import "tailwindcss";', entry, {} as any)?.code
    const bundle = { 'app.wxss': { type: 'asset', fileName: 'app.wxss', source: marker } } as unknown as OutputBundle
    await getHookHandler(plugin!.generateBundle)?.call({ addWatchFile: vi.fn() } as any, {} as any, bundle, false)
    await getHookHandler(outputPlugin!.generateBundle)?.call({ addWatchFile: vi.fn() } as any, {} as any, bundle, false)
    expect(mocks.createCompiler).toHaveBeenCalledTimes(1)
    expect(bundle['app.wxss']).toMatchObject({ source: '.late { color: red; }' })
    await plugin!.watchChange?.('/project/src/page.vue', { event: 'update' } as any)
    expect(compiler.invalidate).toHaveBeenCalledWith([path.normalize('/project/src/page.vue')])
  })

  it('auto-detects an imported Tailwind v4 CSS entry, including nested CSS syntax', () => {
    mocks.packageInfo = { version: '4.3.3' }
    const plugin = getPlugins(undefined)[0]!
    const transform = getHookHandler(plugin.transform)

    expect(transform?.call({}, '@import "tailwindcss" source(none);', '/project/src/styles/nested.css', {} as any)).toMatchObject({
      code: expect.stringContaining('managed_tailwindcss_entry_0'),
      map: null,
    })
  })

  it('auto-detects Tailwind imports from Vue style sidecars', async () => {
    mocks.packageInfo = { version: '4.3.3' }
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-tailwindcss-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'src/app.css')
    const source = '@import "tailwindcss";'
    await fs.mkdir(path.dirname(entry), { recursive: true })
    await fs.writeFile(entry, source, 'utf8')
    const plugin = getPlugins(undefined, root)[0]!
    const resolveId = getHookHandler(plugin.resolveId)
    const sidecar = createSidecarSourceSpecifier(path.join(root, 'src/app.vue'), entry, 'style')

    expect(resolveId?.call({}, sidecar, undefined, {} as any)).toBe(sidecar)
  })

  it('does not auto-enable Tailwind v3 or when the package is missing', () => {
    mocks.packageInfo = { version: '3.4.19' }
    expect(resolveManagedTailwindcssOptions(createContext(undefined))).toBeUndefined()
    mocks.packageInfo = undefined
    expect(resolveManagedTailwindcssOptions(createContext(undefined))).toBeUndefined()
  })

  it('resolves default and configured CSS entries from the project', () => {
    const onRootEvicted = vi.fn()
    expect(resolveManagedTailwindcssOptions(createContext(true))).toMatchObject({
      basedir: '/project',
      cssEntries: ['/project/src/app.css'],
      options: {
        appType: 'weapp-vite',
        platform: 'weapp',
        tailwindcssBasedir: '/project',
      },
    })
    expect(resolveManagedTailwindcssOptions(createContext({
      cssEntries: ['styles/app.css'],
      compiler: {
        maxRoots: 64,
        onRootEvicted,
      },
      rem2rpx: true,
    }))).toMatchObject({
      cssEntries: ['/project/styles/app.css'],
      options: {
        cssEntries: ['/project/styles/app.css'],
        compiler: {
          maxRoots: 64,
          onRootEvicted,
        },
        rem2rpx: true,
      },
    })
  })

  it('does not reject an external integration in the managed plugin', () => {
    const plugin = getPlugins(true)[0]
    const configResolved = getHookHandler(plugin.configResolved)

    expect(() => configResolved?.call({} as any, {
      plugins: [plugin, { name: 'weapp-tailwindcss:adaptor:post' }],
    } as any)).not.toThrow()
  })

  it('keeps Lightning CSS when cssMinify is enabled', () => {
    const plugin = getPlugins({ cssEntries: ['/project/src/app.css'] })[0]!
    const config = { build: { cssMinify: true }, plugins: [plugin] } as any
    getHookHandler(plugin.configResolved)?.call({} as any, config)
    expect(config.build.cssMinify).toBe(true)
  })

  it('short-circuits managed style sidecars before CSS processing', () => {
    const plugin = getPlugins(true)[0]!
    const load = getHookHandler(plugin.load)
    const sidecar = createSidecarSourceSpecifier('/project/src/app.ts', '/project/src/app.css', 'style')

    expect(load?.call({}, sidecar, {} as any)).toMatchObject({ code: 'export default ""' })
  })

  it('keeps ownership for style sidecars carrying Vue query flags', () => {
    const plugin = getPlugins({ cssEntries: ['/project/src/app.css'] })[0]!
    const load = getHookHandler(plugin.load)
    const sidecar = `${createSidecarSourceSpecifier('/project/src/app.vue', '/project/src/app.css', 'style')}&vue`
    expect(load?.call({}, sidecar, {} as any)).toMatchObject({
      code: 'export default ""',
      meta: { weappViteStyleSources: ['/project/src/app.css'] },
    })
  })

  function createScriptBuild(options: unknown = true, isDev = true) {
    const classes = new Set(['gap-1.5'])
    const snapshot = { classSet: classes, target: 'weapp' as const, roots: [], sources: [], dependencies: [] }
    const transformJavaScript = vi.fn(async (code: string) => ({
      code: classes.has('gap-4.25') ? code.replace('gap-4.25', 'gap-4_d25') : code,
    }))
    mocks.createCompiler.mockReturnValue({
      generate: async () => createTailwindGenerateResult('', snapshot),
      mergeSnapshots: () => snapshot,
      transformJavaScript,
    })
    const ctx = createContext(options)
    ctx.configService.isDev = isDev
    if (!isDev) {
      ctx.configService.currentSubPackageRoot = 'sub'
    }
    const [manager, output] = createTailwindcssPlugin(ctx)
    const generate = getHookHandler(output!.generateBundle)!
    const source = 'const value = "gap-4.25"'
    const render = async (code = source, fileName = 'vendor.js') => {
      const chunk = { type: 'chunk', fileName, code }
      await generate.call({} as any, {} as any, { [fileName]: chunk } as any, false)
      return chunk.code
    }

    return { classes, manager, render, source, transformJavaScript }
  }

  it('keeps custom callbacks and production builds on the compiler path', async () => {
    const onStart = vi.fn()
    const custom = createScriptBuild({ onStart })
    await custom.render()
    await custom.render()
    expect(onStart).toHaveBeenCalledTimes(2)
    expect(custom.transformJavaScript).toHaveBeenCalledTimes(2)

    const production = createScriptBuild(true, false)
    await production.render()
    await production.render()
    expect(production.transformJavaScript).toHaveBeenCalledTimes(2)
  })

  it('bounds retained scripts and retries failed transforms', async () => {
    const { render, source, transformJavaScript } = createScriptBuild()
    transformJavaScript.mockRejectedValueOnce(new Error('failed to transform script'))
    await expect(render()).rejects.toThrow('failed to transform script')
    expect(await render()).toBe(source)
    await render()
    expect(transformJavaScript).toHaveBeenCalledTimes(2)

    for (let i = 0; i < 16; i++) {
      await render(source, `chunk-${i}.js`)
    }
    await render()
    expect(transformJavaScript).toHaveBeenCalledTimes(19)
    const oversized = 'x'.repeat(128 * 1024 + 1)
    await render(oversized)
    await render(oversized)
    expect(transformJavaScript).toHaveBeenCalledTimes(21)
  })

  it('reuses only unchanged development scripts for the same file and class list', async () => {
    const { classes, manager, render, source, transformJavaScript } = createScriptBuild()
    expect(await render()).toBe(source)
    expect(await render()).toBe(source)
    expect(transformJavaScript).toHaveBeenCalledTimes(1)
    await render(source, 'other.js')
    await render('const value = "other"')
    expect(transformJavaScript).toHaveBeenCalledTimes(3)
    await render()
    classes.clear()
    classes.add('gap-4.25')
    expect(await render()).toBe('const value = "gap-4_d25"')
    expect(await render()).toBe('const value = "gap-4_d25"')
    expect(transformJavaScript).toHaveBeenCalledTimes(6)
    classes.clear()
    await render()
    getHookHandler(manager!.configResolved)?.call({} as any, { build: { sourcemap: true } } as any)
    await render()
    expect(transformJavaScript).toHaveBeenCalledTimes(8)
  })

  it('uses compiler APIs to transform one owned bundle', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-tailwindcss-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'src/app.css')
    await fs.mkdir(path.dirname(entry), { recursive: true })
    await fs.writeFile(entry, '@import "tailwindcss";', 'utf8')

    const calls: string[] = []
    const onLoad = vi.fn(() => calls.push('load'))
    const onStart = vi.fn(() => calls.push('start'))
    const onEnd = vi.fn(() => calls.push('end'))
    const onRootEvicted = vi.fn()
    const transformedCssSources: string[] = []
    const snapshot = {
      classSet: new Set(['gap-4.25']),
      dependencies: [entry],
      roots: [{ id: 'tailwind-root', revision: 1 }],
      sources: [],
      target: 'weapp' as const,
    }
    const compiler = {
      createSnapshot: vi.fn(() => snapshot),
      mergeSnapshots: vi.fn(() => {
        calls.push('merge')
        return snapshot
      }),
      generate: vi.fn(async (_request: CompilerGenerateRequest) => {
        calls.push('generate')
        return createTailwindGenerateResult('.gap-4_d25{gap:17rpx}', snapshot)
      }),
      transformCss: vi.fn(async (source: string) => {
        calls.push('wxss')
        transformedCssSources.push(source)
        return {
          css: `${source.replace(/@plugin[^\n]*\n?|@source[^\n]*\n?/g, '')}\n/* core wxss */`,
        }
      }),
      transformTemplate: vi.fn(async (source: string) => {
        calls.push('wxml')
        return source.replace('gap-4.25', 'gap-4_d25')
      }),
      transformJavaScript: vi.fn(async (source: string) => {
        calls.push('js')
        return { code: source.replace('gap-4.25', 'gap-4_d25') }
      }),
      invalidate: vi.fn(() => []),
      remove: vi.fn(async () => {}),
      dispose: vi.fn(),
    }
    const dispose = compiler.dispose
    mocks.createCompiler.mockReturnValue(compiler)

    const plugins = getPlugins({
      cssEntries: [entry],
      tailwindcss: {
        v4: {
          sources: [{
            base: root,
            pattern: 'src/**/*.{vue,ts}',
            negated: false,
          }],
        },
      },
      compiler: {
        maxRoots: 32,
        onRootEvicted,
      },
      onEnd,
      onLoad,
      onStart,
    }, root)
    const plugin = plugins[0]
    const outputPlugin = plugins[1]
    const addWatchFile = vi.fn()
    await getHookHandler(plugin.buildStart)?.call({ addWatchFile } as any, {} as any)
    getHookHandler(plugin.configResolved)?.call({} as any, {
      build: { sourcemap: false },
      plugins: [plugin],
    } as any)
    const sidecarEntry = createSidecarSourceSpecifier(path.join(root, 'src/app.ts'), entry, 'style')
    const virtualEntry = await getHookHandler(plugin.resolveId)?.call({} as any, sidecarEntry, undefined, {} as any)
    expect(virtualEntry).toBe(sidecarEntry)
    const loadedSidecar = await getHookHandler(plugin.load)?.call({} as any, virtualEntry)
    expect(loadedSidecar).toMatchObject({
      code: 'export default ""',
      meta: { weappViteStyleSources: [(await fs.realpath(entry)).replaceAll('\\', '/')] },
    })
    const loaded = await getHookHandler(plugin.load)?.call({} as any, entry)
    expect(loaded).toBe('@import "tailwindcss";')
    const marker = getHookHandler(plugin.transform)?.call({} as any, loaded, entry, {} as any)?.code
    const bundle = {
      'app.wxss': {
        type: 'asset',
        fileName: 'app.wxss',
        source: `${marker}\n@plugin "@iconify/tailwind4" {}\n@source "./**/*.{wxml,js,ts,vue}";\n@theme default { --color-brand: red; }\n.author{color:red}`,
      },
      'pages/index/index.wxml': {
        type: 'asset',
        fileName: 'pages/index/index.wxml',
        source: '<view class="gap-4.25" />',
      },
      'app.js': {
        type: 'chunk',
        fileName: 'app.js',
        code: 'const cls = "gap-4.25";',
        map: null,
      },
    } as unknown as OutputBundle

    await getHookHandler(plugin.generateBundle)?.call({ addWatchFile } as any, {} as any, bundle, false)
    bundle['late.wxss'] = {
      type: 'asset',
      fileName: 'late.wxss',
      source: marker,
    } as any
    await getHookHandler(outputPlugin.generateBundle)?.call({ addWatchFile } as any, {} as any, bundle, false)
    await outputPlugin.closeBundle?.call({} as any)

    expect((bundle['app.wxss'] as any).source).toContain('.gap-4_d25{gap:17rpx}')
    expect((bundle['app.wxss'] as any).source).toContain('.author{color:red}')
    expect((bundle['app.wxss'] as any).source).not.toMatch(/@(plugin|source|theme)\b/)
    expect((bundle['app.wxss'] as any).source).not.toContain('managed-tailwindcss-entry')
    expect((bundle['late.wxss'] as any).source).toContain('.gap-4_d25{gap:17rpx}')
    expect((bundle['pages/index/index.wxml'] as any).source).toContain('gap-4_d25')
    expect((bundle['app.js'] as any).code).toContain('gap-4_d25')
    expect(transformedCssSources[0]).toMatch(/@plugin "@iconify\/tailwind4"/)
    expect(transformedCssSources[0]).toMatch(/@source "\.\/\*\*\/\*\.\{wxml,js,ts,vue\}"/)
    expect(transformedCssSources[0]).toMatch(/@theme default/)
    expect(mocks.removeTailwindSourceDirectivesRoot).toHaveBeenCalledOnce()
    expect(compiler.transformTemplate).toHaveBeenCalledWith(
      '<view class="gap-4.25" />',
      snapshot,
      { filename: 'pages/index/index.wxml' },
    )
    expect(mocks.createCompiler).toHaveBeenCalledWith(expect.objectContaining({
      compiler: {
        maxRoots: 32,
        onRootEvicted,
      },
      tailwindcss: { v4: { sources: [{ base: root, pattern: 'src/**/*.{vue,ts}', negated: false }] } },
    }))
    const generatedRequest = compiler.generate.mock.calls[0]![0]
    expect(generatedRequest.sourceOptions).toBeUndefined()
    const generatedSource = generatedRequest.source
    expect(generatedSource && {
      ...generatedSource,
      projectRoot: generatedSource.projectRoot.replaceAll('\\', '/'),
      base: generatedSource.base.replaceAll('\\', '/'),
      dependencies: generatedSource.dependencies.map(file => file.replaceAll('\\', '/')),
    }).toMatchObject({
      projectRoot: root.replaceAll('\\', '/'),
      base: path.dirname(entry).replaceAll('\\', '/'),
      css: `@import "${createRequire(import.meta.url).resolve('tailwindcss/index.css').replaceAll('\\', '/')}";`,
      dependencies: [entry.replaceAll('\\', '/')],
    })
    expect(calls).toEqual([
      'start',
      'load',
      'generate',
      'merge',
      'wxss',
      'wxss',
      'wxml',
      'js',
      'end',
    ])
    expect(dispose).toHaveBeenCalledOnce()
    expect(addWatchFile).toHaveBeenCalledWith(entry)
  })

  it('keeps managed style sidecar request identity visible to user pre plugins', () => {
    const entry = '/project/src/app.css'
    const plugin = getPlugins({ cssEntries: [entry] })[0]
    const resolveId = getHookHandler(plugin.resolveId)

    expect(resolveId?.call({} as any, './app.css', '/project/src/app.vue', {} as any)).toBeNull()
    const sidecar = createSidecarSourceSpecifier('/project/src/app.vue', entry, 'style')
    expect(resolveId?.call(
      {} as any,
      sidecar,
      undefined,
      {} as any,
    )).toBe(sidecar)
  })

  it('keeps dependency-only style requests out of every CSS generation hook', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tailwind-dependency-only-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'src/app.css')
    await fs.mkdir(path.dirname(entry), { recursive: true })
    await fs.writeFile(entry, '@import "tailwindcss";')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const request = createSidecarSourceSpecifier(path.join(root, 'src/app.ts'), entry, 'style', true)
    expect(getHookHandler(plugin.resolveId)?.call({} as any, request, undefined, {} as any)).toBeNull()
    expect(getHookHandler(plugin.load)?.call({} as any, request)).toBeNull()
    expect(getHookHandler(plugin.transform)?.call({} as any, 'export default "dependency";', request, {} as any)).toBeNull()
    expect(mocks.createCompiler).not.toHaveBeenCalled()
  })

  it('invalidates only changed files and removes generated entries when deleted', async () => {
    const entry = '/project/src/app.css'
    const snapshot = {
      classSet: new Set<string>(),
      dependencies: [entry],
      roots: [{ id: 'tailwind-root', revision: 1 }],
      sources: [],
      target: 'weapp' as const,
    }
    const compiler = {
      generate: vi.fn(async () => createTailwindGenerateResult('', snapshot)),
      mergeSnapshots: vi.fn(() => snapshot),
      transformCss: vi.fn(async (source: string) => ({ css: source })),
      invalidate: vi.fn(() => ['root']),
      remove: vi.fn(async () => {}),
      dispose: vi.fn(async () => {}),
    }
    mocks.createCompiler.mockReturnValue(compiler)
    const [plugin, outputPlugin] = getPlugins({ cssEntries: [entry] })
    const marker = getHookHandler(plugin.transform)?.call(
      {} as any,
      '@import "tailwindcss";',
      entry,
      {} as any,
    )?.code
    const bundle = {
      'app.wxss': {
        type: 'asset',
        fileName: 'app.wxss',
        source: marker,
      },
    } as unknown as OutputBundle

    await getHookHandler(plugin.generateBundle)?.call({ addWatchFile: vi.fn() } as any, {} as any, bundle, false)
    await getHookHandler(outputPlugin.generateBundle)?.call({ addWatchFile: vi.fn() } as any, {} as any, bundle, false)

    await plugin.watchChange?.('/project/src/pages/index.wxml', { event: 'update' } as any)
    expect(compiler.invalidate).toHaveBeenCalledWith([path.normalize('/project/src/pages/index.wxml')])

    await plugin.watchChange?.(entry, { event: 'delete' } as any)
    expect(compiler.remove).toHaveBeenCalledWith(expect.stringContaining('weapp-vite:tailwindcss:0:'))
  })

  it('replaces the managed physical CSS entry with its generator marker', () => {
    const entry = '/project/src/app.css'
    const plugin = getPlugins({ cssEntries: [entry] })[0]
    const transform = getHookHandler(plugin.transform)

    expect(transform?.call(
      {} as any,
      '@import "tailwindcss";',
      `${entry}?direct`,
      {} as any,
    )).toMatchObject({
      code: expect.stringContaining('managed_tailwindcss_entry_0'),
      map: null,
    })
  })

  it('does not steal an inline Vue style with the same text as a managed CSS entry', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-tailwindcss-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'src/app.css')
    await fs.mkdir(path.dirname(entry), { recursive: true })
    const source = '@import "tailwindcss";\n@source "./**/*.{wxml,js,ts,vue}";\n'
    await fs.writeFile(entry, source, 'utf8')

    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]
    const transform = getHookHandler(plugin.transform)

    expect(await transform?.call(
      { resolve: vi.fn(async () => null) } as any,
      source,
      `${path.join(root, 'src/app.vue')}?weapp-vite-vue&type=style&index=0&lang.css`,
      {} as any,
    )).toBeNull()
  })

  it.each(['configured', 'auto'] as const)('keeps %s external SFC Tailwind entries owned before SFC style normalization', async (mode) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-tailwindcss-'))
    temporaryRoots.push(root)
    const entry = path.join(root, 'src/app.css')
    const filename = path.join(root, 'src/app.vue')
    await fs.mkdir(path.dirname(entry), { recursive: true })
    const source = '@import "tailwindcss";\n\npage {\n  background-color: #f6f7fb;\n}\n'
    await fs.writeFile(entry, source)
    await fs.writeFile(filename, '<style src="./app.css"></style>')
    const parsed = await readAndParseSfc(filename, { resolveSrc: {} })
    const compiled = await compileVueStyleToWxss(parsed.descriptor.styles[0]!, { id: 'probe', filename })
    mocks.packageInfo = { version: '4.3.3' }
    const plugin = getPlugins(mode === 'configured' ? { cssEntries: [entry] } : undefined, root)[0]!
    const resolve = vi.fn(async () => ({ id: entry }))
    const request = buildWeappVueStyleRequest(filename, parsed.descriptor.styles[0]!, 0, { hmrToken: 2 })
    const resolved = await getHookHandler(plugin.resolveId)?.call({ resolve } as any, request, undefined, {} as any)

    expect(compiled.code).not.toBe(source)
    expect(resolve).toHaveBeenCalledWith('./app.css', filename.replaceAll('\\', '/'), { skipSelf: true })
    expect(resolved).toBe(request)
    const loaded = await getHookHandler(plugin.load)?.call({} as any, resolved as string)
    expect(loaded).toBeNull()
    const transformed = getHookHandler(plugin.transform)?.call({} as any, compiled.code, resolved as string, {} as any)
    expect(transformed?.code).toContain('managed_tailwindcss_entry_0')
    expect(transformed?.code).not.toContain('@import')
  })

  it('resolves managed SFC styles by block index and alias instead of matching their contents', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-tailwindcss-'))
    temporaryRoots.push(root)
    const filename = path.join(root, 'src/app.vue')
    const entry = path.join(root, 'src/styles/global.css')
    await fs.mkdir(path.dirname(entry), { recursive: true })
    await fs.writeFile(entry, '@import "tailwindcss";')
    await fs.writeFile(filename, '<style>.local { color: red; }</style><style src="@/styles/global.css"></style>')
    const plugin = getPlugins({ cssEntries: [entry] }, root)[0]!
    const resolve = vi.fn(async () => ({ id: entry }))
    const resolveId = getHookHandler(plugin.resolveId)!

    expect(await resolveId.call({ resolve } as any, `${filename}?weapp-vite-vue&type=style&index=0&lang.css`, undefined, {} as any)).toBeNull()
    expect(resolve).not.toHaveBeenCalled()
    const request = `${filename}?weapp-vite-vue&type=style&index=1&lang.css`
    expect(await resolveId.call({ resolve } as any, request, undefined, {} as any)).toBe(request)
    expect(resolve).toHaveBeenCalledWith('@/styles/global.css', filename.replaceAll('\\', '/'), { skipSelf: true })
  })

  it('does not replace CSS outside the managed entry set', () => {
    const plugin = getPlugins(true)[0]
    const transform = getHookHandler(plugin.transform)

    expect(transform?.call(
      {} as any,
      '.author { color: red; }',
      '/project/src/pages/index.css',
      {} as any,
    )).toBeNull()
  })

  it('keeps the original entry in the build graph when generation is disabled', () => {
    const entry = '/project/src/app.css'
    const plugin = getPlugins({ cssEntries: [entry], generator: false })[0]
    const resolveId = getHookHandler(plugin.resolveId)
    const transform = getHookHandler(plugin.transform)

    expect(resolveId?.call(
      {} as any,
      createSidecarSourceSpecifier('/project/src/app.ts', entry, 'style'),
      undefined,
      {} as any,
    )).toBeNull()
    expect(transform?.call(
      {} as any,
      '@import "tailwindcss";',
      entry,
      {} as any,
    )).toBeNull()
  })
})
