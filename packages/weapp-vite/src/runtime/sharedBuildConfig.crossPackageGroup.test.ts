import type { OutputChunk } from 'rolldown'
import type { ConfigService } from './config/types'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { rolldown } from 'rolldown'
import { afterEach, describe, expect, it } from 'vitest'
import { __clearSharedChunkDiagnosticsForTest } from './chunkStrategy'
import { createSharedBuildOutput } from './sharedBuildConfig'

const SUB_PACKAGE_ROOTS = ['packageA', 'packageB']

/**
 * 共享分组回归：`composables/form.ts` 只被 packageA 的两个页面引用，其依赖 `shared/desc.ts` 同时被 packageB 引用。
 * duplicate 下 form 得到 `packageA/common`，desc 得到 packageA+packageB 的组合共享名称；
 * hoist 下 form 留在 `packageA/common`，desc 留在主包 `common.js`，两者都不会被依赖收集吞并。
 */
const FILES: Record<string, string> = {
  'packageA/pages/a.ts': `import { useForm } from '../../composables/form'\nexport const a = useForm('a')\n`,
  'packageA/pages/b.ts': `import { useForm } from '../../composables/form'\nexport const b = useForm('b')\n`,
  'packageB/pages/c.ts': `import { formatDesc } from '../../shared/desc'\nexport const c = formatDesc('c')\n`,
  'composables/form.ts': `import { formatDesc } from '../shared/desc'\nexport function useForm(value: string) { return { form: formatDesc(value) } }\n`,
  'shared/desc.ts': `export function formatDesc(value: string) { return \`desc:\${value}\` }\n`,
}

let root: string | undefined

afterEach(async () => {
  __clearSharedChunkDiagnosticsForTest()
  if (root) {
    await rm(root, { recursive: true, force: true })
    root = undefined
  }
})

function createConfigService(
  srcRoot: string,
  sharedStrategy: 'duplicate' | 'hoist' = 'duplicate',
  chunkOptions: { preserveModules?: string[] } = {},
): ConfigService {
  return {
    cwd: path.dirname(srcRoot),
    absoluteSrcRoot: srcRoot,
    relativeAbsoluteSrcRoot: (id: string) => {
      const relative = path.relative(srcRoot, id).split(path.sep).join('/')
      return relative.startsWith('..') ? id : relative
    },
    isDev: false,
    weappViteConfig: {
      chunks: {
        sharedStrategy,
        sharedMode: 'common',
        ...chunkOptions,
      },
    },
  } as unknown as ConfigService
}

async function buildFixture(
  files: Record<string, string>,
  subPackageRoots: string[],
  entries: string[],
  sharedStrategy: 'duplicate' | 'hoist' = 'duplicate',
  chunkOptions: { preserveModules?: string[] } = {},
) {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-cross-package-group-')))
  const srcRoot = path.join(root, 'src')
  for (const [file, code] of Object.entries(files)) {
    const target = path.join(srcRoot, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, code)
  }

  const output = createSharedBuildOutput(createConfigService(srcRoot, sharedStrategy, chunkOptions), () => subPackageRoots)
  const bundle = await rolldown({
    input: Object.fromEntries(entries.map(entry => [entry, path.join(srcRoot, `${entry}.ts`)])),
  })
  try {
    const { output: chunks } = await bundle.generate({
      format: 'cjs',
      codeSplitting: output.codeSplitting as any,
      chunkFileNames: output.chunkFileNames,
    })
    return chunks.filter((item): item is OutputChunk => item.type === 'chunk')
  }
  finally {
    await bundle.close()
  }
}

function findChunkOf(chunks: OutputChunk[], relativeModule: string) {
  return chunks.find(chunk => chunk.moduleIds.some(id => id.split(path.sep).join('/').endsWith(`/src/${relativeModule}`)))
}

