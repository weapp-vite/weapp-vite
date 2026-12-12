import type * as UploadModule from '@weapp-vite/upload'
import type { InlineConfig } from 'vite'
import type { WeappUploadConfig } from '../../types'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { UploadCommandError, UploadExecutionError } from '@weapp-vite/upload'
import { cac } from 'cac'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callWriteBundleHooks } from '../../../test/pluginHook'
import logger from '../../logger'
import { registerPreviewCommand, registerUploadCommand, runUploadCommand } from './upload'

const state = vi.hoisted(() => ({
  createContext: vi.fn(),
  prepare: vi.fn(),
  execute: vi.fn(),
}))
vi.mock('../../createContext', () => ({ createCompilerContext: state.createContext }))
vi.mock('@weapp-vite/upload', async importOriginal => ({
  ...await importOriginal<typeof UploadModule>(),
  prepareUpload: state.prepare,
  executeUpload: state.execute,
}))
vi.mock('../../logger', () => ({ default: { info: vi.fn(), success: vi.fn(), warn: vi.fn() } }))
vi.mock('./build', () => ({ scheduleCompletedProductionBuildExit: vi.fn() }))

let root: string
let events: string[]
let failBuild: boolean
let uploadConfig: WeappUploadConfig | undefined
let invalidOutput: boolean

