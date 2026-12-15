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

function createConfigService(srcRoot: string, sharedStrategy: 'duplicate' | 'hoist' = 'duplicate'): ConfigService {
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
      },
    },
  } as unknown as ConfigService
}

async function buildFixture(
  files: Record<string, string>,
  subPackageRoots: string[],
  entries: string[],
  sharedStrategy: 'duplicate' | 'hoist' = 'duplicate',
) {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-cross-package-group-')))
  const srcRoot = path.join(root, 'src')
  for (const [file, code] of Object.entries(files)) {
    const target = path.join(srcRoot, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, code)
  }

  const output = createSharedBuildOutput(createConfigService(srcRoot, sharedStrategy), () => subPackageRoots)
  const bundle = await rolldown({
    input: Object.fromEntries(entries.map(entry => [entry, path.join(srcRoot, `${entry}.ts`)])),
  })
  try {
    const { output: chunks } = await bundle.generate({
      format: 'cjs',
      codeSplitting: output.codeSplitting as any,
      chunkFileNames: '[name].js',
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
})
