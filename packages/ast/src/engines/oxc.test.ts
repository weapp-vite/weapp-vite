import { describe, expect, it, vi } from 'vitest'

describe('Oxc transfer compatibility', () => {
  it.each([false, true])('preserves valid programs when raw transfer support is %s but buffers are unavailable', async (supported) => {
    vi.resetModules()
    vi.doMock('oxc-parser', async () => {
      const original = await vi.importActual<typeof import('oxc-parser')>('oxc-parser')
      return {
        ...original,
        rawTransferSupported: () => supported,
        parseSync: (file: string, source: string, options: { rawTransfer?: boolean }) => {
          if (options.rawTransfer) {
            throw new Error('external buffers disabled')
          }
          return original.parseSync(file, source, options)
        },
      }
    })
    try {
      const { oxcAstEngine } = await import('./oxc')
      expect(oxcAstEngine.parseJsLike('const title: string = "标题"').body).toHaveLength(1)
      expect(() => oxcAstEngine.parseJsLike('const broken =')).toThrow(SyntaxError)
    }
    finally {
      vi.doUnmock('oxc-parser')
      vi.resetModules()
    }
  })
})
