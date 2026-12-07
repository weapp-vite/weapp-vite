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
 * duplicate 策略下：packageA 的两个页面都引用 `composables/form.ts`（只属于 packageA，命名为 packageA/common），
 * form 又依赖同时被 packageB 引用的 `shared/desc.ts`（跨分包，应得到 packageA+packageB 的组合共享名称）。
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

function createConfigService(srcRoot: string): ConfigService {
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
        sharedStrategy: 'duplicate',
      },
    },
  } as unknown as ConfigService
}

async function buildFixture(files: Record<string, string>, subPackageRoots: string[], entries: string[]) {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'weapp-vite-cross-package-group-')))
  const srcRoot = path.join(root, 'src')
  for (const [file, code] of Object.entries(files)) {
    const target = path.join(srcRoot, file)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, code)
  }

  const output = createSharedBuildOutput(createConfigService(srcRoot), () => subPackageRoots)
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
})
