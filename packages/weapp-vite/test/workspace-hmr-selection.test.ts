import type { ProjectResult } from '../../../scripts/workspace-hmr/baseline'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  collectWorkspaceHmrTopSlowScenarios,
  includeWorkspaceHmrStyleRegression,
  isAuditableScriptEntry,
  readWorkspaceHmrPollingMode,
  readWorkspaceHmrScope,
  readWorkspaceHmrWriteMode,
  resolveChangedProjectIds,
  selectWorkspaceHmrSmokeProjectIds,
  shouldFallbackToSmokeForChangedFiles,
} from '../../../scripts/audit-workspace-hmr'
import {
  createWorkspaceHmrBaseline,
  evaluateWorkspaceHmrThresholds,
} from '../../../scripts/workspace-hmr/baseline'

const templateResult: ProjectResult = {
  id: 'templates/weapp-vite-template',
  kind: 'templates',
  platform: 'weapp',
  source: 'templates/weapp-vite-template',
  startupMs: 1_000,
  scenarios: [
    {
      id: 'native-template',
      label: 'native template',
      source: 'templates/weapp-vite-template/src/pages/index/index.wxml',
      output: 'templates/weapp-vite-template/dist/pages/index/index.wxml',
      totalMs: 400,
      profile: {
        dirtyCount: 1,
        pendingCount: 1,
        emittedCount: 1,
      },
    },
  ],
}

const githubIssuesResult: ProjectResult = {
  id: 'e2e-apps/github-issues',
  kind: 'e2e-apps',
  platform: 'weapp',
  source: 'e2e-apps/github-issues',
  scenarios: [
    {
      id: 'vue-template',
      label: 'Vue SFC template',
      source: 'e2e-apps/github-issues/src/pages/issue-398/index.vue',
      output: 'e2e-apps/github-issues/dist/pages/issue-398/index.wxml',
      totalMs: 4_000,
      profile: {
        dirtyCount: 1,
        pendingCount: 81,
        emittedCount: 81,
      },
    },
  ],
}

const wevuRuntimeResult: ProjectResult = {
  id: 'e2e-apps/wevu-runtime-e2e',
  kind: 'e2e-apps',
  platform: 'weapp',
  source: 'e2e-apps/wevu-runtime-e2e',
  scenarios: [
    {
      id: 'native-script',
      label: 'native script',
      source: 'e2e-apps/wevu-runtime-e2e/src/pages/composition-api/index.ts',
      output: 'e2e-apps/wevu-runtime-e2e/dist/pages/composition-api/index.js',
      totalMs: 8_707,
      profile: {
        dirtyCount: 1,
        pendingCount: 23,
        emittedCount: 23,
      },
      impact: [
        { path: 'layouts/admin/index.wxss', status: 'modified' },
        { path: 'layouts/default/index.wxss', status: 'modified' },
        { path: 'pages/class-style/index.json', status: 'modified' },
        { path: 'pages/composition-api/index.js', status: 'modified' },
        { path: 'pages/composition-api/index.wxml', status: 'modified' },
      ],
    },
  ],
}

async function fsMkdtemp(prefix: string) {
  return await mkdtemp(path.join(os.tmpdir(), prefix))
}

