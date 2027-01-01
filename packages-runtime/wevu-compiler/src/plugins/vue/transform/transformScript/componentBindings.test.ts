import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { transformScript } from './index'

describe('component registration bindings', () => {
  it.each([
    `import { defineComponent } from 'unrelated'`,
    `function defineComponent(options) { return { wrapped: options } }`,
  ])('does not unwrap a foreign or local macro lookalike: %s', (binding) => {
    const result = transformScript(`${binding}\nexport default defineComponent({ name: 'ordinary' })`)
    expect(result.code).toContain('defineComponent({')
    expect(result.code).not.toContain('createWevuComponent')
  })

  it('retains a shadowing function inside a helper', () => {
    const result = transformScript(`function factory(defineComponent) {
      const helper = defineComponent({ value: 42 })
      return helper
    }`)
    expect(runInNewContext(`${result.code}; factory(o => o.value)`)).toBe(42)
  })

  it.each([
    ['defineComponent', ''],
    ['make', `import { defineComponent as make } from 'vue'`],
  ])('registers the module binding of %s, not a nested lookalike', (factory, imports) => {
    const result = transformScript(`const Entry = ${factory}({ name: 'outer' })
      function helper() { const Entry = { name: 'inner' }; return Entry }
      export default Entry
      ${imports}`)
    expect(result.code).toContain('createWevuComponent(')
    expect(result.code.slice(result.code.indexOf('const __wevuOptions'))).toMatch(/name:\s*['"]outer['"]/)
  })
})
