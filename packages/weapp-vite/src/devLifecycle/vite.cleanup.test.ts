import type { InlineConfig, Plugin, ResolvedConfig, ViteDevServer } from 'vite'
import process from 'node:process'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createDevShutdownScope } from './shutdown'
import { createDevViteServer } from './vite'

const mocks = vi.hoisted(() => ({
  resolveConfig: vi.fn(),
  createServer: vi.fn(),
}))
vi.mock('vite', () => ({
  resolveConfig: mocks.resolveConfig,
  createServer: mocks.createServer,
  mergeConfig: (left: object, right: object) => ({ ...left, ...right }),
}))

const initialExitCode = process.exitCode
let nativeClose: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.clearAllMocks()
  process.exitCode = undefined
  if (process.disconnect) {
    vi.spyOn(process, 'disconnect').mockImplementation(() => {})
  }
  nativeClose = vi.fn(async () => {})
  mocks.resolveConfig.mockImplementation(async (inline: InlineConfig, ...args: unknown[]) => {
    const plugins = [...(inline.plugins ?? [])] as Plugin[]
    ;(args[5] as (plugins: Plugin[]) => void)(plugins)
    return { ...inline, plugins, inlineConfig: inline } as ResolvedConfig
  })
  mocks.createServer.mockImplementation(async (config: ResolvedConfig) => {
    const server = { config, close: nativeClose, restart: async () => {} } as unknown as ViteDevServer
    for (const plugin of config.plugins) {
      const hook = typeof plugin.configureServer === 'function' ? plugin.configureServer : plugin.configureServer?.handler
      await hook?.call({} as never, server)
    }
    return server
  })
})

afterEach(() => {
  process.exitCode = initialExitCode
  vi.restoreAllMocks()
})

it('retains a failed native close owner for final command shutdown', async () => {
  const original = new Error('native close failed')
  nativeClose.mockRejectedValue(original)
  const scope = createDevShutdownScope()
  try {
    const server = await scope.run('startup', () => createDevViteServer({}))
    await expect(server.close()).rejects.toBe(original)
    await expect(scope.close()).rejects.toBe(original)
  }
  finally {
    await scope.close().catch(() => {})
  }
})

it('rejects startup initialization failure without inventing cleanup owners', async () => {
  const initialization = new Error('server initialization failed')
  mocks.createServer.mockRejectedValue(initialization)
  const scope = createDevShutdownScope()
  try {
    await expect(scope.run('startup', () => createDevViteServer({}))).rejects.toBe(initialization)
    await scope.close()
  }
  finally {
    await scope.close().catch(() => {})
  }
})

it('unregisters a successfully closed generation before final command shutdown', async () => {
  const scope = createDevShutdownScope()
  try {
    const server = await scope.run('startup', () => createDevViteServer({}))
    await server.close()
    expect(nativeClose).toHaveBeenCalledTimes(1)
    await scope.close()
    expect(nativeClose).toHaveBeenCalledTimes(1)
  }
  finally {
    await scope.close().catch(() => {})
  }
})

it('retains a user close wrapper failure after the underlying generation retired successfully', async () => {
  const original = new Error('user close wrapper failed after host cleanup')
  const scope = createDevShutdownScope()
  try {
    const server = await scope.run('startup', () => createDevViteServer({}))
    const previous = server.close
    server.close = async () => {
      await previous()
      throw original
    }
    await expect(server.close()).rejects.toBe(original)
    await expect(scope.close()).rejects.toBe(original)
    expect(nativeClose).toHaveBeenCalledTimes(1)
  }
  finally {
    await scope.close().catch(() => {})
  }
})
