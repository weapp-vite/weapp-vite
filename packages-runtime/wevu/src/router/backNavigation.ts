import type { RouterHistoryAdapter } from './history'
import type { BackNavigationContext } from './navigationContext'
import type { NavigationRunResult } from './navigationResult'
import type {
  RouteLocationNormalizedLoaded,
  RouteLocationRaw,
} from './types'
import { getCurrentMiniProgramPages } from '../runtime/platform'
import { createNavigationFailure, runNavigationGuards } from './navigationCore'
import { createNavigationRunResult } from './navigationResult'
import { NavigationFailureType } from './types'

export function resolveBackNavigationTarget(
  delta: number,
  from: RouteLocationNormalizedLoaded,
  resolveWithCodec: (to: RouteLocationRaw, currentPath: string) => RouteLocationNormalizedLoaded,
  readLocation: RouterHistoryAdapter['readLocation'],
): RouteLocationNormalizedLoaded | undefined {
  const pages = getCurrentMiniProgramPages()
  const targetPage = pages[pages.length - 1 - delta]
  if (!targetPage) {
    return undefined
  }
  const target = readLocation(targetPage)
  return resolveWithCodec(target.fullPath, from.path)
}

export async function runBackNavigationGuards(
  context: BackNavigationContext,
  options: {
    target?: RouteLocationNormalizedLoaded
    from: RouteLocationNormalizedLoaded
    /**
     * 是否执行当前活跃页面/组件的 `onBeforeRouteLeave` 守卫。
     *
     * - 程序化返回（`router.back()` / `router.go(-n)`）：为 `true`，可在原生返回前拦截取消；
     * - 宿主被动路由同步（微信原生返回按钮 / 系统手势返回后触发）：必须为 `false`，避免对已发生的原生返回作出可取消误判。
     */
    includeComponentLeaveGuards?: boolean
    /** 导航是否已被更新的并发导航抢占失效。 */
    isStale?: () => boolean
  },
): Promise<NavigationRunResult> {
  const { target, from, includeComponentLeaveGuards = true, isStale } = options
  const {
    nativeRouter,
    componentGuards,
    beforeEachGuards,
    beforeResolveGuards,
    resolveWithCodec,
    readGuardTarget,
  } = context
  const guardContext = {
    mode: 'back' as const,
    to: target && readGuardTarget(target),
    from: readGuardTarget(from),
    nativeRouter,
  }

  const guardStages = includeComponentLeaveGuards
    ? [componentGuards.getLeaveGuards(), beforeEachGuards, beforeResolveGuards]
    : [beforeEachGuards, beforeResolveGuards]

  for (const guards of guardStages) {
    if (guards.size === 0) {
      continue
    }
    const guardResult = await runNavigationGuards(guards, guardContext, resolveWithCodec, isStale)
    if (guardResult.status === 'failure') {
      return createNavigationRunResult('back', from, target, guardResult.failure)
    }
    if (guardResult.status === 'redirect') {
      return createNavigationRunResult(
        'back',
        from,
        target,
        createNavigationFailure(
          NavigationFailureType.aborted,
          target,
          from,
          'Redirect is not supported in back navigation guards',
        ),
      )
    }
  }

  return createNavigationRunResult('back', from, target)
}
