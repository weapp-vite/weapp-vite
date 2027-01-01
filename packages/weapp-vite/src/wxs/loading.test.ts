import { expect, it } from 'vitest'
import { runModuleLoadingProcess } from '../../test/utils/moduleLoadingProcess'

it('loads Babel core and presets only on the first synchronous script transform', async () => {
  const moduleUrl = new URL('./index.ts', import.meta.url).href
  const filterUrl = new URL('./filter.ts', import.meta.url).href
  const result = await runModuleLoadingProcess<{ before: string[], after: string[], second: string[], code: string, synchronous: boolean }>(`
    const backends = () => loadedModules().filter(url => url.includes('/node_modules/@babel/preset-env/') || url.includes('/node_modules/@babel/preset-typescript/') || url.includes('/node_modules/@babel/core/'))
    const { transformWxsCode, normalizeWxsFilename } = await import(${JSON.stringify(moduleUrl)})
    const { transformFilterCode } = await import(${JSON.stringify(filterUrl)})
    const before = backends()
    if (normalizeWxsFilename('./helper.wxs.ts', 'sjs') !== './helper.sjs') throw new Error('filename contract changed')
    const transformed = transformWxsCode('export const count: number = 2; export const imported = require("./helper.wxs")', { extension: 'sjs' })
    const after = backends()
    const secondResult = transformWxsCode('module.exports = { count: 3 }')
    const filter = transformFilterCode('export const value: number = 4', 'counter.filter.ts')
    if (!filter.code.includes('value = 4') || filter.code.includes(': number')) throw new Error('Filter failed to erase types')
    process.stdout.write(JSON.stringify({ before, after, second: backends(), code: transformed.result.code, synchronous: !transformed.then && !secondResult.then }))
  `)
  expect(result.before).toEqual([])
  expect(result.after.some(url => url.includes('/node_modules/@babel/core/'))).toBe(true)
  expect(result.after.some(url => url.includes('/node_modules/@babel/preset-env/'))).toBe(true)
  expect(result.after.some(url => url.includes('/node_modules/@babel/preset-typescript/'))).toBe(true)
  expect(result.second).toEqual(result.after)
  expect(result.synchronous).toBe(true)
  expect(result.code).toMatch(/export (?:var|const) count\s*=\s*2/)
  expect(result.code).toMatch(/require\(['"]\.\/helper\.sjs['"]\)/)
  expect(result.code).not.toContain(': number')
}, 20_000)
