import type { BenchmarkTypeScriptProject } from './benchmarkCheckoutPreparation/typescript'

export interface BenchmarkCheckoutPreparationCommand {
  command: string
  args: string[]
}

/** prepare 会加载每个引用项目的 Vite 配置。只构建依赖，不预先构建被测项目本身。 */
export function createBenchmarkProjectDependenciesCommand(
  packageNames: string[],
  referencedProjects: readonly Pick<BenchmarkTypeScriptProject, 'root'>[],
): BenchmarkCheckoutPreparationCommand {
  return {
    command: 'pnpm',
    args: [
      '-r',
      '--filter',
      'weapp-vite...',
      ...Array.from(new Set(packageNames)).sort().flatMap(name => ['--filter', `${name}^...`]),
      ...referencedProjects.flatMap(({ root }) => ['--filter', `{${root}}^...`]),
      '--if-present',
      'build',
    ],
  }
}

/** 驱动独立准备公共工具包及源码 helper 传递引入的包，不构建被测目标。 */
export function createBenchmarkRunnerPreparationCommand(): BenchmarkCheckoutPreparationCommand {
  return {
    command: 'pnpm',
    args: [
      '-r',
      '--filter',
      '@weapp-core/shared...',
      '--filter',
      '@weapp-core/constants...',
      '--filter',
      '@weapp-core/logger...',
      '--filter',
      '@weapp-vite/devtools-runtime...',
      '--if-present',
      'build',
    ],
  }
}

export function createBenchmarkCheckoutPreparationCommands(): BenchmarkCheckoutPreparationCommand[] {
  return [
    {
      command: 'pnpm',
      args: ['--filter', '@weapp-core/api', 'catalog:sync'],
    },
    {
      command: 'pnpm',
      args: ['--filter', '@weapp-core/api', 'docs:sync'],
    },
  ]
}
