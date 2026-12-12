import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { runModuleLoadingProcess } from '../../../test/utils/moduleLoadingProcess'

it('creates a real dry-run upload target without reading environment files or loading the expander', async () => {
  const moduleUrl = new URL('./builtProject.ts', import.meta.url).href
  const envUrl = pathToFileURL(createRequire(import.meta.url).resolve('@weapp-vite/upload/package.json')).href
  const result = await runModuleLoadingProcess<{ before: boolean, after: boolean, platform: string }>(`
    const { mkdtemp, mkdir, rm } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const path = await import('node:path')
    const directory = await mkdtemp(path.join(tmpdir(), 'weapp-upload-dry-loading-'))
    const expander = pathToFileURL(createRequire(${JSON.stringify(envUrl)}).resolve('dotenv-expand')).href
    try {
      const { createUploadTarget } = await import(${JSON.stringify(moduleUrl)})
      const before = loadedModules().includes(expander)
      // 如果 dry-run 误读凭据目录，真实 readFile 会失败。
      await mkdir(path.join(directory, '.env'))
      const target = await createUploadTarget({
        cwd: directory, mode: 'production', platform: 'weapp', outDir: path.join(directory, 'dist'),
        weappViteConfig: {}, packageJson: { name: 'dry-run-fixture', version: '1.0.0' },
        projectConfig: {}, multiPlatform: { enabled: false }, inlineConfig: {},
      }, { dryRun: true }, 'upload')
      process.stdout.write(JSON.stringify({ before, after: loadedModules().includes(expander), platform: target.platform }))
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  `)
  expect(result.before).toBe(false)
  expect(result.after).toBe(false)
  expect(result.platform).toBe('weapp')
}, 20_000)
