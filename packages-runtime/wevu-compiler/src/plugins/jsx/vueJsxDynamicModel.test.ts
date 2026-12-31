import { runInNewContext } from 'node:vm'
import { parseSync } from 'oxc-parser'
import { expect, it } from 'vitest'
import * as runtime from '../../../../wevu/src/internal-runtime'
import * as template from '../../../../wevu/src/internal-template'
import { compileJsxFile } from './compileJsxFile'

it('routes computed models and their modifiers without capturing user bindings or rewriting unrelated keys', async () => {
  const source = `
    const Panel = () => null
    const WevuJsxModelKey = 'not a helper'
    const _normalizeProps = 'keep'
    const $event = 'current'
    const state = { current: 'start' }
    function render(key) {
      const user = { [key + 'modifiers']: _normalizeProps }
      const node = <Panel v-model={[state[$event], key, ['trim', 'number']]} />
      return [node.props, user[key + 'modifiers']]
    }
    const [first, original] = render('title')
    first['onUpdate:title']('next')
    const [second] = render('count')
    second['onUpdate:count'](42)
    ;[first.title, first.titleModifiers, first.titlemodifiers, second.count, second.countModifiers, state.current, original, WevuJsxModelKey]
  `
  const { script } = await compileJsxFile(source, 'models.tsx', { sourceMap: false })
  const parsed = parseSync('models.js', script!)
  expect(parsed.errors).toEqual([])
  const globals: Record<string, unknown> = {}
  let start = 0
  for (const node of parsed.program.body) {
    if (node.type !== 'ImportDeclaration') {
      break
    }
    const helpers = node.source.value === 'virtual:weapp-vite/runtime/template' ? template : runtime
    for (const spec of node.specifiers) {
      if (spec.type !== 'ImportSpecifier' || spec.imported.type !== 'Identifier') {
        throw new Error('Unexpected JSX helper import')
      }
      globals[spec.local.name] = Reflect.get(helpers, spec.imported.name)
    }
    start = node.end
  }
  const modifiers = { trim: true, number: true }
  expect(runInNewContext(script!.slice(start), globals)).toEqual(['start', modifiers, undefined, 'next', modifiers, 42, 'keep', 'not a helper'])
})
