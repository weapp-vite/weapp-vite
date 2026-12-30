import { parseSync } from 'oxc-parser'
import { describe, expect, it } from 'vitest'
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
