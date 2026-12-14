import { expect, it } from 'vitest'
import { runModuleLoadingProcess } from '../test/utils/moduleLoadingProcess.mjs'

it('keeps upload parsers unloaded until real file credentials need parsing and expansion', async () => {
  const moduleUrl = new URL('./env.ts', import.meta.url).href
  const result = await runModuleLoadingProcess<{ initial: string[], disabled: string[], missing: string[], overridden: string[], expanded: string[], value: string }>(`
    const { mkdtemp, rm, writeFile } = await import('node:fs/promises')
    const { tmpdir } = await import('node:os')
    const path = await import('node:path')
    const directory = await mkdtemp(path.join(tmpdir(), 'weapp-env-loading-'))
    const parsers = () => loadedModules().filter(url => url.includes('/node_modules/dotenv/') || url.includes('/node_modules/dotenv-expand/'))
    try {
      const { loadUploadEnv } = await import(${JSON.stringify(moduleUrl)})
      const initial = parsers()
      await loadUploadEnv(directory, 'production', undefined, false)
      const disabled = parsers()
      await loadUploadEnv(directory, 'production')
      const missing = parsers()
      process.env.UPLOAD_LOADING_OVERRIDE = ''
      await writeFile(path.join(directory, '.env'), 'UPLOAD_LOADING_OVERRIDE=unused')
      await loadUploadEnv(directory, 'production')
      const overridden = parsers()
      await writeFile(path.join(directory, '.env'), 'UPLOAD_LOADING_VALUE=$UPLOAD_LOADING_SOURCE\\nUPLOAD_LOADING_SOURCE=expanded')
      const env = await loadUploadEnv(directory, 'production')
      process.stdout.write(JSON.stringify({ initial, disabled, missing, overridden, expanded: parsers(), value: env.UPLOAD_LOADING_VALUE }))
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  `)
  expect(result.initial).toEqual([])
  expect(result.disabled).toEqual([])
  expect(result.missing).toEqual([])
  expect(result.overridden.some(url => url.includes('/node_modules/dotenv/'))).toBe(true)
  expect(result.overridden.some(url => url.includes('/node_modules/dotenv-expand/'))).toBe(false)
  expect(result.expanded.some(url => url.includes('/node_modules/dotenv-expand/'))).toBe(true)
  expect(result.value).toBe('expanded')
}, 20_000)
