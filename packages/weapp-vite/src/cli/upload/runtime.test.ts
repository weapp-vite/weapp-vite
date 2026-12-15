import type { UploadReport } from '@weapp-vite/upload'
import type { UploadRuntime } from './runtime'
import process from 'node:process'
import { createFailedUploadReport } from '@weapp-vite/upload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUploadRuntimeLoader, outputUploadReportWithFallback } from './runtime'

const runtime = { marker: true } as unknown as UploadRuntime
const previousExitCode = process.exitCode

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = previousExitCode
})

describe('upload runtime loader', () => {
  it('loads the upload runtime once', async () => {
    const load = vi.fn().mockResolvedValue(runtime)
    const loadRuntime = createUploadRuntimeLoader(load)

    await expect(loadRuntime()).resolves.toBe(runtime)
    await expect(loadRuntime()).resolves.toBe(runtime)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('guides dependency repair when the package is missing and allows retry', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('Cannot find module \'@weapp-vite/upload\''))
      .mockResolvedValueOnce(runtime)
    const loadRuntime = createUploadRuntimeLoader(load)

    await expect(loadRuntime()).rejects.toThrow(/@weapp-vite\/upload.*重新安装项目依赖/)
    await expect(loadRuntime()).resolves.toBe(runtime)
    expect(load).toHaveBeenCalledTimes(2)
  })
})

function captureStdout() {
  const chunks: string[] = []
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array, encodingOrCallback?: unknown, callback?: unknown) => {
    chunks.push(String(chunk))
    const done = typeof encodingOrCallback === 'function' ? encodingOrCallback : callback
    if (typeof done === 'function') {
      done()
    }
    return true
  }) as typeof process.stdout.write)
  return chunks
}

describe('upload report fallback', () => {
  it('emits a machine-readable failure report when the upload runtime cannot load', async () => {
    const chunks = captureStdout()
    const run = vi.fn(async () => ({}) as UploadReport)

    await outputUploadReportWithFallback(true, run, () => Promise.reject(new Error('Cannot find module \'@weapp-vite/upload\'')))

    expect(JSON.parse(chunks.join(''))).toEqual({
      schemaVersion: 1,
      action: 'upload',
      status: 'failed',
      results: [],
      error: 'Cannot find module \'@weapp-vite/upload\'',
    })
    expect(process.exitCode).toBe(1)
    expect(run).not.toHaveBeenCalled()
  })

  it('includes the load cause so a broken install is not reported as missing', async () => {
    const chunks = captureStdout()
    const run = vi.fn(async () => ({}) as UploadReport)
    const loadRuntime = createUploadRuntimeLoader(() => Promise.reject(new Error('Cannot find module \'broken-transitive-dep\'')))

    await outputUploadReportWithFallback(true, run, loadRuntime)

    const report = JSON.parse(chunks.join('')) as UploadReport
    expect(report.error).toContain('重新安装项目依赖')
    expect(report.error).not.toContain('pnpm add')
    expect(report.error).toContain('Cannot find module \'broken-transitive-dep\'')
    expect(run).not.toHaveBeenCalled()
  })

  it('delegates to the package report implementation when the runtime loads', async () => {
    const outputUploadReport = vi.fn(async () => {})
    const run = vi.fn(async () => ({}) as UploadReport)
    const loadRuntime = vi.fn(async () => ({ outputUploadReport }) as unknown as UploadRuntime)

    await outputUploadReportWithFallback(true, run, loadRuntime)

    expect(outputUploadReport).toHaveBeenCalledWith(true, run)
    expect(process.exitCode).toBe(previousExitCode)
  })

  it('awaits the package report implementation before settling', async () => {
    let release: () => void = () => {}
    let invoked: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const called = new Promise<void>((resolve) => {
      invoked = resolve
    })
    const outputUploadReport = vi.fn(() => {
      invoked()
      return gate
    })
    const run = vi.fn(async () => ({}) as UploadReport)
    const loadRuntime = vi.fn(async () => ({ outputUploadReport }) as unknown as UploadRuntime)

    let settled = false
    const pending = outputUploadReportWithFallback(true, run, loadRuntime).then(() => {
      settled = true
    })
    await called
    expect(settled).toBe(false)
    release()
    await pending
    expect(settled).toBe(true)
  })

  it('reports a loadable runtime without the report export instead of throwing', async () => {
    const chunks = captureStdout()
    const run = vi.fn(async () => ({}) as UploadReport)

    await outputUploadReportWithFallback(true, run, async () => ({}) as UploadRuntime)

    const report = JSON.parse(chunks.join('')) as UploadReport
    expect(report.status).toBe('failed')
    expect(report.error).toContain('未提供上传报告实现')
    expect(process.exitCode).toBe(1)
    expect(run).not.toHaveBeenCalled()
  })

  it('rethrows a version-skewed runtime without JSON mode', async () => {
    const run = vi.fn(async () => ({}) as UploadReport)

    await expect(outputUploadReportWithFallback(false, run, async () => ({}) as UploadRuntime)).rejects.toThrow('未提供上传报告实现')
    expect(run).not.toHaveBeenCalled()
  })

  it('keeps the fallback failure report identical to the package report', async () => {
    const chunks = captureStdout()
    // 缺包时 fallback 无法复用包的报告实现；整对象断言同时锁住字段与文案，避免两处 schema 漂移。
    const samples = [
      () => new Error('outer failed', { cause: new Error('inner failed') }),
      () => new Error('outer: inner', { cause: new Error('inner') }),
    ]
    for (const sample of samples) {
      chunks.length = 0
      await outputUploadReportWithFallback(true, vi.fn(async () => ({}) as UploadReport), () => Promise.reject(sample()))
      expect(JSON.parse(chunks.join(''))).toEqual(createFailedUploadReport(sample()))
    }
  })

  it('rethrows without JSON mode and never runs the command', async () => {
    const run = vi.fn(async () => ({}) as UploadReport)

    await expect(outputUploadReportWithFallback(false, run, () => Promise.reject(new Error('missing')))).rejects.toThrow('missing')
    expect(run).not.toHaveBeenCalled()
  })
})
