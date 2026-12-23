import path from 'node:path'
import process from 'node:process'

export const E2E_REPORTS_ROOT_ENV = 'WEAPP_VITE_E2E_REPORTS_ROOT'
const REPOSITORY_ROOT = path.resolve(import.meta.dirname, '../..')

/** 解析本地 E2E 证据目录，支持将报告写入仓库外的私有目录。 */
export function e2eReportsRoot(env = process.env) {
  const configuredRoot = env[E2E_REPORTS_ROOT_ENV]?.trim()
  return path.resolve(configuredRoot || path.join(REPOSITORY_ROOT, 'docs/reports'))
}