beforeEach(async () => {
  vi.clearAllMocks()
  root = await mkdtemp(path.join(os.tmpdir(), 'weapp-upload-'))
  events = []
  failBuild = false
  uploadConfig = { version: ' 2.3.4 ', desc: ' 配置上传说明 ' }
  invalidOutput = false
  state.createContext.mockImplementation(async ({ cliPlatform }) => {
    const platform = cliPlatform ?? 'jd'
    const outDir = path.join(root, 'dist', platform, 'dist')
    const projectPath = path.dirname(outDir)
    const inlineConfig: InlineConfig = {}
    return {
      configService: {
        cwd: root,
        platform,
        outDir,
        mpDistRoot: path.relative(root, outDir),
        multiPlatform: { enabled: true },
        packageJson: { name: 'upload-fixture', version: '1.0.0' },
        inlineConfig,
        weappViteConfig: { upload: uploadConfig },
        projectConfig: { appid: 'fixture-app' },
        mode: 'production',
      },
      buildService: {
        async build() {
          events.push(`build:${platform}`)
          if (failBuild) {
            throw new Error('compiler rejected source')
          }
          await mkdir(outDir, { recursive: true })
          if (!invalidOutput) {
            await writeFile(path.join(outDir, 'app.json'), '{}')
          }
          await writeFile(path.join(projectPath, 'project.config.json'), JSON.stringify({ miniprogramRoot: 'dist' }))
          await callWriteBundleHooks(inlineConfig.plugins ?? [], outDir, invalidOutput
            ? {}
            : { 'app.json': { type: 'asset', fileName: 'app.json', names: [], originalFileNames: [], source: '{}' } })
        },
      },
      watcherService: { closeAll: () => events.push(`close:${platform}`) },
    }
  })
  state.prepare.mockResolvedValue({ secrets: [], run: vi.fn() })
  state.execute.mockImplementation(async (platform, context) => {
    expect(context.projectPath).toBe(path.join(root, 'dist', platform))
    events.push(`upload:${platform}`)
  })
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('build and upload transitions', () => {
  it('builds each selected platform before uploading its IDE project root', async () => {
    await runUploadCommand(root, { platform: 'jd,tt' })
    expect(events).toEqual(['build:jd', 'close:jd', 'upload:jd', 'build:tt', 'close:tt', 'upload:tt'])
  })

  it.each([
    { config: { version: ' 2.3.4 ', desc: ' 配置上传说明 ' }, options: {}, version: '2.3.4', desc: '配置上传说明' },
    { config: { version: '2.3.4', desc: '配置上传说明' }, options: { uv: ' 3.4.5 ', desc: ' CLI 上传说明 ' }, version: '3.4.5', desc: 'CLI 上传说明' },
    { config: undefined, options: {}, version: '1.0.0', desc: 'upload-fixture@1.0.0' },
    { config: { version: '2.3.4' }, options: {}, version: '2.3.4', desc: 'upload-fixture@2.3.4' },
    { config: { version: ' ' }, options: { uv: '3.4.5' }, version: '3.4.5', desc: 'upload-fixture@3.4.5' },
  ])('reports the requested version using CLI > config > package precedence: $version', async ({ config, options, version }) => {
    uploadConfig = config
    const report = await runUploadCommand(root, { platform: 'jd', ...options })
    expect(report.results).toEqual([{
      platform: 'jd',
      requestedVersion: version,
      stage: 'upload',
      status: 'success',
      result: undefined,
    }])
  })

  it('rejects an explicitly blank configured version before building or uploading', async () => {
    uploadConfig = { version: ' ' }
    await expect(runUploadCommand(root, { platform: 'jd' })).rejects.toThrow('weapp.upload.version')
    expect(events).toEqual(['close:jd'])
    expect(state.prepare).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('does not apply upload-only settings or invoke upload when previewing', async () => {
    uploadConfig = { version: ' ', desc: '仅上传' }
    state.execute.mockResolvedValue({ previewUrl: 'https://example.com/preview' })
    await runUploadCommand(root, { platform: 'jd' }, 'preview')
    expect(state.execute.mock.calls.map(([, , , action]) => action)).toEqual(['preview'])
  })

  it('does not upload incomplete build output or start later targets', async () => {
    invalidOutput = true
    await expect(runUploadCommand(root, { platform: 'jd,tt' })).rejects.toThrow('app.json')
    expect(events).toEqual(['build:jd', 'close:jd'])
    expect(state.prepare).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('stops before any upload and closes resources when the compiler fails', async () => {
    failBuild = true
    await expect(runUploadCommand(root, { platform: 'jd,tt' })).rejects.toThrow('compiler rejected source')
    expect(events).toEqual(['build:jd', 'close:jd'])
    expect(state.prepare).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('keeps the underlying cause when a build step fails', async () => {
    state.createContext.mockRejectedValueOnce(new Error('context failed', { cause: new Error('plugin failed') }))
    const failure = await runUploadCommand(root, { platform: 'jd' }).catch(error => error)
    expect(failure).toBeInstanceOf(UploadCommandError)
    expect(failure.report.error).toBe('context failed 原因：plugin failed')
  })

  it('awaits cleanup and preserves a compiler failure when cleanup rejects', async () => {
    failBuild = true
    const ctx = await state.createContext({ cliPlatform: 'jd' })
    const entered = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const failure = new Error('cleanup failed')
    ctx.watcherService.closeAll = () => {
      entered.resolve()
      return release.promise
    }
    state.createContext.mockResolvedValueOnce(ctx)
    let settled = false
    const outcome = runUploadCommand(root, { platform: 'jd' }).finally(() => {
      settled = true
    })
    const assertion = expect(outcome).rejects.toThrow('compiler rejected source')
    await entered.promise
    await Promise.resolve()
    expect(settled).toBe(false)
    release.reject(failure)
    await assertion
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('清理失败'), failure)
  })

  it.each(['upload', 'preview'] as const)('does not load credentials or invoke an SDK in %s dry-run mode', async (action) => {
    state.prepare.mockRejectedValue(new Error('credentials unavailable'))
    await runUploadCommand(root, { platform: 'jd', dryRun: true }, action)
    expect(events).toEqual(['build:jd', 'close:jd'])
    expect(state.prepare).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('does not start later targets after an upload failure', async () => {
    state.execute.mockRejectedValue(new Error('platform rejected upload'))
    await expect(runUploadCommand(root, { platform: 'jd,tt' })).rejects.toThrow('platform rejected upload')
    expect(events).toEqual(['build:jd', 'close:jd'])
  })

  it('retains earlier success and leaves later platforms unexecuted after a rejection', async () => {
    state.execute.mockResolvedValueOnce({ qrCodeUrl: 'https://example.com/trial.png' })
      .mockRejectedValueOnce(new Error('platform rejected upload'))
    const failure = await runUploadCommand(root, { platform: 'jd,tt,xhs' }).catch(error => error)
    expect(failure).toBeInstanceOf(UploadCommandError)
    expect(failure.report).toMatchObject({
      status: 'failed',
      results: [
        { platform: 'jd', status: 'success', result: { qrCodeUrl: 'https://example.com/trial.png' } },
        { platform: 'tt', status: 'failed', stage: 'upload' },
        { platform: 'xhs', status: 'not-run', stage: 'prepare' },
      ],
    })
    expect(events).toEqual(['build:jd', 'close:jd', 'build:tt', 'close:tt'])
  })

  it('does not confuse an uncertain remote result with a confirmed rejection', async () => {
    state.execute.mockRejectedValueOnce(new UploadExecutionError('timed out', 'timeout', 'unknown'))
    const failure = await runUploadCommand(root, { platform: 'jd,tt' }).catch(error => error)
    expect(failure.report.results).toMatchObject([
      { platform: 'jd', status: 'unknown', remoteOutcome: 'unknown' },
      { platform: 'tt', status: 'not-run' },
    ])
  })

  it('reports dry-run without inventing a successful upload result', async () => {
    const report = await runUploadCommand(root, { platform: 'jd,tt', dryRun: true })
    expect(report.results).toEqual([
      { platform: 'jd', status: 'dry-run', stage: 'validate', requestedVersion: '2.3.4' },
      { platform: 'tt', status: 'dry-run', stage: 'validate', requestedVersion: '2.3.4' },
    ])
    expect(state.execute).not.toHaveBeenCalled()
  })
})

describe('upload metadata CLI parsing', () => {
  it.each([
    { action: 'upload', option: 'uv', args: ['--uv', '1.2.3', '--uv'] },
    { action: 'upload', option: 'uv', args: ['--uv', '1.2.3', '--uv', '--desc', 'release'] },
    { action: 'upload', option: 'uv', args: ['--uv', '--uv', '1.2.3'] },
    { action: 'upload', option: 'desc', args: ['--desc', 'release', '--desc'] },
    { action: 'upload', option: 'bump', args: ['--bump', 'patch', '--bump'] },
    { action: 'upload', option: 'bump', args: ['--bump', '--bump', 'patch'] },
    { action: 'preview', option: 'desc', args: ['--desc', 'release', '--desc', '--dry-run'] },
  ])('rejects missing repeated $option values before $action can build', async ({ action, option, args }) => {
    const cli = cac()
    registerUploadCommand(cli)
    registerPreviewCommand(cli)
    cli.parse(['node', 'wv', action, root, '-p', 'jd', ...args], { run: false })
    await expect(cli.runMatchedCommand()).rejects.toThrow(`--${option}`)
    expect(state.createContext).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it('rejects a whitespace CLI version without falling back to configured metadata', async () => {
    const cli = cac()
    registerUploadCommand(cli)
    cli.parse(['node', 'wv', 'upload', root, '-p', 'jd', '--uv', '   '], { run: false })
    await expect(cli.runMatchedCommand()).rejects.toThrow('weapp.upload.version')
    expect(events).toEqual(['close:jd'])
    expect(state.execute).not.toHaveBeenCalled()
  })
})

describe('automatic upload version transitions', () => {
  let manifestPath: string
  let originalManifest: string

  beforeEach(async () => {
    manifestPath = path.join(root, 'package.json')
    originalManifest = `${JSON.stringify({ name: 'upload-fixture', version: '1.0.0' })}\n`
    await writeFile(manifestPath, originalManifest)
  })

  it('bumps once for a batch and overrides configured versions for every target', async () => {
    const cli = cac()
    registerUploadCommand(cli)
    cli.parse(['node', 'wv', 'upload', root, '-p', 'jd,tt', '--bump=patch'], { run: false })
    await cli.runMatchedCommand()

    expect(JSON.parse(await readFile(manifestPath, 'utf8'))).toMatchObject({ version: '1.0.1' })
    expect(state.execute.mock.calls.map(([platform, context]) => [platform, context.version])).toEqual([
      ['jd', '1.0.1'],
      ['tt', '1.0.1'],
    ])
    expect(events).toEqual(['build:jd', 'close:jd', 'upload:jd', 'build:tt', 'close:tt', 'upload:tt'])
  })

  it('keeps the applied version after failure and does not start later targets', async () => {
    failBuild = true
    await expect(runUploadCommand(root, { platform: 'jd,tt', bump: 'patch' })).rejects.toThrow('compiler rejected source')

    expect(JSON.parse(await readFile(manifestPath, 'utf8'))).toMatchObject({ version: '1.0.1' })
    expect(events).toEqual(['build:jd', 'close:jd'])
    expect(state.execute).not.toHaveBeenCalled()

    failBuild = false
    await runUploadCommand(root, { platform: 'jd,tt', uv: '1.0.1' })
    expect(JSON.parse(await readFile(manifestPath, 'utf8'))).toMatchObject({ version: '1.0.1' })
    expect(state.execute.mock.calls.map(([platform, context]) => [platform, context.version])).toEqual([
      ['jd', '1.0.1'],
      ['tt', '1.0.1'],
    ])
  })

  it('builds a dry-run batch without changing the source manifest or reaching credentials', async () => {
    await runUploadCommand(root, { platform: 'jd,tt', bump: 'patch', dryRun: true })

    expect(await readFile(manifestPath, 'utf8')).toBe(originalManifest)
    expect(events).toEqual(['build:jd', 'close:jd', 'build:tt', 'close:tt'])
    expect(state.prepare).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })

  it.each([
    { platform: 'web', bump: 'patch' },
    { platform: 'jd', bump: 'patch', uv: '2.0.0' },
    { platform: 'jd', bump: 'patch', gitDesc: true, desc: 'explicit' },
    { platform: 'jd', bump: 'patch', timeout: 0 },
    { platform: 'jd', bump: 'patch', timeout: 'invalid' },
  ])('rejects incompatible automatic metadata before changing files: %j', async (options) => {
    await expect(runUploadCommand(root, options)).rejects.toThrow()
    expect(await readFile(manifestPath, 'utf8')).toBe(originalManifest)
    expect(state.createContext).not.toHaveBeenCalled()
    expect(state.execute).not.toHaveBeenCalled()
  })
})
