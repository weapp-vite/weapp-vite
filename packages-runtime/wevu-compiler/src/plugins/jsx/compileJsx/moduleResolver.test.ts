import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { compileJsxFile } from '../compileJsxFile'
import { createJsxModuleResolver } from './moduleResolver'

describe('createJsxModuleResolver', () => {
  it('resolves extensionless jsx modules, index modules and named exports', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-resolver-'))
    const importer = path.join(root, 'page.tsx')
    await writeFile(importer, 'export default {}')
    await writeFile(path.join(root, 'panel.tsx'), 'export const panel = <view>panel</view>')
    await mkdir(path.join(root, 'group'))
    await writeFile(path.join(root, 'group', 'index.jsx'), 'export const item = <text>item</text>')

    const resolver = createJsxModuleResolver()
    const panel = resolver.resolveImport(importer, './panel', 'panel')
    expect(panel?.params).toEqual([])
    expect(panel?.expression.type).toBe('JSXElement')

    const item = resolver.resolveImport(importer, './group', 'item')
    expect(item?.expression.type).toBe('JSXElement')
  })

  it('follows default, namespace and barrel re-exports and substitutes factory params', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-resolver-'))
    const importer = path.join(root, 'page.tsx')
    const shared = path.join(root, 'shared.tsx')
    const barrel = path.join(root, 'barrel.tsx')
    await writeFile(importer, 'export default {}')
    await writeFile(shared, [
      'export const panel = (title: string) => <view><text>{title}</text></view>',
      'export default <text>default</text>',
    ].join('\n'))
    await writeFile(barrel, 'export { panel } from "./shared"')
    const resolver = createJsxModuleResolver()

    expect(resolver.resolveImport(importer, './barrel', 'panel')?.params).toEqual(['title'])
    expect(resolver.resolveImport(importer, './shared', 'default')?.expression.type).toBe('JSXElement')
    expect(resolver.resolveImport(importer, './shared', 'missing')).toBeUndefined()
  })

  it('expands only public bindings through aliases, default identifiers, namespace calls and TS wrappers', async () => {
    const entry = '/project/src/page.tsx'
    const barrel = '/project/src/ui/index.ts'
    const shared = '/project/src/ui/fragments.tsx'
    const files = new Map([
      [barrel, `export * from './fragments'; export * as group from './fragments'
        import header from './fragments'; export { header as default }`],
      [shared, `export { pair as row }
        const hidden = <text>private</text>
        const header = (<text>header</text> as any)!
        const pair = ((first: string, second: string) => <view><text>{first}</text><text>{second}</text></view>) satisfies Function
        export default (header as any)
        export const empty = () => <view>empty</view>`],
    ])
    const jsx = {
      readFile: (id: string) => files.get(id)!,
      resolveId: async (source: string, importer: string) => {
        if (source === '@/ui' && importer === entry) {
          return barrel
        }
        if (source === './fragments' && importer === barrel) {
          return shared
        }
        throw new Error(`Unexpected resolution: ${source} from ${importer}`)
      },
    }
    const result = await compileJsxFile(`import top, * as ui from '@/ui'
      import { row as localPair } from '@/ui'
      const first = 'left', second = 'right'
      export default { render() {
        return <view>{top}{ui.group.empty()}{localPair(second, first)}{ui.row('a', 'b')}</view>
      } }`, entry, { jsx })
    expect(result.template).toContain('<text>header</text><view>empty</view>')
    expect(result.template).toContain('<text>{{second}}</text><text>{{first}}</text>')
    expect(result.template).toContain(`<text>{{'a'}}</text><text>{{'b'}}</text>`)
    expect(result.meta?.jsxDependencies).toEqual([barrel, shared])
    expect(result.meta?.jsxDynamicIslands).toEqual([])
    const resolver = createJsxModuleResolver([], jsx.readFile)
    expect(resolver.resolveExport(shared, 'hidden')).toBeUndefined()
    expect(resolver.resolveExport(shared, 'pair')).toBeUndefined()
  })

  it('preserves the imported closure and the original argument evaluation when inlining is unsafe', async () => {
    const shared = `const prefix = 'module:'
      export default (value: string) => <text>{prefix}{value}</text>
      export const format = ({ title }, suffix) => <text>{title}{suffix}</text>
      export function changed(value) { value++; return <text>{value}</text> }
      export const echo = value => <text>{value}{value}</text>
      export const block = <view>{prefix}</view>`
    const result = await compileJsxFile(`import make, { format, changed, echo, block } from './shared.tsx'
      import * as fragments from './shared.tsx'
      const title = 'title', item = { title }, suffix = '!', key = 'block'
      let count = 0
      const next = () => ++count
      export default { render() {
        return <view>{make(title)}{format(item, suffix)}{changed(count)}{echo(next())}{echo()}{block}{fragments[key]}</view>
      } }`, '/project/page.tsx', { jsx: { readFile: () => shared } })
    expect(result.meta?.jsxDynamicIslands?.map(item => item.expression.replaceAll(' ', ''))).toEqual([
      'make(title)',
      'format(item,suffix)',
      'changed(count)',
      'echo(next())',
      'echo()',
      'block',
      'fragments[key]',
    ])
    expect(result.template).not.toContain('{{prefix}}')
    expect(result.script).toContain('make(title)')
    expect(result.script?.match(/next\(\)/g)).toHaveLength(1)
  })

  it('watches nested project factories through aliases but never parses dependency packages', async () => {
    const entry = '/project/src/page.tsx'
    const files = new Map([
      ['/project/src/label.tsx', `import * as fields from '@/fields'
        export const create = value => value ? fields.pick(value) : <scroll-view />`],
      ['/project/src/fields.ts', `export * from './picker'`],
      ['/project/src/picker.tsx', `export function pick(value) { return <picker range={value} /> }`],
    ])
    const page = await compileJsxFile(`import { create } from '@/label'
      import { opaque } from 'third-party'
      export default {render(){return <view>{create(this.value)}{opaque()}</view>}}`, entry, {
      jsx: {
        async resolveId(source) {
          return source === 'third-party'
            ? '/project/node_modules/third-party/index.js'
            : [...files.keys()].find(id => id.startsWith(`/project/src/${source.slice(2)}.`))
        },
        readFile(id) {
          if (!files.has(id)) {
            throw new Error(`Unexpected module read: ${id}`)
          }
          return files.get(id)!
        },
      },
    })
    expect(page.meta?.jsxDependencies).toEqual([...files.keys()])
    expect(page.template).toContain('<scroll-view ')
    expect(page.template?.match(/<picker [^>]*>/)?.[0]).toContain('range="{{props.range}}"')
    expect(page.diagnostics).toContainEqual(expect.objectContaining({
      filename: entry,
      message: expect.stringMatching(/third-party.*显式/),
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 3 }) }),
    }))
  })

  it('points unsupported dynamic host names back to the external declaration', async () => {
    const page = await compileJsxFile(`import { create } from './helper.tsx'
      export default {render(){return create(this.type)}}`, '/project/page.tsx', {
      jsx: {
        readFile: () => `export const create = (name) => name
          ? <component is={name} />
          : <Card v-slots={name} />`,
      },
    })
    expect(page.diagnostics).toContainEqual(expect.objectContaining({
      filename: '/project/helper.tsx',
      message: expect.stringMatching(/component.*静态/),
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 2 }) }),
    }))
    expect(page.diagnostics).toContainEqual(expect.objectContaining({
      filename: '/project/helper.tsx',
      message: expect.stringMatching(/v-slots.*静态/),
      loc: expect.objectContaining({ start: expect.objectContaining({ line: 3 }) }),
    }))
  })

  it('warns on cycles and invalid or external imports without throwing', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-resolver-'))
    const importer = path.join(root, 'page.tsx')
    await writeFile(importer, 'export default {}')
    await writeFile(path.join(root, 'a.tsx'), 'export { value } from "./b"')
    await writeFile(path.join(root, 'b.tsx'), 'export { value } from "./a"')
    const warnings: string[] = []
    const resolver = createJsxModuleResolver(warnings)

    expect(resolver.resolveImport(importer, './a', 'value')).toBeUndefined()
    expect(warnings.some(message => message.includes('循环引用'))).toBe(true)
    expect(resolver.resolveImport(importer, 'wevu', 'Fragment')).toBeUndefined()
  })

  it('uses a consistent shared module revision within one render but rereads it on the next save', async () => {
    let revision = 0
    const jsx = {
      readFile() {
        const value = ++revision
        return `export const first = <text>A${value}</text>; export const second = <text>B${value}</text>`
      },
    }
    const source = `import { first, second } from './shared.tsx'
      export default { render() { return <view>{first}{second}</view> } }`
    const compile = () => compileJsxFile(source, '/project/src/page.tsx', { jsx })
    expect((await compile()).template).toBe('<view><text>A1</text><text>B1</text></view>')
    expect((await compile()).template).toBe('<view><text>A2</text><text>B2</text></view>')
  })

  it('invalidates its source cache when a shared module changes', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'wevu-jsx-resolver-'))
    const importer = path.join(root, 'page.tsx')
    const shared = path.join(root, 'shared.tsx')
    await writeFile(importer, 'export default {}')
    await writeFile(shared, 'export const value = <text>before</text>')
    const resolver = createJsxModuleResolver()

    expect((resolver.resolveImport(importer, './shared', 'value')?.expression as any).children[0].value).toBe('before')
    await writeFile(shared, 'export const value = <text>after</text>')
    expect((resolver.resolveImport(importer, './shared', 'value')?.expression as any).children[0].value).toBe('after')
  })

  it('does not emit WV1003 for vue, wevu, wevu/* or virtual:* imports referenced in local components', async () => {
    const result = await compileJsxFile(`import { defineComponent, ref } from 'wevu'
      import { computed } from 'vue'
      import { helper } from 'wevu/runtime'
      import meta from 'virtual:meta'

      const LocalCounter = defineComponent({
        name: 'LocalCounter',
        setup() {
          const count = ref(0)
          const doubled = computed(() => count.value * 2 + helper(meta))
          return () => <view><text>{doubled.value}</text></view>
        },
      })

      export default defineComponent({
        setup() {
          return () => <view><LocalCounter /></view>
        },
      })`, '/project/src/page.tsx')

    expect(result.diagnostics?.filter(item => item.code === 'WV1003') ?? []).toEqual([])
  })
})
