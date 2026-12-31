import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
import { compileVueFile } from '../vue/transform/compileVueFile'
import { compileJsxFile } from './compileJsxFile'
import { resolveJsxEntryTypes } from './resolveJsxProps'
import { transformVueJsxScript } from './vueJsxTransform'

function transform(source: string) {
  return transformVueJsxScript(source, '/project/src/card.tsx', false, { resolveType: true }).code
}

describe('resolveType for functional JSX components', () => {
  it('resolves aliased Vue imports and generic declarations without rewriting shadowed calls', () => {
    const code = transform(`
      import { defineComponent as define } from 'vue'
      interface Base { label: string; hidden: boolean }
      export type Props = Pick<Base, 'label'>
      export const Card = define<Props>(props => <view>{props.label}</view>, { name: 'Card' })
      export const local = define => define((props: LocalProps) => <view />)
    `)
    expect(code).toMatch(/label:\s*\{\s*type:\s*String,\s*required:\s*true/)
    expect(code).not.toMatch(/hidden:\s*\{/)
    expect(code).toMatch(/name:\s*['"]Card['"]/)
    expect(code).toContain('props: LocalProps')
  })

  it('keeps explicit props and gives existing options precedence over inferred defaults', () => {
    const code = transform(`
      import { defineComponent } from 'vue'
      const A = defineComponent((p: { title: string }) => <view />, { props: ['title'] })
      const B = defineComponent(function (p: { size?: number } = { size: 3 }) { return <view /> }, options)
    `)
    expect(code).toMatch(/props:\s*\[['"]title['"]\]/)
    expect(code).not.toMatch(/title:\s*\{/)
    expect(code).toMatch(/size:\s*\{\s*type:\s*Number,\s*required:\s*false,\s*default:\s*3\s*\}[\s\S]*\.\.\.\(?options/)
  })

  it('infers props and emits independently for local setup references and explicit options', () => {
    const code = transform(`
      import { defineComponent as define, type SetupContext as Context } from 'wevu'
      interface Props { label?: string }
      type Events = { (event: 'pick' | 'remove', value: string): void }
      function setup({ label: name = 'guest' }: Props, { emit }: Context<Events>) {
        return () => <view onTap={() => emit('pick', name)}>{name}</view>
      }
      const A = define(setup, { emits: ['manual'] })
      const B = define(setup, { ['props']: ['label'] })
    `)
    expect(code).toMatch(/label:\s*\{\s*type:\s*String,\s*required:\s*false,\s*default:\s*['"]guest['"]/)
    expect(code.match(/emits:\s*\[/g)).toHaveLength(2)
    expect(code).toMatch(/emits:\s*\[['"]manual['"]\]/)
    expect(code).toMatch(/emits:\s*\[['"]pick['"],\s*['"]remove['"]\]/)
    expect(code.match(/label:\s*\{/g)).toHaveLength(1)
  })

  it('supports namespace imports and call generics even when setup takes no parameters', () => {
    const code = transform(`
      import * as Vue from 'vue'
      type Props = { compact?: boolean }
      type Events = { submit: [number] }
      const A = Vue.defineComponent<Props, Events>(() => <view />)
      const B = Vue.defineComponent((p, ctx: Vue.SetupContext<{ close: [] }>) => <view />)
    `)
    expect(code).toMatch(/compact:\s*\{\s*type:\s*Boolean,\s*required:\s*false/)
    expect(code).toMatch(/emits:\s*\[['"]submit['"]\]/)
    expect(code).toMatch(/emits:\s*\[['"]close['"]\]/)
  })

  it('keeps inferred props with the component when a slot moves after a later attribute', () => {
    const code = transform(`
      import { defineComponent } from 'vue'
      export const el = <Panel v-slots={{ header: defineComponent((p: { title: string }) => <text>{p.title}</text>) }} title={x} />
    `)
    expect(parseSync('card.ts', code).errors).toEqual([])
    expect(code).toMatch(/header:\s*defineComponent[\s\S]*props:\s*\{[\s\S]*title:\s*\{\s*type: String/)
  })

  it('reports unresolved types against the original TSX source', () => {
    expect(() => transform(`import { defineComponent } from 'vue'
      export default defineComponent((p: MissingProps) => <view />)`))
      .toThrow(/Unresolvable type reference[\s\S]*card\.tsx[\s\S]*MissingProps/)
  })
})

describe('JSX entry type inference', () => {
  it.each(['tsx', 'vue'])('keeps runtime options in the compiled %s component after template extraction', async (ext) => {
    const setup = `
      import { defineComponent as define, type SetupContext } from 'vue'
      interface Props { title: string; count?: number }
      type Events = { change(value: string): void }
      export default define<Props>((props, { emit }: SetupContext<Events>) =>
        () => <view onTap={() => emit('change', props.title)}>{props.title}</view>)
    `
    const filename = `/project/src/card.${ext}`
    const result = ext === 'vue'
      ? await compileVueFile(`<script lang="tsx">${setup}</script>`, filename)
      : await compileJsxFile(setup, filename)
    expect(result.script).toMatch(/title:\s*\{\s*type:\s*String,\s*required:\s*true/)
    expect(result.script).toMatch(/count:\s*\{\s*type:\s*Number,\s*required:\s*false/)
    expect(result.script).toMatch(/emits:\s*\[['"]change['"]\]/)
    expect(result.template).toContain('<view')
  })

  it.each(['_defineComponent', '(_defineComponent)', '_defineComponent /* typed */'])('keeps typed factory calls next to object options: %s', (factory) => {
    const source = `import { defineComponent as _defineComponent } from 'vue'
      export const Other = _defineComponent({ name: 'ordinary' })
      export const Card = ${factory}((props: { count: number }) => <view>{props.count}</view>)`
    const result = resolveJsxEntryTypes(source, 'mixed.tsx', true)
    expect(result.code).toMatch(/count:\s*\{\s*type:\s*Number,\s*required:\s*true/)
    expect(result.code).toContain(`_defineComponent({ name: 'ordinary' })`)
  })

  it('warns on unavailable imported props without losing the independently resolvable emits or source map', () => {
    const source = `import { defineComponent } from 'wevu'
import type { Remote } from './unavailable'
export const Card = defineComponent((p: Remote, ctx: SetupContext<{ save: [] }>) => <view/>)
export const sentinel = 1`
    const warnings: string[] = []
    const result = resolveJsxEntryTypes(source, 'card.tsx', true, message => warnings.push(message))
    expect(warnings).toEqual([expect.stringMatching(/card\.tsx[\s\S]*Remote/)])
    expect(result.code).toMatch(/emits:\s*\["save"\]/)
    expect(result.code).not.toContain('props:')
    const generated = result.code.slice(0, result.code.indexOf('sentinel')).split('\n')
    expect(originalPositionFor(new TraceMap(JSON.stringify(result.map)), {
      line: generated.length,
      column: generated.at(-1)!.length,
    })).toMatchObject({ source: 'card.tsx', line: 4, column: 13 })
  })

  it('leaves lookalikes in strings, comments, non-runtime imports and shadowed bindings alone', () => {
    const source = `import { defineComponent } from 'another-library'
const message = 'defineComponent((p: Props) => <view/>)'
// defineComponent<{ count: number }>(() => <view/>)
export const A = defineComponent((p: { label: string }) => <view/>)
export const B = (defineComponent: Function) => defineComponent((p: { id: string }) => <view/>)`
    expect(resolveJsxEntryTypes(source, 'other.tsx', true)).toEqual({ code: source, map: null })
  })
})
