import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDomAcceptance } from '../utils/domAcceptance'
import {
  callRoutePageMethod,
  closeSharedMiniProgram,
  getSharedMiniProgram,
  PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT,
  prepareGithubIssuesBuild,
  relaunchPage,
  releaseSharedMiniProgram,
} from './github-issues.runtime.shared'
import { attachRuntimeErrorCollector } from './runtimeErrors'

const ROUTE = '/pages/issue-404/index'

describe('github-issues runtime wevu reactivity', { concurrent: false }, () => {
  beforeAll(async () => {
    await prepareGithubIssuesBuild()
  }, PREPARE_GITHUB_ISSUES_BUILD_TIMEOUT)

  afterAll(async () => {
    await closeSharedMiniProgram()
  })

  it('keeps stable computed consumers and nested effect cleanup correct in DevTools runtime', async (ctx) => {
    const dom = createDomAcceptance(ctx, 'e2e-apps/github-issues', [
      {
        id: 'initial',
        route: ROUTE,
        action: '检查初始响应式探针状态',
        nodes: [
          { selector: '#issue404-stable-computed', text: 'stable computed: false' },
          { selector: '#issue404-nested-effects', text: 'nested effects: parent 1, child 1' },
        ],
      },
      {
        id: 'stable-computed',
        route: ROUTE,
        action: '更新保持相同结果的 computed 输入',
        nodes: [
          { selector: '#issue404-stable-computed', text: 'stable computed: true' },
        ],
      },
      {
        id: 'cleanup-nested',
        route: ROUTE,
        action: '关闭分支并验证嵌套 effect 已清理',
        nodes: [
          { selector: '#issue404-nested-effects', text: 'nested effects: parent 2, child 1' },
        ],
      },
    ])
    const miniProgram = await getSharedMiniProgram(ctx)
    let collector: ReturnType<typeof attachRuntimeErrorCollector> | undefined

    try {
      const page = await relaunchPage(miniProgram, ROUTE, undefined, 45_000)
      if (!page) {
        throw new Error('Failed to launch wevu reactivity probe page')
      }
      collector = attachRuntimeErrorCollector(await getSharedMiniProgram(ctx))

      const initial = await callRoutePageMethod(miniProgram, ROUTE, '_runE2E')
      expect(initial.reactivity).toMatchObject({
        stableComputedValue: false,
        stableComputedConsumerRuns: 1,
        nestedEffectParentRuns: 1,
        nestedEffectChildRuns: 1,
      })
      await dom.check('initial', miniProgram, page)

      const stableMarker = collector.mark()
      const stable = await callRoutePageMethod(miniProgram, ROUTE, '_runE2E', 'stable-computed')
      expect(stable.reactivity).toMatchObject({
        stableComputedValue: true,
        stableComputedConsumerRuns: 2,
      })
      expect(collector.getSince(stableMarker)).toEqual([])
      await dom.check('stable-computed', miniProgram, page)

      const cleanupMarker = collector.mark()
      const cleanup = await callRoutePageMethod(miniProgram, ROUTE, '_runE2E', 'cleanup-nested')
      expect(cleanup.reactivity).toMatchObject({
        nestedEffectParentRuns: 2,
        nestedEffectChildRuns: 1,
      })
      expect(collector.getSince(cleanupMarker)).toEqual([])
      await dom.check('cleanup-nested', miniProgram, page)
    }
    finally {
      await releaseSharedMiniProgram(miniProgram)
    }
  })
})
