import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { installDiagnostics, summarizeCompileGc } from './diagnostics'

describe('actual compiler GC interval', () => {
  it('excludes preparation and later events regardless of asynchronous delivery order', () => {
    expect(summarizeCompileGc([
      { startTime: 11, duration: 2 },
      { startTime: 9, duration: 8 },
      { startTime: 20, duration: 3 },
      { startTime: 10, duration: 1 },
    ], 10, 20)).toEqual({ count: 2, durationMs: 3 })
  })
})

it('preserves static visitor helpers while measuring real Babel traversal', () => {
  const load = createRequire(import.meta.url)
  const tracker = installDiagnostics(undefined)
  try {
    const { default: traverse } = load('@babel/traverse') as typeof import('@babel/traverse')
    const { parse } = load('@babel/parser') as typeof import('@babel/parser')
    expect(typeof traverse.explode).toBe('function')
    const names: string[] = []
    traverse(parse('let title = 1'), {
      Identifier(path) {
        names.push(path.node.name)
      },
    })
    expect(names).toEqual(['title'])
    expect(tracker.counters.babelTraverseCount).toBe(1)
  }
  finally {
    tracker.close()
  }
})
