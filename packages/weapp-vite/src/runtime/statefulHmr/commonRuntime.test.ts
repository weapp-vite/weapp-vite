import { DevRuntime } from 'rolldown/experimental/runtime'
import { describe, expect, it } from 'vitest'
import {
  assertStatefulHmrRuntimeOutput,
  composeStatefulHmrRuntimeSource,
  createStatefulHmrRolldownRuntimeSource,
  StatefulHmrRuntimeCompatibilityError,
} from './commonRuntime'

describe('stateful HMR common runtime', () => {
  it('owns one complete Rolldown dev runtime without external imports', () => {
    const source = createStatefulHmrRolldownRuntimeSource()

    expect(source.match(/class\s+DevRuntime|(?:var|let|const)\s+DevRuntime\s*=/g)).toHaveLength(1)
    expect(source.match(/class WeappViteDevRuntime/g)).toHaveLength(1)
    expect(source).toContain('new WeappViteDevRuntime')
    expect(source).toContain('__WEAPP_VITE_STATEFUL_HMR_BRIDGE__')
    expect(source).not.toContain('experimental-runtime-base.mjs')
    expect(source).not.toMatch(/^\s*(?:import|export)\s/m)
  })

  it('rejects initial outputs that omit the common runtime', () => {
    expect(() => assertStatefulHmrRuntimeOutput([
      { code: 'var BaseDevRuntime = DevRuntime;', fileName: 'rolldown-runtime.js', type: 'chunk' },
      { code: 'App({});', fileName: 'app.js', type: 'chunk' },
    ])).toThrow(StatefulHmrRuntimeCompatibilityError)
  })

  it('accepts a complete generated runtime output', () => {
    expect(() => assertStatefulHmrRuntimeOutput([
      {
        code: createStatefulHmrRolldownRuntimeSource(),
        fileName: 'rolldown-runtime.js',
        type: 'chunk',
      },
    ])).not.toThrow()
  })

  it('does not couple composition to the helper filename or import spelling', () => {
    const source = composeStatefulHmrRuntimeSource(
      {
        filePath: '/rolldown/dist/experimental-runtime.mjs',
        source: `import { __exportAll } from "./runtime-helper.mjs";\nclass Module {}\nclass DevRuntime extends (${DevRuntime}) {}`,
      },
      'var __exportAll = () => {};',
    )

    expect(source).toContain('class DevRuntime')
    expect(source).not.toContain('runtime-helper.mjs')
    expect(source).toContain('class WeappViteDevRuntime')
  })

  it('accepts helpers bundled into the runtime entry itself', () => {
    const source = composeStatefulHmrRuntimeSource(
      {
        filePath: '/rolldown/dist/experimental-runtime.mjs',
        source: `var __exportAll = () => {};\nvar Module = class {};\nvar DevRuntime = ${DevRuntime};`,
      },
      '',
    )

    expect(source.match(/var __exportAll/g)).toHaveLength(1)
    expect(source).toContain('new WeappViteDevRuntime')
    expect(source).not.toMatch(/^\s*(?:import|export)\s/m)
  })

  it('rejects a runtime without pull support before emitting the application', () => {
    expect(() => composeStatefulHmrRuntimeSource(
      { filePath: '/rolldown/dist/experimental-runtime.mjs', source: 'class Module {}\nclass DevRuntime {}' },
      'var __exportAll = () => {};',
    )).toThrow('ensureRunnable')
  })

  it('still rejects a runtime that omits the required helpers', () => {
    expect(() => composeStatefulHmrRuntimeSource(
      { filePath: '/rolldown/dist/experimental-runtime.mjs', source: `class Module {}\nvar DevRuntime = ${DevRuntime};` },
      '',
    )).toThrow('common runtime helpers')
  })
})
