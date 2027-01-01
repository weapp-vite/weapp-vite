import type { NpmBuildOptions } from '../../../types'

/** 宿主接管输出时，回调仍接收最终路径；原生目录仅在内部映射到中间目录。 */
export interface PackageBuildOutput {
  directory: (outDir: string) => string
  bundle: (options: NpmBuildOptions, outDir: string) => Promise<void>
  /** 仅宿主内存输出实现该入口。键为相对于依赖输出目录的文件名。 */
  stagePackage?: (outDir: string, contents: ReadonlyMap<string, Uint8Array>) => void
  watchFile?: (fileName: string) => void
}

/** 等待递归依赖全部退出，失败不能让兄弟任务越过中间目录的生命周期。 */
export async function settlePackageBuilds(tasks: Promise<unknown>[]) {
  let failure: { error: unknown } | undefined
  await Promise.all(tasks.map(async (task) => {
    try {
      await task
    }
    catch (error) {
      failure ??= { error }
    }
  }))
  if (failure) {
    throw failure.error
  }
}
