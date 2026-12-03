import { runInNewContext } from 'node:vm'
import { WEVU_NOOP_HANDLER } from '@weapp-core/constants'
import { describe, expect, it, vi } from 'vitest'
import {
  emitScriptlessComponentAsset,
  ensureScriptlessComponentAsset,
  resolveScriptlessComponentFileName,
  SCRIPTLESS_COMPONENT_STUB,
  SLOT_HOST_SCRIPTLESS_COMPONENT_STUB,
} from './scriptlessComponent'

describe('scriptless component helpers', () => {
  it('exposes the shared scriptless component stub', () => {
    expect(SCRIPTLESS_COMPONENT_STUB).toBe('Component({})')
  })

  it('registers slot properties and a callable catch method on scriptless hosts', () => {
    const register = vi.fn<(definition: Record<string, any>) => void>()
    runInNewContext(SLOT_HOST_SCRIPTLESS_COMPONENT_STUB, { Component: register })
    const { properties, methods } = register.mock.calls[0]![0]
    expect(properties.vueSlots.value).toBeNull()
    expect(methods[WEVU_NOOP_HANDLER]()).toBeUndefined()
  })

  it('resolves the shared scriptless component file name', () => {
    expect(resolveScriptlessComponentFileName('layouts/default/index', 'js')).toBe('layouts/default/index.js')
  })

  it('emits scriptless component assets with the shared stub source', () => {
    const emitFile = vi.fn()

    emitScriptlessComponentAsset({ emitFile }, 'layouts/default.js')

    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default.js',
      source: 'Component({})',
    })
  })

  it('ensures a scriptless component asset exists in bundle', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {}

    const fileName = ensureScriptlessComponentAsset(
      { emitFile },
      bundle,
      'layouts/default/index',
      'js',
    )

    expect(fileName).toBe('layouts/default/index.js')
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: 'layouts/default/index.js',
      source: 'Component({})',
    })
  })

  it('rewrites existing asset source to the shared stub', () => {
    const emitFile = vi.fn()
    const bundle: Record<string, any> = {
      'layouts/default/index.js': {
        type: 'asset',
        source: 'Component({ data: { ready: true } })',
      },
    }

    const fileName = ensureScriptlessComponentAsset(
      { emitFile },
      bundle,
      'layouts/default/index',
      'js',
    )

    expect(fileName).toBe('layouts/default/index.js')
    expect(bundle['layouts/default/index.js'].source).toBe('Component({})')
    expect(emitFile).not.toHaveBeenCalled()
  })
})
