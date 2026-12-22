import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export function assertReleaseRecoveryInputs(env) {
  const source = env.REPO_RELEASE_RECOVERY_SOURCE_SHA?.trim() ?? ''
  const acknowledgement = env.REPO_RELEASE_ACKNOWLEDGE_HOOKS?.trim() ?? ''
  const nativeRunId = env.REPO_RELEASE_NATIVE_RUN_ID
  const mode = env.REPO_RELEASE_MODE?.trim() || 'auto'

  if (source && (!/^[a-f0-9]{40}$/.test(source) || !['publish', 'publish-unpublished'].includes(mode))) {
    throw new Error('Source recovery requires a full lowercase commit SHA and a publish mode')
  }
  if (nativeRunId && (
    !/^[1-9]\d*$/.test(nativeRunId)
    || !Number.isSafeInteger(Number(nativeRunId))
    || !source
    || mode !== 'publish'
    || env.GITHUB_EVENT_NAME !== 'workflow_dispatch'
    || env.GITHUB_REF !== 'refs/heads/main'
    || env.GITHUB_REPOSITORY !== 'weapp-vite/weapp-vite'
  )) {
    throw new Error('Native artifact recovery requires a run ID and explicit publish source on main')
  }
  if (acknowledgement && (!source || acknowledgement !== 'release:vscode-marketplace')) {
    throw new Error('Only the verified Marketplace hook can be acknowledged during source recovery')
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assertReleaseRecoveryInputs(process.env)
}
