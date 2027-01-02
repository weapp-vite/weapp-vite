import type { EncodedSourceMapLike } from './sourcemap'
import { expect, it } from 'vitest'
import { composeSourceMaps } from './sourcemap'

function input(file: string) {
  return { version: 3, file, sources: [file], sourcesContent: ['original'], names: ['binding'], mappings: 'AAAAA', ignoreList: [0] }
}

it('isolates composed maps from callers and tracks both mutable inputs', () => {
  const a = input('generated.js')
  const b = input('original.vue')
  const compose = () => composeSourceMaps(a, b)! as EncodedSourceMapLike & { ignoreList: number[] }
  const first = compose()
  const expected = JSON.stringify(first)
  for (const map of [first, compose()]) {
    map.names[0] = 'overwritten'
    map.sources[0] = 'mutated.vue'
    map.sourcesContent![0] = 'different'
    map.ignoreList.pop()
    map.mappings = ''
    expect(compose().toString()).toBe(expected)
  }
  b.sourcesContent[0] = 'new text'
  expect(compose().sourcesContent).toEqual(['new text'])
  b.sources[0] = 'changed.vue'
  expect(compose().sources).toEqual(['changed.vue'])
  b.names[0] = 'changed'
  expect(compose().names).toEqual(['changed'])
  b.ignoreList.pop()
  expect(compose().ignoreList).toEqual([])
  b.mappings = 'AAACA'
  expect(compose().mappings).toBe('AAACA')
  a.file = 'second.js'
  expect(compose().file).toBe('second.js')
  a.mappings = 'CAAAA'
  expect(compose().mappings).toBe('CAACA')
})

it('keeps the existing passthrough and error paths for incomplete or multiple inputs', () => {
  const a = input('entry.vue')
  expect(composeSourceMaps(a, null)).toBe(a)
  expect(composeSourceMaps(null, a)).toBe(a)
  expect(composeSourceMaps(null, undefined)).toBeNull()
  const multi = { ...a, sources: ['first', 'second'] }
  expect(() => composeSourceMaps(multi, a)).toThrow('one source')
  expect(() => composeSourceMaps(multi, a)).toThrow('one source')
  expect(composeSourceMaps(a, multi)?.sources).toEqual(['first'])
})

it('uses inherited source fields and ignores unrelated circular metadata', () => {
  const top = input('transformed.js')
  const first = Object.create(input('one.vue'))
  const second = Object.create(input('two.vue'))
  expect(composeSourceMaps(top, first)?.sources).toEqual(['one.vue'])
  expect(composeSourceMaps(top, second)?.sources).toEqual(['two.vue'])
  second.debug = second
  expect(composeSourceMaps(top, second)?.sources).toEqual(['two.vue'])
})
