import { expect, it } from 'vitest'
import { bindNativeAsyncOutput, getNativeAsyncImporters, nativeAsyncOutput, replaceNativeAsyncDependencies } from './nativeAsync'

it('uses one graph identity for Windows path separators', () => {
  const scope = {}
  const importer = 'C:\\project\\src\\pages\\home.js'
  const target = 'C:/project/src/pages/lazy.js'
  replaceNativeAsyncDependencies(scope, importer, [target])

  expect(getNativeAsyncImporters(scope, 'C:\\project\\src\\pages\\lazy.js')).toEqual(new Set(['C:/project/src/pages/home.js']))
})

it('keeps native async output lookup stable across Windows path forms', () => {
  const scope = {}
  const meta = {}
  replaceNativeAsyncDependencies(scope, 'C:/project/src/pages/home.js', ['C:/project/src/pages/lazy.js'])
  bindNativeAsyncOutput(scope, 'C:\\project\\src\\pages\\lazy.js', meta, 'pages/lazy.js')

  expect(nativeAsyncOutput(meta)).toBe('pages/lazy.js')
})
