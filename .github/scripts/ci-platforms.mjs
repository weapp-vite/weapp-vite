/** 所有平台矩阵从同一份工具链策略派生，PR 检查不再拆成独立平台通道。 */
export function selectCiPlatforms(context) {
  const policy = structuredClone(context.ciToolchain)
  const macos = policy.runners.macos
  const systems = [policy.runners.ubuntu, policy.runners.windows, macos]
  const isPr = context.isPr
  const nodeVersion = isPr ? 'lts' : 'lts-1'
  const quality = systems.map((os) => {
    const platform = os === macos ? 'macos' : os === policy.runners.windows ? 'windows' : 'ubuntu'
    return {
      'os': os,
      'node-version': nodeVersion,
      'build_command': `pnpm build:ci${platform === 'ubuntu' ? '' : `:${platform}`}`,
      'lint_command': platform === 'ubuntu' ? 'pnpm lint' : isPr ? '' : platform === 'windows' ? 'pnpm lint:ci:windows' : 'pnpm lint',
      'run_types': platform === 'ubuntu' && isPr,
      'run_coverage': platform === 'ubuntu' || !isPr,
      'run_weapi_compat': platform === 'ubuntu',
    }
  })
  policy.matrices = {
    os: systems,
    quality,
    miniapp: systems.map(os => ({ 'platform': 'weapp', 'os': os, 'node-version': nodeVersion, 'build-command': os === macos ? 'pnpm build:pkgs:ci:macos' : os === policy.runners.windows ? 'pnpm build:pkgs:ci:windows' : 'pnpm build:pkgs:ci' })),
  }
  return { ...context, ciToolchain: policy }
}
