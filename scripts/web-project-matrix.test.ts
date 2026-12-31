import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { discoverWebProjects, parseChangedProjects, selectWebProjectsForChangeScope, webProjectExpectationOverrides } from './web-project-matrix'

interface PackageManifest {
  scripts?: Record<string, string>
}

const ROOT = path.resolve(import.meta.dirname, '..')

beforeEach(() => vi.stubEnv('WEAPP_VITE_E2E_EXCLUDE_PROJECTS', ''))
afterEach(() => vi.unstubAllEnvs())

describe('Web project matrix', () => {
  it('covers every e2e app and template with standard Web commands and entry', async () => {
    const projects = await discoverWebProjects(ROOT)
    expect(projects.length).toBeGreaterThan(0)
    expect(projects.find(project => project.relativeRoot === 'e2e-apps/uview-plus-compat'))
      .toMatchObject({
        kind: 'e2e-app',
        expectation: 'runtime',
      })
    expect(projects.find(project => project.relativeRoot === 'e2e-apps/wot-ui-compat'))
      .toMatchObject({
        kind: 'e2e-app',
        expectation: 'runtime',
      })

    for (const project of projects) {
      const manifest = JSON.parse(
        await readFile(path.join(project.root, 'package.json'), 'utf8'),
      ) as PackageManifest
      expect.soft(manifest.scripts?.['dev:web'], project.relativeRoot)
        .toBe('wv dev -p web --host')
      expect.soft(manifest.scripts?.['build:web'], project.relativeRoot)
        .toBe('wv build -p web')
      await expect.soft(access(path.join(project.root, 'index.html')), project.relativeRoot)
        .resolves
        .toBeUndefined()
    }
  })

  it('keeps special expectations scoped to discovered projects', async () => {
    const projects = await discoverWebProjects(ROOT)
    const relativeRoots = new Set(projects.map(project => project.relativeRoot))

    for (const relativeRoot of Object.keys(webProjectExpectationOverrides)) {
      expect(relativeRoots.has(relativeRoot), relativeRoot).toBe(true)
    }
    expect(projects.filter(project => project.expectation === 'shell').map(project => project.relativeRoot))
      .toEqual(['e2e-apps/lib-mode'])
    expect(projects.filter(project => project.expectation === 'startup-error').map(project => project.relativeRoot))
      .toEqual(['e2e-apps/script-setup-macros-js-with-defaults-invalid'])
  })

  it('excludes projects that explicitly do not support the Web runtime', async () => {
    const projects = await discoverWebProjects(ROOT)
    const relativeRoots = new Set(projects.map(project => project.relativeRoot))
    expect(relativeRoots.has('e2e-apps/react-runtime-spike')).toBe(false)
    expect(relativeRoots.has('e2e-apps/stateful-hmr-root-tailwind')).toBe(false)
    expect(relativeRoots.has('templates/weapp-vite-react-template')).toBe(false)
  })

  it('parses frozen changed projects conservatively', () => {
    vi.stubEnv('PR_CHANGED_PROJECTS', undefined)
    expect(parseChangedProjects(undefined)).toBeNull()
    expect(parseChangedProjects('')).toBeNull()
    expect(parseChangedProjects('null')).toBeNull()
    expect(parseChangedProjects('[]')).toBeNull()
    expect(parseChangedProjects('["e2e-apps/base", 1]')).toBeNull()
    expect(parseChangedProjects('not-json')).toBeNull()
    expect(parseChangedProjects('["templates/demo","e2e-apps/base","templates/demo"]'))
      .toEqual(['e2e-apps/base', 'templates/demo'])
    vi.stubEnv('PR_CHANGED_PROJECTS', '["e2e-apps/base"]')
    expect(parseChangedProjects()).toEqual(['e2e-apps/base'])
  })

  it('selects only changed web projects and keeps the full matrix without a scope', async () => {
    const projects = await discoverWebProjects(ROOT)
    expect(selectWebProjectsForChangeScope(projects, null)).toEqual(projects)
    expect(selectWebProjectsForChangeScope(projects, undefined)).toEqual(projects)
    expect(selectWebProjectsForChangeScope(projects, [])).toEqual(projects)
    expect(selectWebProjectsForChangeScope(projects, ['e2e-apps/base', 'templates/missing']).map(project => project.relativeRoot))
      .toEqual(['e2e-apps/base'])
    expect(selectWebProjectsForChangeScope(projects, ['templates/missing'])).toEqual([])
  })
})