describe('workspace HMR changed-file selection', () => {
  it('sorts top slow HMR scenarios for reports', () => {
    const results: ProjectResult[] = [
      {
        ...templateResult,
        id: 'apps/fast',
        scenarios: [
          {
            ...templateResult.scenarios[0],
            id: 'fast-template',
            totalMs: 120,
            profile: {
              buildCoreMs: 100,
              pendingCount: 1,
              emittedCount: 1,
            },
          },
        ],
      },
      {
        ...githubIssuesResult,
        id: 'apps/slow',
        startupMs: 2_000,
        scenarios: [
          {
            ...githubIssuesResult.scenarios[0],
            id: 'slow-template',
            totalMs: 800,
            profile: {
              transformMs: 600,
              pendingCount: 2,
              emittedCount: 2,
            },
          },
        ],
      },
    ]

    expect(collectWorkspaceHmrTopSlowScenarios(results, 1)).toMatchObject([
      {
        project: 'apps/slow',
        startupMs: 2_000,
        topPhase: 'transform',
        topPhaseMs: 600,
        scenario: {
          id: 'slow-template',
        },
      },
    ])
  })

  it('skips component barrel scripts without sidecar component assets', async () => {
    expect(isAuditableScriptEntry('/project/src', '/project/src/components/index.ts')).toBe(false)
    expect(isAuditableScriptEntry('/project/src', '/project/src/pages/index/index.ts')).toBe(true)

    const root = await fsMkdtemp('workspace-hmr-entry-')
    try {
      const componentDir = path.join(root, 'src/components/probe-card')
      await mkdir(componentDir, { recursive: true })
      await writeFile(path.join(componentDir, 'index.ts'), 'Component({})\n', 'utf8')
      await writeFile(path.join(componentDir, 'index.wxml'), '<view />\n', 'utf8')

      expect(isAuditableScriptEntry(path.join(root, 'src'), path.join(componentDir, 'index.ts'))).toBe(true)
    }
    finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('parses workspace HMR scope values', () => {
    expect(readWorkspaceHmrScope(undefined)).toBe('workspace')
    expect(readWorkspaceHmrScope('apps,e2e-apps')).toBe('apps,e2e-apps')
    expect(readWorkspaceHmrScope('apps')).toBe('apps')
    expect(readWorkspaceHmrScope('e2e-apps')).toBe('e2e-apps')
    expect(readWorkspaceHmrScope('templates')).toBe('templates')
    expect(readWorkspaceHmrScope('workspace')).toBe('workspace')
    expect(() => readWorkspaceHmrScope('apps,templates')).toThrow('Invalid WORKSPACE_HMR_SCOPE')
  })

  it('parses workspace HMR write mode values', () => {
    expect(readWorkspaceHmrWriteMode(undefined)).toBe('write')
    expect(readWorkspaceHmrWriteMode('write')).toBe('write')
    expect(readWorkspaceHmrWriteMode('rename')).toBe('rename')
    expect(() => readWorkspaceHmrWriteMode('atomic')).toThrow('Invalid WORKSPACE_HMR_WRITE_MODE')
  })

  it('parses workspace HMR polling mode values', () => {
    expect(readWorkspaceHmrPollingMode(undefined)).toBe('native')
    expect(readWorkspaceHmrPollingMode('0')).toBe('native')
    expect(readWorkspaceHmrPollingMode('false')).toBe('native')
    expect(readWorkspaceHmrPollingMode('1')).toBe('polling')
    expect(readWorkspaceHmrPollingMode('true')).toBe('polling')
    expect(() => readWorkspaceHmrPollingMode('yes')).toThrow('Invalid WORKSPACE_HMR_USE_POLLING')
  })

  it('selects changed projects only from the requested apps and e2e-apps scope', () => {
    expect([...resolveChangedProjectIds([
      'apps/hmr-lab/src/pages/index/index.vue',
      'e2e-apps/base/src/pages/index/index.vue',
      'templates/weapp-vite-template/src/pages/index/index.ts',
    ], 'apps,e2e-apps')]).toEqual([
      'apps/hmr-lab',
      'e2e-apps/base',
    ])
  })

  it('selects changed projects from apps, templates, and e2e-apps in workspace scope', () => {
    expect([...resolveChangedProjectIds([
      'apps/hmr-lab/src/pages/index/index.vue',
      'e2e-apps/base/src/pages/index/index.vue',
      'templates/weapp-vite-template/src/pages/index/index.ts',
    ], 'workspace')]).toEqual([
      'apps/hmr-lab',
      'e2e-apps/base',
      'templates/weapp-vite-template',
    ])
  })

  it('ignores release-only project metadata changes for changed-project audits', () => {
    expect([...resolveChangedProjectIds([
      '.changeset/fair-wevu-vendors-hmr.md',
      'apps/wevu-comprehensive-demo/CHANGELOG.md',
      'apps/wevu-comprehensive-demo/package.json',
      'templates/weapp-vite-wevu-tailwindcss-tdesign-retail-template/CHANGELOG.md',
      'templates/weapp-vite-wevu-tailwindcss-tdesign-retail-template/package.json',
    ], 'workspace')]).toEqual([])
  })

  it('ignores Web-only project entries for mini-program HMR audits', () => {
    const changedFiles = [
      'e2e-apps/base/index.html',
      'e2e-apps/base/package.json',
      'templates/weapp-vite-template/index.html',
      'templates/weapp-vite-template/README.md',
    ]

    expect([...resolveChangedProjectIds(changedFiles, 'workspace')]).toEqual([])
    expect(shouldFallbackToSmokeForChangedFiles(changedFiles)).toBe(false)
  })

  it('distinguishes standalone mini-games from page HMR targets in mixed changes', () => {
    const gameChanges = [
      'apps/wevu-graphics-games/src/games/fleet.ts',
      'apps/wevu-graphics-games/public/fleet/assets/ports.png',
      'apps/wevu-graphics-games/vite.web.config.ts',
    ]
    expect([...resolveChangedProjectIds(gameChanges, 'workspace')]).toEqual([])
    expect(shouldFallbackToSmokeForChangedFiles(gameChanges)).toBe(false)
    expect([...resolveChangedProjectIds([
      ...gameChanges,
      'apps/wevu-vue-demo/src/pages/api-demos/graphics/index.vue',
    ], 'workspace')]).toEqual(['apps/wevu-vue-demo'])
    expect(shouldFallbackToSmokeForChangedFiles([...gameChanges, 'packages/weapp-vite/src/createContext.ts'])).toBe(true)
  })

  it('keeps mini-program sources and shared runtime changes relevant', () => {
    expect([...resolveChangedProjectIds([
      'e2e-apps/base/src/pages/index.ts',
      'templates/weapp-vite-template/src/pages/index.wxml',
    ], 'workspace')]).toEqual([
      'e2e-apps/base',
      'templates/weapp-vite-template',
    ])
    expect(shouldFallbackToSmokeForChangedFiles([
      'packages-runtime/web/src/plugin/index.ts',
    ])).toBe(true)
  })

  it('selects representative smoke projects from apps and e2e-apps scope', () => {
    expect([...selectWorkspaceHmrSmokeProjectIds([
      { id: 'apps/hmr-lab', kind: 'apps' },
      { id: 'apps/runtime-bench-vue', kind: 'apps' },
      { id: 'templates/weapp-vite-template', kind: 'templates' },
      { id: 'e2e-apps/base', kind: 'e2e-apps' },
      { id: 'e2e-apps/wevu-features', kind: 'e2e-apps' },
    ], 'apps,e2e-apps')]).toEqual([
      'apps/hmr-lab',
      'e2e-apps/base',
    ])
  })

  it('selects representative smoke projects from every workspace root', () => {
    expect([...selectWorkspaceHmrSmokeProjectIds([
      { id: 'apps/hmr-lab', kind: 'apps' },
      { id: 'apps/runtime-bench-vue', kind: 'apps' },
      { id: 'templates/weapp-vite-template', kind: 'templates' },
      { id: 'templates/weapp-vite-wevu-template', kind: 'templates' },
      { id: 'e2e-apps/base', kind: 'e2e-apps' },
      { id: 'e2e-apps/wevu-features', kind: 'e2e-apps' },
    ], 'workspace')]).toEqual([
      'apps/hmr-lab',
      'templates/weapp-vite-template',
      'e2e-apps/base',
    ])
  })

  it('adds the component library to style graph changes while respecting discovery and existing targets', () => {
    const base = { id: 'e2e-apps/base' }
    const library = { id: 'e2e-apps/uview-plus-compat' }
    const projects = [base, library]
    const changes = ['packages/weapp-vite/src/plugins/css/styleOwnership.ts']
    expect(includeWorkspaceHmrStyleRegression([base], projects, changes)).toEqual(projects)
    expect(includeWorkspaceHmrStyleRegression(projects, projects, changes)).toEqual(projects)
    expect(includeWorkspaceHmrStyleRegression([base], [base], changes)).toEqual([base])
    expect(includeWorkspaceHmrStyleRegression([base], projects, ['packages/weapp-vite/src/plugins/css/styleOwnership.test.ts'])).toEqual([base])
    expect(includeWorkspaceHmrStyleRegression([base], projects, ['packages/weapp-vite/src/plugins/css.ts'])).toEqual(projects)
    expect(includeWorkspaceHmrStyleRegression([base], projects, ['packages/weapp-vite/src/plugins/tailwindcss/vueStyle.ts'])).toEqual(projects)
  })

  it('skips smoke fallback for test-only changes without runnable project impact', () => {
    expect(shouldFallbackToSmokeForChangedFiles([
      'packages/weapp-vite/test/tabbar-appbar.test.ts',
      'packages/weapp-vite/src/runtime/buildPlugin/pluginDemo.test.ts',
    ])).toBe(false)
  })

  it('keeps smoke fallback for global runtime and dependency changes', () => {
    expect(shouldFallbackToSmokeForChangedFiles(['packages/weapp-vite/src/createContext.ts'])).toBe(true)
    expect(shouldFallbackToSmokeForChangedFiles(['pnpm-lock.yaml'])).toBe(true)
  })

  it('keeps smoke fallback when changed files cannot be resolved', () => {
    expect(shouldFallbackToSmokeForChangedFiles([])).toBe(true)
  })

  it('uses explicit github-issues baseline counts for changed-project audits', () => {
    const baseline = createWorkspaceHmrBaseline([templateResult], {
      generatedAt: '2026-04-29T00:00:00.000Z',
      mode: 'templates-baseline',
      thresholds: {
        maxPendingCount: 16,
        maxEmittedCount: 16,
        maxPendingDelta: 8,
        maxEmittedDelta: 8,
      },
    })
    baseline.projects[githubIssuesResult.id] = {
      scenarios: {
        'vue-template': {
          pendingCount: 81,
          emittedCount: 81,
        },
      },
    }

    expect(evaluateWorkspaceHmrThresholds([githubIssuesResult], { baseline }).issues).toHaveLength(0)
  })

  it('uses explicit wevu runtime baselines for changed-project timing budgets', () => {
    const baseline = createWorkspaceHmrBaseline([templateResult], {
      generatedAt: '2026-06-13T00:00:00.000Z',
      mode: 'templates-baseline',
      thresholds: {
        maxScenarioMs: 1_000,
        maxScenarioP95Ms: 1_000,
        maxRegressionMs: 12_000,
        maxRegressionRatio: 4,
        maxPendingCount: 16,
        maxEmittedCount: 16,
        maxPendingDelta: 8,
        maxEmittedDelta: 8,
      },
    })
    baseline.projects[wevuRuntimeResult.id] = {
      thresholds: {
        maxPendingCount: 24,
        maxEmittedCount: 24,
        maxScenarioMs: 12_000,
      },
      scenarios: {
        'native-script': {
          totalMs: 1_155,
          dirtyCount: 1,
          pendingCount: 23,
          emittedCount: 23,
          impactFiles: 5,
        },
      },
    }

    expect(evaluateWorkspaceHmrThresholds([wevuRuntimeResult], { baseline }).issues).toHaveLength(0)
  })
})
