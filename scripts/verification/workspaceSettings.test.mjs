import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const sharedDirectories = [
  '.cache',
  '.codex-tmp',
  '.minidev',
  '.playwright',
  '.playwright-cli',
  '.pnpm-store',
  '.tmp',
  '.turbo',
  '.weapp-vite',
  '.wevu-config',
  'coverage',
  'dist',
]

const workspaceGlobs = sharedDirectories.map(directory => `**/${directory}`)
const backgroundGlobs = [...workspaceGlobs, '**/docs/reports', '**/node_modules'].map(pattern => `${pattern}/**`)
// 资源管理器保留报告目录的显式入口；后台扫描仍排除整棵树。
const explorerGlobs = [...workspaceGlobs, '**/docs/reports/*']

function missingExclusions(settings) {
  const missing = []
  for (const [name, patterns] of [
    ['files.exclude', explorerGlobs],
    ['files.watcherExclude', backgroundGlobs],
    ['search.exclude', backgroundGlobs],
  ]) {
    for (const pattern of patterns) {
      if (settings[name]?.[pattern] !== true) {
        missing.push(`${name}: ${pattern}`)
      }
    }
  }
  for (const name of ['tailwindCSS.files.exclude', 'i18n-ally.usage.scanningIgnore']) {
    const exclusions = settings[name]
    if (!Array.isArray(exclusions)) {
      missing.push(`${name} must be an array`)
      continue
    }
    for (const pattern of backgroundGlobs) {
      if (!exclusions.includes(pattern)) {
        missing.push(`${name}: ${pattern}`)
      }
    }
  }
  if (settings['search.followSymlinks'] !== false) {
    missing.push('search.followSymlinks must be false')
  }
  return missing
}

const file = new URL('../../.vscode/settings.json', import.meta.url)
const { config, error } = ts.parseConfigFileTextToJson('.vscode/settings.json', readFileSync(file, 'utf8'))

describe('workspace editor scan boundaries', () => {
  it('excludes generated and high-noise paths from every background scanner', () => {
    expect(error).toBeUndefined()
    expect(missingExclusions(config)).toEqual([])
  })

  it('rejects removed and disabled exclusions, and following symlinks', () => {
    const changed = structuredClone(config)
    changed['files.exclude']['**/.cache'] = false
    changed['search.exclude']['**/node_modules/**'] = false
    changed['tailwindCSS.files.exclude'] = changed['tailwindCSS.files.exclude'].filter(pattern => pattern !== '**/docs/reports/**')
    changed['search.followSymlinks'] = true
    expect(missingExclusions(changed)).toEqual([
      'files.exclude: **/.cache',
      'search.exclude: **/node_modules/**',
      'tailwindCSS.files.exclude: **/docs/reports/**',
      'search.followSymlinks must be false',
    ])
  })

  it('rejects a VS Code exclusion map used in place of an extension exclusion array', () => {
    const name = 'i18n-ally.usage.scanningIgnore'
    const changed = { ...config, [name]: config['search.exclude'] }
    expect(missingExclusions(changed)).toEqual([`${name} must be an array`])
  })
})