describe('cross-package shared chunk group', () => {
  it.each(['duplicate', 'hoist'] as const)('下沉 %s 下单包独占的懒加载入口，但不改变跨包目标', async (strategy) => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `export const a = () => import('../../shared/lazy')\nexport const both = () => import('../../shared/both')`,
      'packageA/pages/b.ts': `export const b = () => import('../../shared/lazy')`,
      'packageB/pages/c.ts': `export const c = () => import('../../shared/both')`,
      'shared/lazy.ts': `export const value = 'only-a'`,
      'shared/both.ts': `export const value = 'a-and-b'`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', 'packageB/pages/c'], strategy)
    expect(findChunkOf(chunks, 'shared/lazy.ts')?.fileName).toBe('packageA/lazy.js')
    expect(findChunkOf(chunks, 'shared/both.ts')?.fileName).toBe('both.js')
    expect(findChunkOf(chunks, 'packageA/pages/a.ts')?.dynamicImports).toContain('packageA/lazy.js')
    expect(findChunkOf(chunks, 'packageB/pages/c.ts')?.dynamicImports).toContain('both.js')
  })

  it('keeps modules shared across sub-packages out of a sub-package local chunk', async () => {
    const chunks = await buildFixture(FILES, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', 'packageB/pages/c'])

    const formChunk = findChunkOf(chunks, 'composables/form.ts')
    const descChunk = findChunkOf(chunks, 'shared/desc.ts')

    expect(formChunk?.name).toBe('packageA/common')
    // 修复前 desc 会随 form 的依赖收集进入 packageA/common.js，packageB 只能跨分包引用或整块复制
    // Rolldown 会把块名里的 `+` 清洗成 `_`
    expect(descChunk?.name).toMatch(/^weapp_shared_virtual\/packageA[+_]packageB\/common$/)
    expect(descChunk).not.toBe(formChunk)
  })

  it('keeps cross-package dependencies of a sub-package local chunk in the main common under hoist', async () => {
    const chunks = await buildFixture(FILES, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', 'packageB/pages/c'], 'hoist')

    const formChunk = findChunkOf(chunks, 'composables/form.ts')
    const descChunk = findChunkOf(chunks, 'shared/desc.ts')

    expect(formChunk?.name).toBe('packageA/common')
    expect(formChunk?.imports).toEqual(['common.js'])
    expect(descChunk?.name).toBe('common')
    expect(descChunk?.imports).toEqual([])
    expect(descChunk).not.toBe(formChunk)

    const pageC = findChunkOf(chunks, 'packageB/pages/c.ts')
    expect(pageC?.imports).toEqual(['common.js'])
    expect(pageC?.code).toMatch(/require\(['"]\.\.\/\.\.\/common\.js['"]\)/)
    expect(pageC?.code).not.toContain('packageA/common')
  })

  it('keeps shared modules with distinct consumer sets in separate chunks', async () => {
    const chunks = await buildFixture({
      'pkg/a/page.ts': `import { nested } from '../../shared/nested'\nexport const value = nested('left')\n`,
      'pkg_a/page.ts': `import { flat } from '../shared/flat'\nexport const value = flat('right')\n`,
      'other/page.ts': `import { nested } from '../shared/nested'\nimport { flat } from '../shared/flat'\nexport const value = [nested('both'), flat('both')]\n`,
      'shared/nested.ts': `export function nested(value: string) { return 'nested:' + value }\n`,
      'shared/flat.ts': `export function flat(value: string) { return 'flat:' + value }\n`,
    }, ['pkg/a', 'pkg_a', 'other'], ['pkg/a/page', 'pkg_a/page', 'other/page'])

    const nestedChunk = findChunkOf(chunks, 'shared/nested.ts')
    const flatChunk = findChunkOf(chunks, 'shared/flat.ts')

    expect(nestedChunk).toBeDefined()
    expect(flatChunk).toBeDefined()
    expect(nestedChunk).not.toBe(flatChunk)
    expect(findChunkOf(chunks, 'pkg/a/page.ts')?.imports).toEqual([nestedChunk?.fileName])
    expect(findChunkOf(chunks, 'pkg_a/page.ts')?.imports).toEqual([flatChunk?.fileName])
    expect(findChunkOf(chunks, 'other/page.ts')?.imports).toEqual(expect.arrayContaining([nestedChunk?.fileName, flatChunk?.fileName]))
  })

  it('keeps a module consumed only by one sub-package inside that sub-package under hoist', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `import { useForm } from '../../composables/form'\nexport const a = useForm('a')\n`,
      'packageA/pages/b.ts': `import { useForm } from '../../composables/form'\nexport const b = useForm('b')\n`,
      'composables/form.ts': `export function useForm(value: string) { return { form: value } }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist')

    const formChunk = findChunkOf(chunks, 'composables/form.ts')
    expect(formChunk?.name).toBe('packageA/common')
    expect(formChunk?.fileName).toBe('packageA/common.js')

    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')
    expect(pageA?.imports).toEqual(['packageA/common.js'])
    expect(pageA?.code).toMatch(/require\(['"]\.\.\/common\.js['"]\)/)
  })

  it.each([
    { entry: 'pages/index/main', via: 'form', local: false },
    { entry: 'packageB/pages/c', via: 'form', local: false },
    { entry: 'packageA/pages/c', via: 'form', local: true },
    { entry: 'pages/index/main', via: 'helper', local: false },
    { entry: 'packageA/pages/c', via: 'helper', local: false },
    { entry: 'pages/index/main', via: 'sharedHelper', local: false },
    { entry: 'packageA/pages/c', via: 'sharedHelper', local: true },
  ])('hoist accounts for $entry dynamically loading $via', async ({ entry, via, local }) => {
    // helper 由一个页面静态引用，保留独立的动态入口。sharedHelper 由两个页面静态复用，参与共享分组。
    const target = via === 'form' ? 'form' : 'helper'
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `import { useForm } from '../../composables/${target}'\nexport const a = useForm('a')`,
      'packageA/pages/b.ts': via === 'sharedHelper'
        ? `import { useForm } from '../../composables/form'\nimport { useForm as helper } from '../../composables/helper'\nexport const b = [useForm('b'), helper('b')]`
        : FILES['packageA/pages/b.ts'],
      'composables/form.ts': `export function useForm(value: string) { return { form: value } }`,
      'composables/helper.ts': `import { useForm as form } from './form'\nexport function useForm(value: string) { return form(value) }`,
      [`${entry}.ts`]: `export const load = () => import('../../composables/${target}').then(m => m.useForm('lazy'))`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', entry], 'hoist')

    const form = findChunkOf(chunks, 'composables/form.ts')!
    const loader = findChunkOf(chunks, `${entry}.ts`)!
    const loaded = findChunkOf(chunks, `composables/${target}.ts`)!
    expect(form.fileName.startsWith('packageA/')).toBe(local)
    expect(form.fileName).not.toMatch(/^packageB\//)
    expect(loader.dynamicImports).toContain(loaded.fileName)
    if (loaded !== form) {
      expect(loaded.imports).toContain(form.fileName)
    }
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('keeps a hoisted vendor reachable from a private lazy relay and a second page', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `export const load = () => import('../helper').then(m => m.value)\n`,
      'packageA/helper.ts': `import { vendor } from '../node_modules/fake-pkg/index.js'\nexport const value = vendor('lazy')\n`,
      'packageA/pages/b.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const b = vendor('b')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist')

    const relay = findChunkOf(chunks, 'packageA/helper.ts')!
    const dependency = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')!
    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')!
    const pageB = findChunkOf(chunks, 'packageA/pages/b.ts')!

    expect(relay.fileName).toBe('packageA/helper.js')
    expect(relay.imports).toContain(dependency.fileName)
    expect(dependency.fileName).toBe('vendors.js')
    expect(pageA.dynamicImports).toContain(relay.fileName)
    expect(pageB.imports).toContain(dependency.fileName)
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code, chunk.fileName).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('keeps hoisted vendors in the main package through nested in-package dynamic entries', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `export const load = () => import('../helper').then(m => m.load())\n`,
      'packageA/helper.ts': `export const load = () => import('./nested').then(m => m.value)\n`,
      'packageA/nested.ts': `import { vendor } from '../node_modules/fake-pkg/index.js'\nexport const value = vendor('nested')\n`,
      'packageA/pages/b.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const b = vendor('b')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist')

    const helper = findChunkOf(chunks, 'packageA/helper.ts')!
    const nested = findChunkOf(chunks, 'packageA/nested.ts')!
    const dependency = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')!
    expect(helper.fileName).toBe('packageA/helper.js')
    expect(helper.dynamicImports).toContain(nested.fileName)
    expect(nested.imports).toContain(dependency.fileName)
    expect(dependency.fileName).toBe('vendors.js')
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code, chunk.fileName).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('keeps preserved main-package relay dependencies out of sub-package vendors', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `export const load = () => import('../helper').then(m => m.value)\n`,
      'packageA/helper.ts': `import { relay } from '../shared/relay'\nexport const value = relay()\n`,
      'shared/relay.ts': `import { vendor } from '../node_modules/fake-pkg/index.js'\nexport function relay() { return vendor('relay') }\n`,
      'packageA/pages/b.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const b = vendor('b')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist', { preserveModules: ['shared/**'] })

    const relay = findChunkOf(chunks, 'shared/relay.ts')!
    const dependency = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')!
    expect(relay.fileName).toBe('shared/relay.js')
    expect(relay.imports).toContain(dependency.fileName)
    expect(dependency.fileName).toBe('vendors.js')
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code, chunk.fileName).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('duplicate accounts for main-package dynamic importers of sub-package shared modules', async () => {
    const chunks = await buildFixture({
      'pages/index/main.ts': `export const load = () => import('../../composables/form').then(m => m.useForm('lazy'))`,
      'packageA/pages/a.ts': `import { useForm } from '../../composables/form'\nexport const a = useForm('a')`,
      'packageA/pages/b.ts': `import { useForm } from '../../composables/form'\nexport const b = useForm('b')`,
      'composables/form.ts': `export function useForm(value: string) { return { form: value } }`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', 'pages/index/main'], 'duplicate')

    // 主包动态引用后，form 仍按跨包共享处理，不能只下沉到 packageA。
    const form = findChunkOf(chunks, 'composables/form.ts')!
    const loader = findChunkOf(chunks, 'pages/index/main.ts')!
    expect(form.name).toBe('common')
    expect(loader.dynamicImports).toContain(form.fileName)
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('duplicate keeps relay dependencies in the main common when main loads a sub-package relay dynamically', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `import { helper } from '../../composables/helper'\nexport const a = helper('a')`,
      'packageA/pages/b.ts': `import { useForm } from '../../composables/form'\nexport const b = useForm('b')`,
      'composables/helper.ts': `import { useForm } from './form'\nexport function helper(value: string) { return useForm(value) }`,
      'composables/form.ts': `export function useForm(value: string) { return { form: value } }`,
      'pages/index/main.ts': `export const load = () => import('../../composables/helper').then(m => m.helper('lazy'))`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b', 'pages/index/main'], 'duplicate')

    // helper 仅一个页面静态引用，作为主包的独立动态入口输出；form 不能穿透它下沉到 packageA。
    const form = findChunkOf(chunks, 'composables/form.ts')!
    expect(form.name).toBe('common')
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('duplicate keeps a single-importer in-package module reachable from main without cross-package references', async () => {
    // 单静态引用不参与共享命名，由默认落位决定；落位必须让两侧引用都留在主包内。
    const chunks = await buildFixture({
      'packageA/shared/util.ts': `export function util(value: string) { return 'util:' + value }`,
      'packageA/pages/a.ts': `import { util } from '../shared/util'\nexport const a = util('a')`,
      'pages/index/main.ts': `export const load = () => import('../../packageA/shared/util').then(m => m.util('lazy'))`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'pages/index/main'], 'duplicate')

    const utilChunk = findChunkOf(chunks, 'packageA/shared/util.ts')!
    expect(utilChunk.fileName.startsWith('packageA/')).toBe(false)
    expect(findChunkOf(chunks, 'packageA/pages/a.ts')?.imports).toContain(utilChunk.fileName)
    expect(findChunkOf(chunks, 'pages/index/main.ts')?.dynamicImports).toContain(utilChunk.fileName)
    for (const chunk of chunks) {
      expect(chunk.code).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
  })

  it('keeps hoisting to the main package when both sides consume the module', async () => {
    const chunks = await buildFixture({
      'pages/index.ts': `import { useForm } from '../composables/form'\nexport const index = useForm('index')\n`,
      'packageA/pages/a.ts': `import { useForm } from '../../composables/form'\nexport const a = useForm('a')\n`,
      'packageA/pages/b.ts': `import { useForm } from '../../composables/form'\nexport const b = useForm('b')\n`,
      'composables/form.ts': `export function useForm(value: string) { return { form: value } }\n`,
    }, SUB_PACKAGE_ROOTS, ['pages/index', 'packageA/pages/a', 'packageA/pages/b'], 'hoist')

    const formChunk = findChunkOf(chunks, 'composables/form.ts')
    expect(formChunk?.name).toBe('common')
    expect(formChunk?.fileName).toBe('common.js')

    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')
    expect(pageA?.imports).toEqual(['common.js'])
    expect(pageA?.code).toMatch(/require\(['"]\.\.\/\.\.\/common\.js['"]\)/)
    const indexPage = findChunkOf(chunks, 'pages/index.ts')
    expect(indexPage?.imports).toEqual(['common.js'])
    expect(indexPage?.code).toMatch(/require\(['"]\.\.\/common\.js['"]\)/)
  })

  it('keeps a hoisted vendor used by one sub-package in that sub-package vendor chunk', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const a = vendor('a')\n`,
      'packageA/pages/b.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const b = vendor('b')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.name).toBe('packageA/vendors')
    expect(vendorChunk?.fileName).toBe('packageA/vendors.js')
    expect(chunks.some(chunk => chunk.fileName === 'vendors.js')).toBe(false)

    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')
    expect(pageA?.imports).toEqual(['packageA/vendors.js'])
    expect(pageA?.code).toMatch(/require\(['"]\.\.\/vendors\.js['"]\)/)
  })

  it('inlines a hoisted vendor used only by one sub-package page', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const a = vendor('a')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.fileName).toBe('packageA/pages/a.js')
    expect(chunks.some(chunk => chunk.name.includes('vendors') || chunk.fileName.endsWith('vendors.js'))).toBe(false)

    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')
    expect(pageA?.imports).toEqual([])
    expect(pageA?.code).toContain('vendor:')
  })

  it('keeps a dynamically loaded vendor used by one sub-package page in that sub-package vendor chunk', async () => {
    const chunks = await buildFixture({
      'packageA/pages/a.ts': `export const load = () => import('../../node_modules/fake-pkg/index.js').then(m => m.vendor('lazy'))\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.name).toBe('packageA/vendors')
    expect(vendorChunk?.fileName).toBe('packageA/vendors.js')
    expect(chunks.some(chunk => chunk.fileName === 'vendors.js')).toBe(false)

    const pageA = findChunkOf(chunks, 'packageA/pages/a.ts')
    expect(pageA?.dynamicImports).toEqual(['packageA/vendors.js'])
    expect(pageA?.code).toMatch(/require\(['"]\.\.\/vendors\.js['"]\)/)
  })

  it('keeps a dynamically loaded vendor used by one main-package module in the root vendor chunk', async () => {
    const chunks = await buildFixture({
      'pages/index.ts': `export const load = () => import('../node_modules/fake-pkg/index.js').then(m => m.vendor('lazy'))\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['pages/index'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.name).toBe('vendors')
    expect(vendorChunk?.fileName).toBe('vendors.js')
    expect(chunks.some(chunk => chunk.fileName === 'packageA/vendors.js')).toBe(false)

    const indexPage = findChunkOf(chunks, 'pages/index.ts')
    expect(indexPage?.dynamicImports).toEqual(['vendors.js'])
    expect(indexPage?.code).toMatch(/require\(['"]\.\.\/vendors\.js['"]\)/)
  })

  it('inlines a hoisted vendor used only by one main-package module', async () => {
    const chunks = await buildFixture({
      'pages/index.ts': `import { vendor } from '../node_modules/fake-pkg/index.js'\nexport const index = vendor('index')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['pages/index'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.fileName).toBe('pages/index.js')
    expect(chunks.some(chunk => chunk.name.includes('vendors') || chunk.fileName === 'vendors.js')).toBe(false)

    const indexPage = findChunkOf(chunks, 'pages/index.ts')
    expect(indexPage?.imports).toEqual([])
    expect(indexPage?.code).toContain('vendor:')
  })

  it('keeps a hoisted vendor shared with the main package in the root vendor chunk', async () => {
    const chunks = await buildFixture({
      'pages/index.ts': `import { vendor } from '../node_modules/fake-pkg/index.js'\nexport const index = vendor('index')\n`,
      'packageA/pages/a.ts': `import { vendor } from '../../node_modules/fake-pkg/index.js'\nexport const a = vendor('a')\n`,
      'node_modules/fake-pkg/index.js': `export function vendor(value) { return 'vendor:' + value }\n`,
    }, SUB_PACKAGE_ROOTS, ['pages/index', 'packageA/pages/a'], 'hoist')

    const vendorChunk = findChunkOf(chunks, 'node_modules/fake-pkg/index.js')
    expect(vendorChunk?.name).toBe('vendors')
    expect(vendorChunk?.fileName).toBe('vendors.js')
    expect(chunks.some(chunk => chunk.fileName === 'packageA/vendors.js')).toBe(false)

    expect(findChunkOf(chunks, 'pages/index.ts')?.imports).toEqual(['vendors.js'])
    expect(findChunkOf(chunks, 'packageA/pages/a.ts')?.imports).toEqual(['vendors.js'])
  })

  it.each([
    { kind: 'static', relay: 'packageA/helper', local: false },
    { kind: 'nested', relay: 'packageA/helper', local: false },
    { kind: 'indirect', relay: 'packageA/helper', local: false },
    { kind: 'preserved', relay: 'shared/helper', local: false },
    { kind: 'preserved', relay: 'packageA/helper', local: true },
  ])('hoist respects the output boundary of $kind vendor consumer $relay', async ({ kind, relay, local }) => {
    const vendor = 'node_modules/fake-pkg/index.js'
    const nested = kind === 'nested'
    const preserved = kind === 'preserved'
    const chunks = await buildFixture({
      'packageA/pages/a.ts': preserved
        ? `import { value } from '../../${relay}'\nexport const a = value`
        : `export const load = () => import('../../${relay}').then(m => m.value)`,
      'packageA/pages/b.ts': `import { vendor } from '../../${vendor}'\nexport const b = vendor('b')`,
      [`${relay}.ts`]: nested
        ? `export const value = () => import('../${vendor}').then(m => m.vendor('lazy'))`
        : kind === 'indirect'
          ? `export { value } from './leaf'`
          : `import { vendor } from '../${vendor}'\nexport const value = vendor('lazy')`,
      'packageA/leaf.ts': `import { vendor } from '../${vendor}'\nexport const value = vendor('leaf')`,
      [vendor]: `export function vendor(value) { return 'vendor:' + value }`,
    }, SUB_PACKAGE_ROOTS, ['packageA/pages/a', 'packageA/pages/b'], 'hoist', preserved ? { preserveModules: [`${relay}.ts`] } : undefined)

    const consumer = findChunkOf(chunks, `${relay}.ts`)!
    const dependency = findChunkOf(chunks, vendor)!
    const loader = findChunkOf(chunks, 'packageA/pages/a.ts')!
    expect(preserved ? loader.imports : loader.dynamicImports).toContain(consumer.fileName)
    expect(nested ? consumer.dynamicImports : consumer.imports).toContain(dependency.fileName)
    expect(findChunkOf(chunks, 'packageA/pages/b.ts')?.imports).toContain(dependency.fileName)
    expect(consumer.fileName.startsWith('packageA/')).toBe(!preserved || local)
    for (const chunk of chunks.filter(chunk => !chunk.fileName.startsWith('packageA/'))) {
      expect(chunk.code, chunk.fileName).not.toMatch(/require\(['"][^'"]*packageA\//)
    }
    expect(dependency.fileName.startsWith('packageA/')).toBe(local)
  })
})
