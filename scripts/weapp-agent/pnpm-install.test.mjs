import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'
import { createPackedInstallArgs, installPnpmPackage, isRetryablePnpmInstallError } from './pnpm-install.mjs'

describe('packed workspace pnpm installation', () => {
  it('retries transient registry failures and invokes cleanup before retrying', async () => {
    const execute = vi.fn()
      .mockRejectedValueOnce(new Error('ERR_PNPM_FETCH_500 GET https://registry.npmjs.org/example'))
      .mockResolvedValueOnce({ stdout: 'done' })
    const onRetry = vi.fn().mockResolvedValue(undefined)

    await expect(installPnpmPackage({
      args: ['add', '--prefer-offline', 'package.tgz'],
      cwd: '/tmp/workspace',
      execute,
      onRetry,
    })).resolves.toEqual({ stdout: 'done' })

    expect(execute).toHaveBeenCalledTimes(2)
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(execute).toHaveBeenNthCalledWith(2, 'pnpm', ['add', '--prefer-offline', 'package.tgz'], {
      cwd: '/tmp/workspace',
      timeout: 180_000,
      env: {
        ...process.env,
        npm_config_fetch_retries: '5',
        npm_config_fetch_retry_factor: '2',
        npm_config_fetch_retry_mintimeout: '1000',
        npm_config_fetch_retry_maxtimeout: '60000',
        npm_config_fetch_timeout: '120000',
      },
    })
  })

  it('does not retry product failures', async () => {
    const execute = vi.fn().mockRejectedValue(new Error('ERR_PNPM_PEER_DEP_ISSUES'))

    await expect(installPnpmPackage({
      args: ['add', 'package.tgz'],
      cwd: '/tmp/workspace',
      execute,
    })).rejects.toThrow('ERR_PNPM_PEER_DEP_ISSUES')
    expect(execute).toHaveBeenCalledTimes(1)
  })

  it('recognizes registry timeouts from pnpm output', () => {
    const networkError = Object.assign(new Error('Command failed with exit code 1'), {
      stderr: 'request or response body error: operation timed out',
    })
    expect(isRetryablePnpmInstallError(networkError)).toBe(true)
    expect(isRetryablePnpmInstallError(new Error('package has an invalid manifest'))).toBe(false)
    expect(isRetryablePnpmInstallError(new Error('request took 95000ms\nERR_PNPM_NO_MATCHING_VERSION'))).toBe(false)
  })

  it('prefers cached package data and supports explicit offline validation', () => {
    expect(createPackedInstallArgs(['package.tgz', 'weapp-vite.tgz'])).toEqual([
      'add',
      '--ignore-scripts',
      '--prefer-offline',
      'package.tgz',
      'weapp-vite.tgz',
    ])
    expect(createPackedInstallArgs(['package.tgz'], true)).toEqual([
      'add',
      '--ignore-scripts',
      '--prefer-offline',
      '--offline',
      'package.tgz',
    ])
  })
})
