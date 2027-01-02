import os from 'node:os'

import { fs } from '@weapp-core/shared/fs'
import path from 'pathe'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { normalizeMiniprogramPackageJsModules, transformJsModuleToCjs } from './builder/jsModule'

const tempDirs: string[] = []

async function createTempDir() {
  const dir = await fs.mkdtemp(path.resolve(os.tmpdir(), 'weapp-vite-builder-js-module-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(tempDirs.map(dir => fs.remove(dir)))
  tempDirs.length = 0
})

describe('runtime npm builder js module transform', () => {
  it('normalizes minified imports and export-all barrels', async () => {
    const output = await transformJsModuleToCjs([
      'import{createControl}from"./control";',
      'export*from"./superComponent";',
      'export*from"./flatTool";',
      'const useControl=createControl();',
      'export{useControl};',
    ].join(''), {
      markEsModule: true,
    })

    expect(output).toContain('__esModule')
    expect(output).toContain('require("./control")')
    expect(output).toContain('require("./superComponent")')
    expect(output).toContain('require("./flatTool")')
    expect(output).toContain('Object.keys')
    expect(output).toContain('exports.useControl = useControl')
    expect(output).not.toMatch(/\b(?:import|export)(?=[\s{*])/)
  })

  it('keeps the function body and handles all following exports after rewriting a declaration', async () => {
    const output = await transformJsModuleToCjs([
      'import x from "./x"',
      'export function lazy() { /* preserve */ return () => import("./later").then(m => m.value + x) }',
      'export const { value: alias } = { value: 2 }',
      'export default class Example { get() { return lazy() } }',
      'export { other } from "./other"',
    ].join('\n'), { markEsModule: true })

    expect(output).toContain('/* preserve */')
    expect(output).toContain('import("./later").then(m => m.value + x)')
    expect(output).toContain('exports.lazy = lazy')
    expect(output).toContain('exports.alias = alias')
    expect(output).toContain('exports["default"] = Example')
    expect(output).toContain('exports.other = _reExported.other')
  })

  it('does not export function parameters when converting named function exports', async () => {
    const output = await transformJsModuleToCjs([
      'export function isFunction(t) {',
      '  return typeof t === "function"',
      '}',
      'export function isDate(t, e) {',
      '  return Boolean(t || e)',
      '}',
    ].join('\n'), {
      markEsModule: true,
    })

    expect(output).toContain('__esModule')
    expect(output).toContain('exports.isFunction = isFunction')
    expect(output).toContain('exports.isDate = isDate')
    expect(output).not.toContain('exports.t = t')
    expect(output).not.toContain('exports.e = e')
  })

  it('retains comments and distinct generated names across imports and export barrels', async () => {
    const output = await transformJsModuleToCjs([
      '/* keep */ import first from "./first"',
      'import second from "./second"',
      'export * from "./one"',
      'export * from "./two"',
      'export default [first, second]',
    ].join('\n'))
    expect(output).toContain('/* keep */')
    expect(output).toContain('const _imported2 = require("./second")')
    expect(output).toContain('const _reExported2 = require("./two")')
    expect(output).toContain('exports["default"] = _defaultExport')
  })

  it.each(['_imported', '\\u005fimported'])('keeps the scope fallback for conflicting names written as %s', async (name) => {
    const output = await transformJsModuleToCjs(`const ${name} = 1; import x from "./x"; export default x`)
    expect(output).toContain('const _imported2 = require("./x")')
    expect(output).toContain('const _imported = 1')
  })

  it('keeps the original scope numbering for many imports', async () => {
    const source = Array.from({ length: 12 }, (_, i) => `import x${i} from "./dep${i}"`).join('\n')
    const output = await transformJsModuleToCjs(source)
    expect(output).toContain('const _imported0 = require("./dep9")')
  })

  it('returns the original text on malformed exports and false positive syntax hints', async () => {
    for (const source of ['export default (', '/* export */ const s = "import hi";']) {
      expect(await transformJsModuleToCjs(source)).toBe(source)
    }
  })

  it('normalizes sibling js files concurrently', async () => {
    const root = await createTempDir()
    await fs.writeFile(path.resolve(root, 'alpha.js'), 'export const alpha = 1', 'utf8')
    await fs.writeFile(path.resolve(root, 'beta.js'), 'export const beta = 2', 'utf8')
    await fs.writeFile(path.resolve(root, 'plain.json'), '{}', 'utf8')

    const originalReadFile = fs.readFile.bind(fs)
    const startedReads = new Set<string>()
    let releaseFirstRead: (() => void) | undefined
    let resolveBothReadsStarted: (() => void) | undefined
    const bothReadsStarted = new Promise<void>((resolve) => {
      resolveBothReadsStarted = resolve
    })

    vi.spyOn(fs, 'readFile').mockImplementation(async (filePath: any, ...args: any[]) => {
      const relPath = path.relative(root, String(filePath)).replace(/\\/g, '/')
      if (relPath === 'alpha.js' || relPath === 'beta.js') {
        startedReads.add(relPath)
        if (startedReads.size === 2) {
          resolveBothReadsStarted?.()
        }
        if (!releaseFirstRead) {
          await new Promise<void>((resolve) => {
            releaseFirstRead = resolve
          })
        }
      }
      return originalReadFile(filePath, ...args)
    })

    const normalizePromise = normalizeMiniprogramPackageJsModules(root, {
      markEsModule: true,
    })
    const startResult = await Promise.race([
      bothReadsStarted.then(() => 'both-started'),
      new Promise(resolve => setTimeout(resolve, 50, 'timeout')),
    ])
    releaseFirstRead?.()
    await expect(normalizePromise).resolves.toBeUndefined()

    expect(startResult).toBe('both-started')
    expect(startedReads).toEqual(new Set(['alpha.js', 'beta.js']))
    expect(await fs.readFile(path.resolve(root, 'alpha.js'), 'utf8')).toContain('exports.alpha')
    expect(await fs.readFile(path.resolve(root, 'beta.js'), 'utf8')).toContain('exports.beta')
  })
})
