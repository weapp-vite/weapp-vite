import { originalPositionFor, TraceMap } from '@jridgewell/trace-mapping'
import { describe, expect, it } from 'vitest'
import { generate, parseJsLike, traverse } from '../../../../utils/babel'
import { compileJsxFile } from '../../../jsx/compileJsxFile'
import { createImportVisitors, transformJsxDependencyImports } from './imports'

describe('createImportVisitors', () => {
  it('routes JSX namespace reads and local setup hooks without capturing shadowed bindings', async () => {
    const source = `import * as V from 'vue'
      import { provide as give, inject, getCurrentInstance, onMounted, onBeforeMount, onUpdated, onBeforeUpdate, onBeforeUnmount, onUnmounted, type Ref } from 'vue'
      export const other = (V, _ref) => V.ref(_ref)
      export const version = V.version
      export const Child = V.defineComponent({ setup() {
        const _ref = V.ref(0)
        const count: Ref<number> = V['ref'](_ref.value)
        give('count', count)
        const n = inject('count')
        const instance = getCurrentInstance()
        onBeforeMount(report); onMounted(report); onBeforeUpdate(report); onUpdated(report)
        onBeforeUnmount(report); onUnmounted(report)
        return () => <view>{n.value}</view>
      } })`
    const result = await compileJsxFile(source, '/project/src/child.tsx')
    const ast = parseJsLike(result.script!)
    const imports = new Map<string, string>()
    traverse(ast, {
      ImportDeclaration(path) {
        for (const spec of path.node.specifiers) {
          imports.set(spec.local.name, path.node.source.value)
        }
      },
    })
    for (const name of ['give', 'inject', 'getCurrentInstance', 'onMounted', 'onBeforeMount', 'onUpdated', 'onBeforeUpdate', 'onBeforeUnmount', 'onUnmounted']) {
      expect(imports.get(name), name).toBe('virtual:weapp-vite/runtime')
    }
    expect(imports.get('V')).toBe('vue')
    expect(imports.has('Ref')).toBe(false)
    expect(result.script).toContain('V.version')
    expect(result.script).toContain('V.ref(_ref)')
    expect(result.script).not.toMatch(/V\.ref\(0\)|V\[['"]ref['"]\]/)
    expect(result.scriptMap?.sourcesContent).toEqual([source])
  })

  it('drops the Vue namespace when JSX needs only its reactive members', async () => {
    const result = await compileJsxFile(`import * as V from 'vue'
      const local = V.ref
      export const Counter = () => <view>{local(0).value}</view>`, '/project/src/counter.tsx')
    expect(result.script).toContain('virtual:weapp-vite/runtime/reactivity')
    expect(result.script).not.toMatch(/from ['"]vue['"]/)
  })

  it('preserves type exports, unrelated Vue helpers and the source location of indirect ref reads', () => {
    const source = `import type { Ref } from 'vue'
import { version, type ComputedRef, onMounted as ready } from 'vue'
import * as Vue from 'vue'
export { type InjectionKey, computed as derived, nextTick } from 'vue'
export const useCount = () => {
  const count = <Ref<number>>Vue.ref(0)
  ready(() => count.value++)
  return { count, version, same: Vue.version }
}`
    const file = '/project/src/useCount.ts'
    const result = transformJsxDependencyImports(source, file, true, 'virtual:jsx-vue')!
    expect(result.code).toMatch(/import type \{ Ref \} from ['"]vue['"]/)
    expect(result.code).toMatch(/import \{ version, type ComputedRef \} from ['"]vue['"]/)
    expect(result.code).toMatch(/export \{ type InjectionKey \} from ['"]vue['"]/)
    expect(result.code).toContain('Vue.version')
    expect(result.code).toMatch(/onMounted as ready[^;]+virtual:weapp-vite\/runtime"/)
    expect(result.code).toMatch(/computed as derived[^;]+virtual:weapp-vite\/runtime\/reactivity/)
    const position = result.code.indexOf('count.value++')
    const prefix = result.code.slice(0, position)
    expect(originalPositionFor(new TraceMap(result.map!), {
      line: prefix.split('\n').length,
      column: position - prefix.lastIndexOf('\n') - 1,
    })).toMatchObject({ source: file, line: 7, column: 14 })
  })

  it('moves CSS variable helpers to Wevu without rewriting unrelated Vue imports', () => {
    const ast = parseJsLike(`
import { useCssVars as registerVars, unref as unwrap, ref as vueRef } from 'vue'
registerVars(() => ({ color: unwrap(color) }))
const count = vueRef(1)
    `.trim())
    const state: any = {
      transformed: false,
      defineComponentAliases: new Set<string>(),
      defineComponentDecls: new Map(),
      defaultExportPath: null,
    }

    traverse(ast, createImportVisitors(ast.program, state) as any)
    const code = generate(ast).code

    expect(code).toContain('import { unref as unwrap } from "virtual:weapp-vite/runtime/reactivity"')
    expect(code).toContain('useCssVars as registerVars')
    expect(code).toContain('import { ref as vueRef } from \'vue\'')
    expect(code).toContain('unwrap(color)')
  })

  it('moves selected vue imports to wevu and strips type-only imports', () => {
    const ast = parseJsLike(`
import { defineComponent, useSlots, useAttrs, type Ref } from 'vue'
import type { Foo } from './types'
import { createWevuComponent } from 'wevu'
const value = 1
    `.trim())

    const state: any = {
      transformed: false,
      defineComponentAliases: new Set<string>(),
      defineComponentDecls: new Map(),
      defaultExportPath: null,
    }

    traverse(ast, createImportVisitors(ast.program, state) as any)
    const code = generate(ast).code

    expect(state.transformed).toBe(true)
    expect(state.defineComponentAliases.has('defineComponent')).toBe(true)
    expect(code).toContain('virtual:weapp-vite/runtime')
    expect(code).toContain('useSlots')
    expect(code).toContain('useAttrs')
    expect(code).not.toContain('defineComponent')
    expect(code).not.toContain(`from './types'`)
  })

  it('moves known wevu value imports to scoped internal entries and keeps unknown imports', () => {
    const ast = parseJsLike(`
import { ref, useAsyncDerivation as derive, onLoad, fetch, type Ref } from 'wevu'
const value = ref(1)
    `.trim())

    const state: any = {
      transformed: false,
      defineComponentAliases: new Set<string>(),
      defineComponentDecls: new Map(),
      defaultExportPath: null,
    }

    traverse(ast, createImportVisitors(ast.program, state) as any)
    const code = generate(ast).code

    expect(state.transformed).toBe(true)
    expect(code).toContain('virtual:weapp-vite/runtime/reactivity')
    expect(code).toContain('virtual:weapp-vite/runtime')
    expect(code).toContain('ref')
    expect(code).toContain('useAsyncDerivation as derive')
    expect(code).toContain('onLoad')
    expect(code).toContain(`import { fetch } from 'wevu'`)
    expect(code).not.toContain('type Ref')
  })

  it('moves Vue JSX helper imports to the Wevu runtime adapter', () => {
    const ast = parseJsLike(`
import { normalizeVNode as child, normalizeSlots as slots, normalizeClass as cls } from 'wevu'
import { resolveComponent, normalizeStyle as style, normalizeProps, guardReactiveProps, createCommentVNode, toDisplayString, toHandlers, vModelDynamic, type createVNode as NodeFactory } from 'vue'
const props = normalizeProps(guardReactiveProps(toHandlers({ tap })))
const Panel = resolveComponent('Panel')
    `.trim())

    const state: any = {
      transformed: false,
      defineComponentAliases: new Set<string>(),
      defineComponentDecls: new Map(),
      defaultExportPath: null,
    }

    traverse(ast, createImportVisitors(ast.program, state) as any)
    const code = generate(ast).code

    expect(code).toContain('virtual:weapp-vite/runtime')
    expect(code).toContain('toHandlers')
    expect(code).toContain('resolveComponent')
    expect(code).toContain('normalizeVNode as child')
    expect(code).toContain('normalizeSlots as slots')
    expect(code).toContain('import { normalizeClass as cls, normalizeStyle as style, normalizeProps } from "virtual:weapp-vite/runtime/template"')
    expect(code).toContain('vModelDynamic')
    expect(code).not.toContain('NodeFactory')
    expect(code).not.toContain(`from 'wevu'`)
    expect(code).not.toContain(`from 'vue'`)
  })
})
