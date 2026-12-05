import type { GithubIssuesBuildCaseContext } from '../cases/types'
import type { GithubIssuesBuildGroup } from '../groups'
import { runBuild, runBuildWithSourcemap } from './builders/standard'
import { APP_ROOT, CLI_PATH, DIST_ROOT } from './constants'

/** 每个分组共用一次真实构建；sourcemap 组只保留一次独立构建。 */
export function createGithubIssuesBuildCaseContext(group: GithubIssuesBuildGroup): GithubIssuesBuildCaseContext {
  let sourcemapBuild: Promise<void> | undefined
  return {
    appRoot: APP_ROOT,
    cliPath: CLI_PATH,
    distRoot: DIST_ROOT,
    runStandardBuild: runBuild,
    ...(group === 'sourcemap'
      ? { runSourcemapBuild: () => sourcemapBuild ??= runBuildWithSourcemap() }
      : {}),
  }
}
