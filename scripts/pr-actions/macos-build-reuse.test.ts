import { describe, expect, it } from 'vitest'
import { expression, readWorkflowFixture } from '../workflowFixture.mjs'

describe('PR macOS shared workspace build', () => {
  it('creates one frozen artifact for the selected macOS profiles and passes it to each caller', async () => {
    const worker = readWorkflowFixture('ci-pr-macos-worker.yml')
    const shared = worker.jobs['macos-shared-build']
    expect(shared.needs).toBe('plan')
    expect(shared.uses).toBe('./.github/workflows/reusable-node-command.yml')
    expect(shared.with).toMatchObject({
      pr_context: expression('needs.plan.outputs.pr_context'),
      runs_on: expression('fromJSON(needs.plan.outputs.pr_context).ciToolchain.runners.macos'),
      node_version: 'lts',
      build_artifact_name: 'macos-pr-shared-workspace-build',
      cache: 'pnpm',
      cache_dependency_path: '.tmp/macos-pr-pnpm-cache-key',
    })
    expect(shared.with.build_command).toContain('pnpm build:ci:macos')
    expect(shared.with.build_command).toContain('pnpm build:pkgs:ci:macos')
    expect(shared.with.build_command).toContain('pnpm exec turbo run build --filter=weapp-vite...')
    expect(shared.with.install_extra_args).toContain('--filter \'./packages/*...\'')
    expect(shared.with.install_extra_args).toContain('--filter \'./packages-runtime/*...\'')
    expect(shared.with.sparse_checkout).toContain('/packages/**')
    expect(shared.with.sparse_checkout).toContain('/skills/**')
    expect(shared.with.sparse_checkout).toContain('/mpcore/demos/**')
    expect(shared.with.sparse_checkout).toContain('/patches/**')
    expect(shared.with.sparse_checkout).toContain('!packages/**/test/**')

    for (const [jobName, workflow, profile] of [
      ['ci', 'validate-ci.yml', 'ci'],
      ['ci-e2e', 'validate-ci-e2e.yml', 'ci-e2e'],
      ['ci-vite-host-consumer', 'validate-ci-vite-host-consumer.yml', 'ci-vite-host-consumer'],
    ] as const) {
      const job = worker.jobs[jobName]
      expect([job.needs].flat()).toEqual(expect.arrayContaining(['plan', 'macos-shared-build']))
      expect(shared.if).toContain(`selections['${profile}']`)
      expect(job.with.shared_macos_build_artifact).toBe(
        expression(
          'needs.macos-shared-build.result == \'success\' && \'macos-pr-shared-workspace-build\' || \'\'',
        ),
      )
      const called = readWorkflowFixture(workflow)
      expect(called.on.workflow_call.inputs.shared_macos_build_artifact).toMatchObject({
        required: false,
        type: 'string',
        default: '',
      })
      expect(JSON.stringify(called.jobs)).toContain('inputs.shared_macos_build_artifact')
      if (profile === 'ci') {
        expect(called.jobs.build.with.shared_build_artifact).toContain(
          'matrix.os == fromJSON(inputs.pr_context).ciToolchain.runners.macos',
        )
      }
      if (profile === 'ci-e2e') {
        expect(called.jobs['e2e-workspace-build-macos'].with.build_command).toContain(
          'inputs.shared_macos_build_artifact == \'\'',
        )
        expect(called.jobs['e2e-workspace-build-macos'].with.consume_build_artifact).toBe(
          expression('inputs.shared_macos_build_artifact'),
        )
      }
    }
  })

  it('skips only duplicate package builds while keeping quality and miniapp checks behind the shared artifact', async () => {
    const quality = readWorkflowFixture('reusable-quality-platform.yml')
    expect(quality.jobs.build.if).toBeUndefined()
    expect(quality.jobs.build.with.build_command).toBe(
      expression('inputs.shared_build_artifact == \'\' && inputs.build_command || \'\''),
    )
    expect(quality.jobs.build.with.consume_build_artifact).toBe(
      expression('inputs.shared_build_artifact'),
    )
    for (const name of ['contracts', 'types', 'template-corpus', 'coverage']) {
      expect(quality.jobs[name].if).toContain(
        'inputs.shared_build_artifact != \'\' || needs.build.result == \'success\'',
      )
      expect(quality.jobs[name].with.consume_build_artifact).toContain(
        'inputs.shared_build_artifact',
      )
    }

    const miniapp = readWorkflowFixture('reusable-miniapp-platform.yml')
    expect(miniapp.jobs.build.if).toBeUndefined()
    expect(miniapp.jobs.build.with.consume_build_artifact).toBe(
      expression('inputs.shared_build_artifact'),
    )
    expect(miniapp.jobs.plan).toBeDefined()
    for (const name of [
      'simulator-browser',
      'ide-dom-headless',
      'ide-dom-acceptance-internal',
      'miniapp',
      'hmr',
      'bun-cli',
    ]) {
      expect(miniapp.jobs[name].with.consume_build_artifact, name).toContain(
        'inputs.shared_build_artifact',
      )
    }
    for (const name of ['ide-dom-headless', 'miniapp', 'aggregate']) {
      expect(miniapp.jobs[name].if, name).toContain(
        'inputs.shared_build_artifact != \'\' || needs.build.result == \'success\'',
      )
    }
  })

  it('retains consumer packaging and the independent native addon correctness workflow', async () => {
    const consumer = readWorkflowFixture('reusable-consumer-platform.yml')
    expect(consumer.jobs.prepare.with.build_command).toContain('inputs.shared_build_artifact ==')
    expect(consumer.jobs.prepare.with.consume_build_artifact).toBe(
      expression('inputs.shared_build_artifact'),
    )
    expect(consumer.jobs.prepare.with.main_command).toBe(
      'node scripts/consumerArtifacts/manifest.mjs pack .cache/node-support-tarballs',
    )
    for (const name of ['contracts', 'dependency-compatibility']) {
      expect(consumer.jobs[name].with.consume_build_artifact).toContain(
        'inputs.shared_build_artifact',
      )
    }

    const worker = readWorkflowFixture('ci-pr-macos-worker.yml')
    expect(worker.jobs['native-addon-correctness'].needs).toBe('plan')
    expect(worker.jobs['native-addon-correctness'].with).not.toHaveProperty(
      'shared_macos_build_artifact',
    )
  })
})
