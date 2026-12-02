import { runInNewContext } from 'node:vm'
import { MINI_PROGRAM_PLATFORM_DESCRIPTORS } from '@weapp-core/shared'
import { describe, expect, it } from 'vitest'
import { transformWxsCode } from './index'

describe('transformWxsCode', () => {
  it('rewrites the unsupported WXS Number global while preserving local bindings', () => {
    const { result } = transformWxsCode(`
      const fixed = Number('1.25')
      function local(Number) {
        return Number('2.5')
      }
      module.exports = { fixed, local }
    `)
    const output = result?.code ?? ''

    expect(output).toContain('var fixed = +\'1.25\'')
    expect(output).toContain('return Number(\'2.5\')')
    expect(output).not.toContain('var fixed = Number(\'1.25\')')
  })

  it('keeps Number calls for non-WXS script modules', () => {
    const { result } = transformWxsCode('export default Number(value)', { extension: 'sjs', platform: 'alipay' })

    expect(result?.code).toContain('Number(value)')
    expect(result?.code).not.toContain('parseFloat(value)')
  })

  it('preserves Number conversion semantics for WXS-supported values', () => {
    const { result } = transformWxsCode('module.exports = { convert(value) { return Number(value) }, empty() { return Number() } }')
    const module = { exports: {} as { convert: (value: unknown) => number, empty: () => number } }
    runInNewContext(result?.code ?? '', { module })

    for (const value of ['', '  ', '1.25', '0x10', true, false, null, undefined, 0, -1.5]) {
      expect(module.exports.convert(value)).toBe(Number(value))
    }
    expect(module.exports.empty()).toBe(Number())
  })

  it('rejects Number calls whose extra arguments cannot be preserved in WXS', () => {
    expect(() => transformWxsCode('module.exports = Number(value, sideEffect())'))
      .toThrow('Number() in WXS only supports zero or one non-spread argument.')
    expect(() => transformWxsCode('module.exports = Number(...values)'))
      .toThrow('Number() in WXS only supports zero or one non-spread argument.')
  })

  it.each(MINI_PROGRAM_PLATFORM_DESCRIPTORS.map(platform => [platform.id, platform.outputExtensions.wxs ?? 'wxs']))('keeps typed script conversion and module output for %s', (_platform, extension) => {
    const { result, importees } = transformWxsCode(`
      const helper = require('./helper.wxs.ts')
      const count: number = 2
      module.exports = { count, helper }
    `, { extension, platform: _platform })
    const output = result?.code ?? ''
    expect(output).not.toContain(': number')
    expect(output).toMatch(new RegExp(`require\\(['"]\\./helper\\.${extension}['"]\\)`))
    expect(importees).toEqual([{ source: './helper.wxs.ts' }])
    if (extension === 'sjs' && _platform !== 'tt') {
      expect(output).toContain('export default')
      expect(output).not.toContain('module.exports')
    }
    else {
      expect(output).toContain('module.exports')
    }
  })

  it('rewrites require extensions to target script module extension', () => {
    const code = `
      const foo = require('./utils.wxs')
      const bar = require('./plain')
    `
    const { result } = transformWxsCode(code, { extension: 'sjs' })
    const output = result?.code ?? ''

    expect(output).toMatch(/require\(['"]\.\/utils\.sjs['"]\)/)
    expect(output).toMatch(/require\(['"]\.\/plain\.sjs['"]\)/)
  })

  it('defaults to wxs when no extension override', () => {
    const code = `
      const foo = require('./utils')
    `
    const { result } = transformWxsCode(code)
    const output = result?.code ?? ''

    expect(output).toMatch(/require\(['"]\.\/utils\.wxs['"]\)/)
  })

  it('preserves ESM default exports for Alipay SJS', () => {
    const code = `
      export default {
        description: 'Alipay SJS',
      }
    `
    const { result } = transformWxsCode(code, { extension: 'sjs' })
    const output = result?.code ?? ''

    expect(output).toContain('export default')
    expect(output).not.toContain('module.exports')
  })

  it('converts CommonJS default exports for Alipay SJS', () => {
    const code = `
      function label(value) {
        return value || 'unknown'
      }
      module.exports = {
        label: label,
      }
    `
    const { result } = transformWxsCode(code, { extension: 'sjs' })
    const output = result?.code ?? ''

    expect(output).toContain('export default')
    expect(output).not.toContain('module.exports')
  })
})
