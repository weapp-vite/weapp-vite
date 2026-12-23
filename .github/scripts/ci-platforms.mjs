import assert from 'node:assert/strict'

export const MACOS_VM_LABEL_PREFIX = 'wv-macos-vm-'
export const MACOS_VM_MAIN_LABEL = `${MACOS_VM_LABEL_PREFIX}ci`
export const MACOS_PROFILES = ['ci', 'ci-e2e', 'ci-create-weapp-vite', 'ci-acceptance-http', 'ci-acceptance', 'ci-vite-host-consumer', 'ci-vscode-extension', 'native-addon-correctness']

/** 平台切片保持相同命令和版本；Intel 目标始终单独使用 hosted runner。 */
export function selectCiPlatforms(context, lane = 'all', runner = context.ciToolchain.runners.macos) {
  assert(['all', 'non-macos', 'macos'].includes(lane), 'Invalid platform lane')
  const policy = structuredClone(context.ciToolchain)
  const macos = policy.runners.macos
  const systems = [policy.runners.ubuntu, policy.runners.windows, macos]
  const selected = systems.filter(os => lane === 'all' || (lane === 'macos') === (os === macos))
  const isPr = context.isPr || context.event === 'merge_group'
  const manualFull = !isPr || !['pull_request', 'native_refresh', 'merge_group'].includes(context.event)
  const nodeVersion = isPr ? 'lts' : 'lts-1'
  const quality = systems.map((os) => {
    const platform = os === macos ? 'macos' : os === policy.runners.windows ? 'windows' : 'ubuntu'
    return {
      'os': os === macos ? runner : os,
      'node-version': nodeVersion,
      'build_command': `pnpm build:ci${platform === 'ubuntu' ? '' : `:${platform}`}`,
      'lint_command': platform === 'ubuntu' ? 'pnpm lint' : isPr ? '' : platform === 'windows' ? 'pnpm lint:ci:windows' : 'pnpm lint',
      'run_types': platform === 'ubuntu' && isPr,
      'run_coverage': platform === 'ubuntu' || !isPr,
      'run_weapi_compat': platform === 'ubuntu' && (manualFull || context.scopes?.weapiCompat !== false),
    }
  }).filter((_, index) => selected.includes(systems[index]))
  policy.matrices = {
    os: selected.map(os => os === macos ? runner : os),
    quality,
    miniapp: selected.map(os => ({ 'platform': 'weapp', 'os': os === macos ? runner : os, 'node-version': nodeVersion, 'build-command': os === macos ? 'pnpm build:pkgs:ci:macos' : os === policy.runners.windows ? 'pnpm build:pkgs:ci:windows' : 'pnpm build:pkgs:ci' })),
  }
  policy.nativeAddon.targets = policy.nativeAddon.targets.filter(target => lane === 'all' || (lane === 'macos') === (target.id === 'darwin-arm64')).map(target => ({ ...target, runner: target.id === 'darwin-arm64' ? runner : target.runner }))
  policy.runners.macos = runner
  return { ...context, platformLane: lane, ciToolchain: policy }
}
