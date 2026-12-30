import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = relative => readFileSync(path.join(root, relative), 'utf8')

describe('ecosystem docs build-time integration', () => {
  it('pins the ecosystem docs bundle to an exact commit', () => {
    const config = JSON.parse(read('scripts/docs/ecosystem-docs.json'))
    expect(config.schemaVersion).toBe(1)
    expect(config.repository).toBe('weapp-vite/ecosystem')
    expect(config.bundlePath).toBe('ecosystem-docs')
    expect(config.commit).toMatch(/^[a-f\d]{40}$/)
  })

  it('fetches ecosystem docs before building the website', () => {
    const build = read('scripts/docs/build.mjs')
    const fetch = read('scripts/docs/fetch-ecosystem-docs.mjs')
    expect(build).toContain('scripts/docs/fetch-ecosystem-docs.mjs')
    expect(build.indexOf('fetch-ecosystem-docs.mjs')).toBeLessThan(build.indexOf('website-weapp-vite', build.indexOf('turbo')))
    expect(fetch).toContain('sha256(bytes) !== file.sha256')
    expect(fetch).toContain('Unsafe ecosystem docs path')
  })

  it('merges ecosystem sidebar items and registers ecosystem Vue components', () => {
    const config = read('website/.vitepress/config.ts')
    const theme = read('website/.vitepress/theme/index.ts')
    expect(config).toContain('../.ecosystem-docs/sidebar.json')
    expect(config).toContain('...ecosystemSidebar.packages')
    expect(config).toContain('...ecosystemSidebar.wevu')
    expect(theme).toContain('import.meta.glob(\'./components/ecosystem/*.vue\')')
    expect(read('website/.gitignore')).toContain('.vitepress/components/ecosystem/')
  })
})
