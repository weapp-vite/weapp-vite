import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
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

const backgroundSettings = ['files.watcherExclude', 'search.exclude', 'tailwindCSS.files.exclude', 'i18n-ally.usage.scanningIgnore']

function excludes(patterns, file) {
  const parts = file.split('/')
  return parts.some((_, index) => patterns.some(pattern => posix.matchesGlob(parts.slice(0, index + 1).join('/'), pattern)))
}

const file = new URL('../../.vscode/settings.json', import.meta.url)
const { config, error } = ts.parseConfigFileTextToJson('.vscode/settings.json', readFileSync(file, 'utf8'))

describe('workspace editor scan boundaries', () => {
  it('keeps default searches inside the workspace', () => {
    expect(error).toBeUndefined()
    expect(config['search.followSymlinks']).toBe(false)
  })

  it.each(backgroundSettings)('%s skips generated content without suppressing ordinary source', (key) => {
    const setting = config[key]
    const patterns = key === 'files.watcherExclude' || key === 'search.exclude'
      ? Object.keys(setting).filter(pattern => setting[pattern] === true)
      : setting
    expect(Array.isArray(patterns)).toBe(true)
    for (const directory of [...sharedDirectories, 'docs/reports', 'node_modules']) {
      const file = `packages/example/${directory}/nested/output.js`
      expect(excludes(patterns, file), file).toBe(true)
    }
    expect(excludes(patterns, 'packages/example/src/index.ts')).toBe(false)
  })

  it.each(['files.exclude', 'files.watcherExclude', 'search.exclude'])('%s keeps package-owned skills discoverable', (key) => {
    const patterns = Object.keys(config[key]).filter(pattern => config[key][pattern] === true)
    for (const file of [
      'packages/weapp-vite/skills/weapp-vite-best-practices/SKILL.md',
      'packages-runtime/wevu/skills/wevu-best-practices/SKILL.md',
    ]) {
      expect(excludes(patterns, file), file).toBe(false)
    }
  })
})
