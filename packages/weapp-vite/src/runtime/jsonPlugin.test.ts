import os from 'node:os'
import path from 'node:path'
import { fs } from '@weapp-core/shared/fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '../context/shared'
import { compilerSourceId } from '../plugins/compilerPlugin/hmr'
import { setCompilerSourceSnapshot } from '../plugins/utils/sourceSnapshot'
import { createJsonServicePlugin } from './jsonPlugin'
import { createRuntimeState } from './runtimeState'

function createTestContext(cwd: string, pages: string[] = ['pages/index/index']) {
  const runtimeState = createRuntimeState()
  const ctx = {
    runtimeState,
    configService: {
      options: {
        cwd,
      },
      defineImportMetaEnv: {},
      importMetaDefineEntries: {},
      aliasEntries: [],
      platform: 'weapp',
      packageJson: {
        dependencies: {},
      },
      weappViteConfig: {},
    },
    autoRoutesService: {
      ensureFresh: async () => {},
      getSignature: () => JSON.stringify({ pages }),
      getReference: () => ({
        pages,
        entries: [...pages],
        subPackages: [],
      }),
    },
  } as any

  createJsonServicePlugin(ctx)
  return ctx
}

const tempRoots: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(tempRoots.splice(0).map(root => fs.remove(root)))
})

