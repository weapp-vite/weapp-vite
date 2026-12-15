import { describe, expect, it, vi } from 'vitest'
import packageJson from '../../../package.json'

vi.mock('@weapp-vite/upload', () => {
  throw new Error('weapp-vite 只应在实际上传或预览时按需加载 @weapp-vite/upload')
})

describe('upload package boundary', () => {
  it('installs the upload runtime with weapp-vite without requiring a project peer', () => {
    const name = '@weapp-vite/upload'
    expect(packageJson.dependencies).toHaveProperty(name, expect.any(String))
    expect(packageJson.peerDependencies).not.toHaveProperty(name)
    expect(packageJson.peerDependenciesMeta).not.toHaveProperty(name)
  })

  it('loads build and upload wiring without loading the upload runtime', async () => {
    const build = await import('../commands/build')
    const upload = await import('./builtProject')

    expect(build.registerBuildCommand).toBeTypeOf('function')
    expect(upload.createUploadTarget).toBeTypeOf('function')
  })
})
