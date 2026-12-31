import { describe, expect, it } from 'vitest'
import { generate, parseJsLike, traverse } from '../../../../utils/babel'
import { createImportVisitors } from './imports'

describe('createImportVisitors', () => {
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
