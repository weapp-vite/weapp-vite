import { runInNewContext } from 'node:vm'
import { MINI_PROGRAM_PLATFORM_DESCRIPTORS } from '@weapp-core/shared'
import { analyzeScript } from '@weapp-vite/language-service'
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

  it.each([
    ['nullish coalescing', 'node.getDataset().baseStyle ?? \'\''],
    ['optional chaining', 'node?.getDataset()?.baseStyle ?? \'\''],
  ])('emits WXS-compatible identifiers after %s lowering', (_name, expression) => {
    const templateValue = ['$', '{own};', '$', '{written}'].join('')
    const source = [
      'interface RowDataset { readonly baseStyle?: string }',
      'export const paint = (node: { getDataset(): RowDataset; setStyle(s: string): void }, written: string): void => {',
      `  const own = ${expression};`,
      `  node.setStyle(written === '' ? own : \`${templateValue}\`);`,
      '};',
    ].join('\n')
    const { result } = transformWxsCode(source, { filename: 'issue-1476.wxs.ts', extension: 'wxs', platform: 'weapp' })
    const output = result?.code ?? ''
    const analysis = analyzeScript(output, 'issue-1476.wxs', { platform: 'weapp', sourceKind: 'native' })
    const module = { exports: {} as { paint: (node: { getDataset: () => { baseStyle?: string }, setStyle: (value: string) => void }, written: string) => void } }
    let appliedStyle = ''

    runInNewContext(output, { module })
    module.exports.paint({
      getDataset: () => ({ baseStyle: 'display:block' }),
      setStyle: (value) => {
        appliedStyle = value
      },
    }, 'color:red')

    expect(analysis.diagnostics).toEqual([])
    expect(appliedStyle).toBe('display:block;color:red')
  })

  it('reports the source position when WXS source contains an unsupported identifier', () => {
    expect(() => transformWxsCode('export const invalid$name = 1', {
      filename: 'issue-1476-invalid.wxs.ts',
      extension: 'wxs',
      platform: 'weapp',
    })).toThrow(/issue-1476-invalid\.wxs\.ts:1:\d+: WXS 标识符 "invalid\$name" 不符合命名规则/)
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
