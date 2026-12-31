import { expect, it } from 'vitest'
import { summarizeCpu } from './cpu.mjs'

it('counts self samples once and omits source paths and function names', () => {
  const frame = (url, hitCount, functionName = 'privateName') => ({ callFrame: { url, functionName }, hitCount })
  const nodes = [
    frame('file:///private/path/main.mjs', 2),
    frame('file:///private/node_modules/.pnpm/lib/node_modules/@babel/parser/index.js', 3),
    frame('C:\\work\\node_modules\\example\\index.js', 1),
    frame('node:fs', 1),
    frame('', 3, '(idle)'),
    frame('', 0),
  ]
  expect(summarizeCpu({ nodes })).toEqual({
    samples: 10,
    hits: { 'workspace': 2, '@babel/parser': 3, 'example': 1, 'node': 1, '(idle)': 3 },
  })
  expect(() => summarizeCpu({ nodes: [] })).toThrow('没有 CPU 采样记录')
})
