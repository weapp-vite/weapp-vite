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
  replaceNativeAsyncDependencies(scope, 'C:\\project\\src\\pages\\home.js', ['C:/project/src/pages/other.js'])
  expect(nativeAsyncOutput(meta)).toBeUndefined()
  expect(getNativeAsyncImporters(scope, 'C:/project/src/pages/lazy.js')).toBeUndefined()
  replaceNativeAsyncDependencies(scope, 'C:/project/src/pages/home.js', [])
  expect(getNativeAsyncImporters(scope, 'C:\\project\\src\\pages\\other.js')).toBeUndefined()
})

it('keeps edges from distinct Vue subrequests separate across updates', () => {
  const scope = {}
  const target = 'C:/app/lazy.js'
  const script = 'C:/app/home.vue?vue&type=script'
  const virtual = '\0vue:C:/app/home.vue?vue&type=script'
  replaceNativeAsyncDependencies(scope, script, [target])
  replaceNativeAsyncDependencies(scope, virtual, [target])
  replaceNativeAsyncDependencies(scope, 'C:/app/home.vue', [])
  expect(getNativeAsyncImporters(scope, target)).toEqual(new Set([script, virtual]))
  replaceNativeAsyncDependencies(scope, script, [])
  expect(getNativeAsyncImporters(scope, target)).toEqual(new Set([virtual]))
})