describe('runtime/jsonPlugin', () => {
  it.each(['json', 'json.ts'])('reads and caches pinned %s content instead of later disk saves', async (extension) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-pinned-json-'))
    tempRoots.push(root)
    const file = path.join(root, `app.${extension}`)
    const source = (title: string) => {
      const json = JSON.stringify({ pages: ['pages/index/index'], window: { navigationBarTitleText: title } })
      return extension === 'json' ? json : `export default ${json}`
    }
    await fs.writeFile(file, source('future'))
    const ctx = createTestContext(root)
    setCompilerSourceSnapshot(ctx.configService, new Map([[compilerSourceId(file), source('first')]]))
    const first = await ctx.jsonService.read(file)
    expect(first.window.navigationBarTitleText).toBe('first')
    await fs.writeFile(file, source('later'))
    expect(await ctx.jsonService.read(file)).toBe(first)
    setCompilerSourceSnapshot(ctx.configService, new Map([[compilerSourceId(file), source('second')]]))
    expect((await ctx.jsonService.read(file)).window.navigationBarTitleText).toBe('second')
  })

  it('loads script JSON without option warnings and applies import.meta.env defines', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const srcRoot = path.join(root, 'src')
    await fs.ensureDir(srcRoot)
    const entry = path.join(srcRoot, 'app.json.ts')
    await fs.writeFile(entry, `export default { pages: ['pages/index/index'] }\n`, 'utf8')

    const ctx = createTestContext(root)
    const warn = vi.spyOn(console, 'warn')
    const result = await ctx.jsonService.read(entry)
    expect(warn.mock.calls.flat().join('\n')).not.toMatch(/Unknown input options/)

    expect(result).toEqual({
      pages: ['pages/index/index'],
      subPackages: [],
    })

    const page = path.join(srcRoot, 'index.json.ts')
    ctx.configService.importMetaDefineEntries = {
      'import.meta.env.PLATFORM': JSON.stringify('weapp'),
      'import.meta.env.ENABLED': true,
    }
    await fs.writeFile(page, 'export default { navigationBarTitleText: import.meta.env.ENABLED ? import.meta.env.PLATFORM : "disabled" }')
    expect(await ctx.jsonService.read(page)).toEqual({ navigationBarTitleText: 'weapp' })
  })

  it('normalizes legacy app.json subpackages without keeping both fields', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const srcRoot = path.join(root, 'src')
    await fs.ensureDir(srcRoot)
    const entry = path.join(srcRoot, 'app.json')
    await fs.writeFile(entry, JSON.stringify({
      pages: ['pages/index/index'],
      subpackages: [
        { root: 'pkg', pages: ['detail/index'] },
      ],
    }), 'utf8')

    const ctx = createTestContext(root)
    const result = await ctx.jsonService.read(entry)

    expect(result).toEqual({
      pages: ['pages/index/index'],
      subPackages: [
        { root: 'pkg', pages: ['detail/index'] },
      ],
    })
  })

  it('does not normalize project.miniapp.json as app.json', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const entry = path.join(root, 'project.miniapp.json')
    await fs.writeFile(entry, JSON.stringify({
      miniVersion: 'v2',
      name: '多端应用',
    }), 'utf8')

    const ctx = createTestContext(root)
    const result = await ctx.jsonService.read(entry)

    expect(result).toEqual({
      miniVersion: 'v2',
      name: '多端应用',
    })
  })

  it('inlines weapp-vite/auto-routes imports before executing app.json.ts', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const srcRoot = path.join(root, 'src')
    await fs.ensureDir(srcRoot)
    const entry = path.join(srcRoot, 'app.json.ts')
    await fs.writeFile(entry, [
      `import routes, { pages } from 'weapp-vite/auto-routes'`,
      '',
      'export default {',
      '  pages,',
      '  subPackages: routes.subPackages,',
      '}',
      '',
    ].join('\n'), 'utf8')

    const ctx = createTestContext(root, ['pages/home/index'])
    const result = await ctx.jsonService.read(entry)

    expect(result).toEqual({
      pages: ['pages/home/index'],
      subPackages: [],
    })
    expect(await fs.pathExists(path.join(srcRoot, '.app.json.auto-routes-inline.ts'))).toBe(false)
  })

  it('reads from disk when mtime and signature are fresh but the LRU value is missing', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const srcRoot = path.join(root, 'src')
    await fs.ensureDir(srcRoot)
    const entry = path.join(srcRoot, 'app.json')
    await fs.writeFile(entry, JSON.stringify({
      pages: ['pages/index/index'],
    }), 'utf8')

    const ctx = createTestContext(root)
    const fileStat = await fs.stat(entry)
    ctx.runtimeState.json.cache.mtimeMap.set(entry, fileStat.mtimeMs)
    ctx.runtimeState.json.cache.signatureMap.set(entry, JSON.stringify({ pages: ['pages/index/index'] }))

    const result = await ctx.jsonService.read(entry)

    expect(result).toEqual({
      pages: ['pages/index/index'],
      subPackages: [],
    })
    expect(ctx.runtimeState.json.cache.get(entry)).toEqual(result)
  })

  it('still diagnoses malformed route JSON, missing script dependencies and required files', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const json = path.join(root, 'index.json')
    const script = path.join(root, 'index.json.ts')
    const missing = path.join(root, 'missing.json')
    await fs.writeFile(json, '{]')
    await fs.writeFile(script, `import { readFile } from 'node:fs/promises'; export default () => readFile(${JSON.stringify(missing)})`)
    const ctx = createTestContext(root)
    const errors = vi.spyOn(logger, 'error').mockImplementation(() => {})

    for (const file of [json, script]) {
      expect(await ctx.jsonService.read(file, 'throw-if-missing')).toBeUndefined()
      expect(errors).toHaveBeenLastCalledWith(`残破的 JSON 文件：${file}`)
    }
    expect(await ctx.jsonService.read(missing)).toBeUndefined()
    expect(errors).toHaveBeenLastCalledWith(`残破的 JSON 文件：${missing}`)
  })

  it('retries a native JSON read while an editor is still writing the file', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'weapp-vite-json-plugin-'))
    tempRoots.push(root)
    const entry = path.join(root, 'pages/index/index.json')
    await fs.ensureDir(path.dirname(entry))
    await fs.writeFile(entry, '', 'utf8')
    const restore = setTimeout(() => {
      void fs.writeFile(entry, JSON.stringify({ navigationBarTitleText: 'ready' }), 'utf8')
    }, 20)

    const ctx = createTestContext(root)
    const result = await ctx.jsonService.read(entry)
    clearTimeout(restore)

    expect(result).toEqual({ navigationBarTitleText: 'ready' })
  })
})
