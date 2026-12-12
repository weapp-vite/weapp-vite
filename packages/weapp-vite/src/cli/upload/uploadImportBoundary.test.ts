import { describe, expect, it, vi } from 'vitest'

vi.mock('@weapp-vite/upload', () => {
  throw new Error('weapp-vite 只应在实际上传或预览时按需加载 @weapp-vite/upload')
})

describe('optional upload package boundary', () => {
  it('loads build and upload wiring without loading the optional package', async () => {
    const build = await import('../commands/build')
    const upload = await import('./builtProject')

    expect(build.registerBuildCommand).toBeTypeOf('function')
    expect(upload.createUploadTarget).toBeTypeOf('function')
  })
})
