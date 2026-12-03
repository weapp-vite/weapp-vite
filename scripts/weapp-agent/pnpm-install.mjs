import process from 'node:process'
// eslint-disable-next-line e18e/ban-dependencies -- Keep cross-platform command resolution and process cleanup semantics.
import { execa } from 'execa'

const NETWORK_ERROR_RE = /ERR_PNPM_FETCH|EAI_AGAIN|ECONN(?:ABORTED|REFUSED|RESET)|EHOSTUNREACH|ENETUNREACH|ETIMEDOUT|fetch failed|failed to fetch|operation timed out|socket hang up|request took \d+ms/i
const NON_RETRYABLE_ERROR_RE = /ERR_PNPM_(?:FETCH_(?:401|403|404)|NO_MATCHING_VERSION|PEER_DEP_ISSUES|UNSUPPORTED_ENGINE|OUTDATED_LOCKFILE|LOCKFILE_BREAKING_CHANGE)|\bE404\b/i
const PNPM_NETWORK_ENV = {
  npm_config_fetch_retries: '5',
  npm_config_fetch_retry_factor: '2',
  npm_config_fetch_retry_mintimeout: '1000',
  npm_config_fetch_retry_maxtimeout: '60000',
  npm_config_fetch_timeout: '120000',
}

export function createPackedInstallArgs(packages, offline = false) {
  return [
    'add',
    '--ignore-scripts',
    '--prefer-offline',
    ...(offline ? ['--offline'] : []),
    ...packages,
  ]
}

export function isRetryablePnpmInstallError(error) {
  const message = error instanceof Error
    ? [error.message, error.stderr, error.stdout].filter(Boolean).join('\n')
    : String(error)
  return !NON_RETRYABLE_ERROR_RE.test(message) && NETWORK_ERROR_RE.test(message)
}

export async function installPnpmPackage({
  args,
  cwd,
  timeout = 180_000,
  maxAttempts = 3,
  execute = (command, commandArgs, options) => execa(command, commandArgs, options),
  onRetry = async () => {},
}) {
  let lastError
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await execute('pnpm', args, { cwd, timeout, env: { ...process.env, ...PNPM_NETWORK_ENV } })
    }
    catch (error) {
      lastError = error
      if (attempt === maxAttempts || !isRetryablePnpmInstallError(error)) {
        throw error
      }
      await onRetry({ attempt, error })
    }
  }
  throw lastError
}
