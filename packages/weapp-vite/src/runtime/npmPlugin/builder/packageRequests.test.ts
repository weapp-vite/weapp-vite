import os from 'node:os'
import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, expect, it, vi } from 'vitest'
import { collectCopiedPackageRequests } from './packageRequests'

const roots: string[] = []
async function fixture(files: Record<string, string>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'copied-requests-'))
  roots.push(root)
  for (const [name, source] of Object.entries(files)) {
    await fs.outputFile(path.join(root, name), source)
  }
  return root
}

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(roots.splice(0).map(root => fs.remove(root)))
})

it('resolves external calls by their individual scope and preserves module requests in file order', async () => {
  const root = await fixture({
    'a.cjs': [
      'function local(require) { return require("shadowed") }',
      'function sibling() { return require("external") }',
      'function other(require) { return require("external") }',
      'require("./relative"); require("node:path"); require("embedded");',
      'requ\\u0069re("escaped"); return require("external")',
    ].join('\n'),
    'miniprogram_npm/embedded/index.js': 'module.exports = 1',
    'sub/b.mjs': [
      'import "alpha"; export * from "beta"; export { a } from "gamma";',
      'function lazy() { return import("@scope/pkg/lazy") }',
      'const text = "require(\'fake\')"; /* require("comment") */',
    ].join('\n'),
    'sub/c.js': 'require("embedded"); function f() { const require = () => 0; require("ignored") }',
  })
  expect(await collectCopiedPackageRequests(root, ['miniprogram_npm'])).toEqual([
    { relativeFile: 'a.cjs', specifier: 'escaped' },
    { relativeFile: 'a.cjs', specifier: 'external' },
    ...['@scope/pkg/lazy', 'alpha', 'beta', 'gamma'].map(specifier => ({ relativeFile: 'sub/b.mjs', specifier })),
  ])
})

it('reports the earliest syntax error even when another read in the batch rejects', async () => {
  const root = await fixture({ 'a.cjs': 'const broken =', 'z.js': 'require("z")' })
  const read = fs.readFile.bind(fs)
  const observed: string[] = []
  vi.spyOn(fs, 'readFile').mockImplementation(async (file: any, ...args: any[]) => {
    observed.push(path.basename(file))
    if (file === path.join(root, 'z.js')) {
      throw new Error('later read failed')
    }
    return read(file, ...args)
  })
  await expect(collectCopiedPackageRequests(root, [])).rejects.toMatchObject({ code: 'BABEL_PARSER_SYNTAX_ERROR' })
  expect(observed).toEqual(['a.cjs', 'z.js'])
})
