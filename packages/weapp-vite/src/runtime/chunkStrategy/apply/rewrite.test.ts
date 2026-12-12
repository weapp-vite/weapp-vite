import { describe, expect, it } from 'vitest'
import { rewriteChunkImportSpecifiersInCode } from './rewrite'

function rewrite(code: string, overrides: Partial<Parameters<typeof rewriteChunkImportSpecifiersInCode>[1]> = {}) {
  return rewriteChunkImportSpecifiersInCode(code, {
    sourceFileName: 'weapp-vendors/acme-runtime.js',
    targetFileName: 'pkg/weapp-vendors/acme-runtime.js',
    imports: ['shared.js'],
    dynamicImports: [],
    runtimeFileName: 'rolldown-runtime.js',
    ...overrides,
  })
}

describe('chunk import specifier rewrite', () => {
  it('rewrites only the module specifier, not business data with the same value', () => {
    const code = 'const shared = require("../shared.js"); module.exports = { label: "../shared.js", value: shared.value }'

    const output = rewrite(code)

    expect(output).toContain('require("../../shared.js")')
    expect(output).toContain('label: "../shared.js"')
  })

  it('leaves matching text in comments, strings and template literals untouched', () => {
    const code = [
      'const note = "require(\\"../shared.js\\")"',
      '// require("../shared.js")',
      'const label = `../shared.js`',
      'const shared = require(\'../shared.js\')',
    ].join('\n')

    const output = rewrite(code)

    expect(output).toContain('const note = "require(\\"../shared.js\\")"')
    expect(output).toContain('// require("../shared.js")')
    expect(output).toContain('const label = `../shared.js`')
    // 保持原有引号风格，只替换单引号字面量本身。
    expect(output).toContain('require(\'../../shared.js\')')
  })

  it('rewrites esm imports, re-exports, side-effect imports and dynamic imports', () => {
    const code = [
      'import value from "../shared.js"',
      'export { value } from \'../shared.js\'',
      'import "../shared.js"',
      'import("../shared.js").then(() => {})',
    ].join('\n')

    const output = rewrite(code)

    expect(output).toContain('import value from "../../shared.js"')
    expect(output).toContain('export { value } from \'../../shared.js\'')
    expect(output).toContain('import "../../shared.js"')
    expect(output).toContain('import("../../shared.js")')
  })

  it('keeps rewrites working after regex literals that contain quotes', () => {
    const code = 'const pattern = /["\']/g; const ratio = total / 2; const shared = require("../shared.js")'

    const output = rewrite(code)

    expect(output).toContain('const pattern = /["\']/g')
    expect(output).toContain('const ratio = total / 2')
    expect(output).toContain('require("../../shared.js")')
  })

  it('keeps rewrites working after a statement-level regex that follows a control header', () => {
    const code = [
      'if (ok) /["\']/.test(value); const shared = require("../shared.js")',
      'if(a)/["\']/.test(b);const second=require("../shared.js")',
      'const ratio = (total) / 2; const third = require("../shared.js")',
    ].join('\n')

    const output = rewrite(code)

    expect(output.match(/require\("\.\.\/\.\.\/shared\.js"\)/g)).toHaveLength(3)
  })

  it('rewrites native require.async specifiers and keeps same-value business data', () => {
    const code = 'const label = "../shared.js"; require.async ( "../shared.js" ).then(() => {}); const back = require.async(\'../shared.js\')'

    const output = rewrite(code)

    expect(output).toContain('label = "../shared.js"')
    expect(output).toContain('require.async ( "../../shared.js" )')
    expect(output).toContain('require.async(\'../../shared.js\')')
  })

  it('keeps rewrites working after postfix increments and decrements before division', () => {
    const code = [
      'let counter = 0; const divisor = 2; const ratio = counter++ / divisor',
      'const lazy = import("../shared.js")',
      'const back = counter-- / divisor',
      'const shared = require("../shared.js")',
    ].join('\n')

    const output = rewrite(code, { dynamicImports: ['shared.js'] })

    // `++`/`--` 是值表达式，后面的 `/` 是除法；不能当作正则开头吞掉后续模块引用。
    expect(output).toContain('const ratio = counter++ / divisor')
    expect(output).toContain('const back = counter-- / divisor')
    expect(output).toContain('import("../../shared.js")')
    expect(output).toContain('require("../../shared.js")')
  })

  it('leaves business method arguments named require, from and import untouched', () => {
    const code = [
      'const fromCatalog = catalog.require("../shared.js")',
      'const fromList = list.from("../shared.js")',
      'const loaded = loader.import("../shared.js")',
      'const shared = require("../shared.js")',
      'import value from "../shared.js"',
    ].join('\n')

    const output = rewrite(code)

    // 成员访问不是模块引用，业务实参必须保持原样。
    expect(output).toContain('catalog.require("../shared.js")')
    expect(output).toContain('list.from("../shared.js")')
    expect(output).toContain('loader.import("../shared.js")')
    expect(output).toContain('const shared = require("../../shared.js")')
    expect(output).toContain('from "../../shared.js"')
  })

  it('rewrites module references after identifiers named like contextual keywords', () => {
    const code = [
      'let of = 4',
      'const ratio = of / 2',
      'const shared = require("../shared.js")',
    ].join('\n')

    const output = rewrite(code)

    // `of` 在这里是普通标识符，其后的 `/` 是除法；不能按 for-of 关键字当作正则起始。
    expect(output).toContain('const ratio = of / 2')
    expect(output).toContain('require("../../shared.js")')
  })

  it('rewrites module references after a regex literal is divided', () => {
    const code = 'const half = /a/ / 2; const shared = require("../shared.js")'

    const output = rewrite(code)

    // 正则字面量之后的 `/` 是除法，不是另一个正则的起始。
    expect(output).toContain('const half = /a/ / 2')
    expect(output).toContain('require("../../shared.js")')
  })

  it('rewrites module references after a divided member property', () => {
    const code = 'const o = { of: 2 }; const ratio = o.of / 2; const shared = require("../shared.js")'

    const output = rewrite(code)

    expect(output).toContain('const ratio = o.of / 2')
    expect(output).toContain('require("../../shared.js")')
  })

  it('rewrites module references inside template substitutions', () => {
    // eslint-disable-next-line no-template-curly-in-string -- 断言对象就是模板替换表达式文本
    const code = 'const t = `x${require("../shared.js")}`'

    const output = rewrite(code)

    // 模板整体不是模块引用，但替换表达式里的 require 仍然是。
    // eslint-disable-next-line no-template-curly-in-string -- 断言对象就是模板替换表达式文本
    expect(output).toContain('`x${require("../../shared.js")}`')
  })

  it.each(['../miniprogram_npm/external-dep/index', '..\\miniprogram_npm\\external-dep\\index'])('rebases a relative module reference written by earlier hooks (%s)', (specifier) => {
    const code = `const dep = require(${JSON.stringify(specifier)}); module.exports = dep`

    const output = rewrite(code, { imports: [], rebaseRelativeSpecifiers: true })

    // npm 本地根改写写入的相对引用不在 imports 元数据里，搬迁后同样要外移一层。
    expect(output).toContain('require("../../miniprogram_npm/external-dep/index")')
  })

  it('keeps relative business strings equal to the moved npm path untouched', () => {
    const code = [
      'const dep = require("../miniprogram_npm/external-dep/index")',
      'const label = "../miniprogram_npm/external-dep/index"',
      'const echoed = catalog.require("../miniprogram_npm/external-dep/index")',
      'const loaded = load("../miniprogram_npm/external-dep/index")',
    ].join('\n')

    const output = rewrite(code, { imports: [], rebaseRelativeSpecifiers: true })

    expect(output).toContain('require("../../miniprogram_npm/external-dep/index")')
    expect(output).toContain('label = "../miniprogram_npm/external-dep/index"')
    expect(output).toContain('catalog.require("../miniprogram_npm/external-dep/index")')
    expect(output).toContain('load("../miniprogram_npm/external-dep/index")')
  })

  it('keeps requires shadowed by a local binding untouched', () => {
    const code = [
      'const shared = require("../shared.js")',
      'function read(require) { return require("../shared.js") }',
      'function load(require) { return require.async("../shared.js") }',
    ].join('\n')

    const output = rewrite(code)

    // 只有自由引用才是模块加载器；同名形参的业务调用必须保持原值。
    expect(output).toContain('const shared = require("../../shared.js")')
    expect(output).toContain('return require("../shared.js")')
    expect(output).toContain('require.async("../shared.js")')
  })

  it('keeps requires shadowed by a top-level local binding untouched', () => {
    const code = [
      'const require = createLoader()',
      'const business = require("../shared.js")',
    ].join('\n')

    const output = rewrite(code)

    expect(output).toContain('const business = require("../shared.js")')
  })

  it('rewrites every module occurrence of the same specifier', () => {
    const code = 'const first = require("../shared.js"); const second = require("../shared.js")'

    const output = rewrite(code)

    expect(output.match(/require\("\.\.\/\.\.\/shared\.js"\)/g)).toHaveLength(2)
    expect(output).not.toContain('"../shared.js"')
  })
})
