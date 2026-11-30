import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createImportMetaDefineRegistry } from '../../../../utils/importMeta'
import { resolveAppPreludeCode } from './appPrelude'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('app prelude import.meta env', () => {
  it('defers env to native define only for the export runner module', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'weapp-prelude-env-'))
    roots.push(root)
    const preludePath = path.join(root, 'app.prelude.ts')
    await writeFile(
      preludePath,
      'globalThis.mode = import.meta.env.MODE\nglobalThis.url = import.meta.url\n',
    )
    const options = {
      importMetaDefineRegistry: createImportMetaDefineRegistry({ baseEnv: { MODE: 'production' } }),
      relativePath: 'app.prelude.ts',
    }

    const runner = await resolveAppPreludeCode(preludePath, { ...options, exportRunner: true })
    expect(runner).toContain('export function runAppPrelude()')
    expect(runner).toContain('import.meta.env.MODE')
    expect(runner).not.toContain('import.meta.url')

    const inlined = await resolveAppPreludeCode(preludePath, options)
    expect(inlined).toContain('"production"')
    expect(inlined).not.toContain('import.meta')
  })
})
