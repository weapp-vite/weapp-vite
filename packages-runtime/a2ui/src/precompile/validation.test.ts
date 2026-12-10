import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { testCatalog } from '../testFixture'
import { compileCatalog } from './catalog/compiler.ts'
import { createCompiledCatalog } from './catalog/runtime.ts'
import { precompileA2ui } from './index.ts'
import { createPrecompiledPlugin } from './plugin.ts'

const coreRoot = dirname(dirname(createRequire(import.meta.url).resolve('@a2ui/web_core')))
const basic = resolve(coreRoot, 'src/v1_0/schemas/catalogs/basic')

it('matches Core for every Basic Catalog entry and official example', () => {
  const script = fileURLToPath(new URL('./catalog/test.ts', import.meta.url))
  execFileSync(process.execPath, [script, coreRoot, resolve(basic, 'catalog.json'), resolve(basic, 'examples')], { timeout: 15_000 })
}, 20_000)

it('compiles and validates a component using an absolute common types reference', async () => {
  const data = await compileCatalog(testCatalog, { coreRoot })
  expect(data.components.find(component => component.name === 'Text')?.validator).toMatchObject({
    properties: { text: { target: 'common:$defs/DynamicString' } },
  })

  const schema = createCompiledCatalog(data).components.get('Text')!.schema
  expect(schema.safeParse({ text: 'Hello' })).toEqual({
    success: true,
    data: { text: 'Hello', variant: 'body' },
  })
  expect(schema.safeParse({ text: { '@path': '/name' } }).success).toBe(true)
  expect(schema.safeParse({ text: 42 }).success).toBe(false)
})

it('matches the four Core wire validators and detects upstream drift', () => {
  const script = fileURLToPath(new URL('./wire/test.ts', import.meta.url))
  execFileSync(process.execPath, [script], {
    env: { ...process.env, A2UI_CORE_ROOT: coreRoot },
    timeout: 15_000,
  })
}, 20_000)

it('rejects an empty registry or an invalid subpackage path at build time', async () => {
  await expect(precompileA2ui({ catalogs: [] })).rejects.toThrow('at least one')
  await expect(precompileA2ui({ catalogs: [{}], subpackageRoot: '../outside' })).rejects.toThrow('relative mini-program subpackage')
})

it('loads the private runtime template for the public precompiled entry', async () => {
  const runtimeRoot = await mkdtemp(join(tmpdir(), 'wevu-a2ui-precompiled-'))
  const runtimeFile = join(runtimeRoot, 'precompiledRuntime.mjs')
  const expectedSource = 'export const generatedRuntime = true\n'

  try {
    await writeFile(runtimeFile, expectedSource)
    const { plugin } = createPrecompiledPlugin({ coreRoot, runtimeRoot, modules: {} })
    const resolveId = plugin.resolveId
    const load = plugin.load
    if (typeof resolveId !== 'function' || typeof load !== 'function') {
      throw new TypeError('The A2UI precompile hooks must be callable functions.')
    }

    const id = await resolveId.call({} as never, '@wevu/a2ui/precompiled', undefined, {} as never)
    expect(id).toBe('\0wevu-a2ui-precompiled:runtime/precompiledRuntime.mjs')
    if (typeof id !== 'string') {
      throw new TypeError('The public precompiled entry must resolve to a runtime module.')
    }

    const watchedFiles: string[] = []
    const source = await load.call(
      { addWatchFile: (file: string) => watchedFiles.push(file) } as never,
      id,
      {} as never,
    )
    expect(source).toBe(expectedSource)
    expect(watchedFiles).toEqual([runtimeFile])
  }
  finally {
    await rm(runtimeRoot, { recursive: true, force: true })
  }
})
