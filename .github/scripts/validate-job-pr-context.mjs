import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { projectPrContext } from './native-pr-context.mjs'
import { validateNativeContextShape } from './native-pr-identity.mjs'
import { isNativeValidationContext } from './native-pr-refresh.mjs'

/** 实际执行任务重新校验冻结身份，避免为纯 JSON 投影单独占用 runner。 */
export function assertFrozenJobContext(context, profile, name, checkout, env = process.env) {
  assert(context?.schemaVersion === 1 && context.repository === env.GITHUB_REPOSITORY, 'Frozen job repository mismatch')
  // 同一 run 的后续 attempt 复用首轮冻结上下文执行失败 job；不允许来自未来 attempt 的上下文。
  const execution = context.macosWorker ?? context
  const contextAttempt = Number(execution.runAttempt)
  const currentAttempt = Number(env.GITHUB_RUN_ATTEMPT)
  assert(String(execution.runId) === env.GITHUB_RUN_ID && Number.isSafeInteger(contextAttempt) && contextAttempt > 0
    && Number.isSafeInteger(currentAttempt) && currentAttempt >= contextAttempt, 'Frozen job run attempt mismatch')
  if (isNativeValidationContext(context)) {
    validateNativeContextShape(context)
    assert(context.preflightStatus === undefined || context.preflightStatus === 'READY', 'Frozen job preflight is not ready')
    assert.equal(execution.driverSha, env.GITHUB_SHA, 'Frozen job driver mismatch')
    if (context.macosWorker) {
      assert(context.platformLane === 'macos' && env.GITHUB_EVENT_NAME === 'workflow_dispatch'
        && env.GITHUB_WORKFLOW_REF === `${context.repository}/.github/workflows/ci-pr-macos-worker.yml@${env.GITHUB_REF}`, 'Frozen worker invocation mismatch')
    }
  }
  const projected = name === 'documentation'
    ? { ...context, shouldRun: isNativeValidationContext(context) && context.documentationOnly === true }
    : projectPrContext(context, profile, name)
  assert.equal(projected.shouldRun, true, 'Unselected frozen job cannot execute')
  assert.equal(checkout, projected.checkoutSha, 'Frozen job checkout mismatch')
  return projected
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { profiles } = JSON.parse(await readFile(new URL('../pr-checks.json', import.meta.url), 'utf8'))
  const name = process.env.PR_PROFILE
  const checkout = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  assertFrozenJobContext(JSON.parse(process.env.PR_FROZEN_CONTEXT), profiles[name], name, checkout)
}
