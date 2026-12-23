import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { expression, readWorkflowFixture, systems } from '../workflowFixture.mjs'

const ROOT = path.resolve(import.meta.dirname, '../..')
const bunMatrix = expression('fromJSON(inputs.pr_context).ciToolchain.bun.matrix')
const nodeSelector = expression(`fromJSON(inputs.pr_context).isPr && 'lts' || 'lts-1'`)

it('normalizes Bun test globs for Windows test discovery', async () => {
  vi.doMock('node:path', () => ({
    default: { ...path, resolve: (...parts: string[]) => path.win32.resolve('C:/workspace', ...parts) },
  }))
  try {
    const { default: config } = await import('../../e2e/vitest.e2e.bun.config')
    expect(config.test?.include).toHaveLength(2)
    expect(config.test?.include?.every(pattern => !pattern.includes('\\'))).toBe(true)
    expect(config.test?.include?.map(pattern => pattern.split('/').at(-1))).toEqual(['cli.test.ts', 'ipc.test.ts'])
  }
  finally {
    vi.doUnmock('node:path')
  }
})

it('runs Bun CLI on all three systems against frozen workspace artifacts', async () => {
  const workflow = readWorkflowFixture('ci-e2e.yml')
  const job = workflow.jobs['bun-cli']
  expect(job.strategy.matrix).toEqual({
    'os': expression('fromJSON(inputs.pr_context).ciToolchain.matrices.os'),
    'bun-version': bunMatrix,
  })
  expect(job.needs).toEqual(['bun-build-diagnostic'])
  expect(job.if).toContain('needs.bun-build-diagnostic.result == \'success\'')
  const diagnostic = workflow.jobs['bun-build-diagnostic']
  expect(diagnostic.if).toContain('inputs.hmr-diagnostic == \'bun-cli\'')
  expect(diagnostic.strategy.matrix.include.map((row: { os: string }) => row.os)).toEqual(systems)
  expect(diagnostic.with.build_artifact_name).toBe(job.with.consume_build_artifact)
  expect(job).not.toHaveProperty('continue-on-error')
  expect(job.with.consume_build_artifact).toBe(`miniapp-${expression('matrix.os')}-node-${nodeSelector}-weapp-build`)
  expect(job.with).not.toHaveProperty('checkout_ref')
  expect(job.with.bun_version).toBe(expression('matrix.bun-version'))
  expect(job.with.main_command).toContain('pnpm e2e:bun')
  expect(job.with.artifact_name).toContain('fromJSON(inputs.pr_context).checkoutSha')
  expect(job.with.artifact_path).toContain('.tmp/bun-cli/**')
  const platform = readWorkflowFixture('reusable-miniapp-platform.yml')
  const standard = platform.jobs['bun-cli']
  // Bun CLI 在非 PR 与手动完整诊断中运行，PR 原生触发和刷新只保留最新支持线的验证。
  expect(standard.if).toBe(expression(`!cancelled() && (inputs.shared_build_artifact != '' || needs.build.result == 'success') && (!fromJSON(inputs.pr_context).isPr || (github.event_name == 'workflow_dispatch' && !contains(fromJSON('["pull_request","native_refresh"]'), fromJSON(inputs.pr_context).event)))`))
  expect(standard.needs).toEqual(['build'])
  expect(standard.strategy.matrix).toEqual({ 'bun-version': bunMatrix })
  expect(standard.with.consume_build_artifact).toContain('inputs.shared_build_artifact ||')
  expect(standard.with.main_command).toContain('pnpm e2e:bun')
  const platforms = workflow.jobs['miniapp-platform'].strategy.matrix.include
  expect(platforms).toBe(expression('fromJSON(inputs.pr_context).ciToolchain.matrices.miniapp'))
  const reusable = parse(await readFile(path.join(ROOT, '.github/workflows/reusable-node-command.yml'), 'utf8'))
  expect(reusable.on.workflow_call.inputs.bun_version.default).toBe('')
  const install = reusable.jobs.run.steps.find((step: { name?: string }) => step.name === 'Install Bun runtime')
  expect(install.if).toBe('inputs.bun_version != \'\'')
  expect(install.with['bun-version']).toBe(expression('inputs.bun_version'))
})
