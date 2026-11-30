import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { precompileA2ui } from './index.ts'

const coreRoot = dirname(dirname(createRequire(import.meta.url).resolve('@a2ui/web_core')))
const basic = resolve(coreRoot, 'src/v1_0/schemas/catalogs/basic')

it('matches Core for every Basic Catalog entry and official example', () => {
  const script = fileURLToPath(new URL('./catalog/test.ts', import.meta.url))
  execFileSync(process.execPath, [script, coreRoot, resolve(basic, 'catalog.json'), resolve(basic, 'examples')], { timeout: 15_000 })
}, 20_000)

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
