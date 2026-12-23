<script setup lang="ts">
import { ref } from 'wevu'
import {
  createRouter,
  createScrollRestoration,
  isNavigationFailure,
  NavigationFailureType,
  onBeforeRouteLeave,
  onBeforeRouteUpdate,
  useRouter,
} from 'wevu/router'

const router = useRouter()

let probeGuardMode: 'off' | 'block-leave' | 'block-update' = 'off'
const componentGuardTrace: string[] = []
onBeforeRouteLeave((to, from) => {
  if (probeGuardMode === 'block-leave') {
    componentGuardTrace.push(`leave:${from.path}->${to.path}`)
    return false
  }
})
onBeforeRouteUpdate((to, from) => {
  if (probeGuardMode === 'block-update') {
    componentGuardTrace.push(`update:${from.fullPath}->${to.fullPath}`)
    return false
  }
})

const baseRoutesSummary = ref('pending')
const addRemoveSummary = ref('pending')
const clearSummary = ref('pending')
const optionsSummary = ref('pending')
const guardSummary = ref('pending')
const errorSummary = ref('pending')
const runSummary = ref('idle')
const baseCurrentPath = ref('pending')
const optionsCurrentPath = ref('pending')
const clearedRouteCount = ref<number | null>(null)

async function runE2E() {
  runSummary.value = 'running'

  const baseRoutePaths = router.getRoutes().map(item => item.path)
  baseRoutesSummary.value = baseRoutePaths.join(',')
  baseCurrentPath.value = baseRoutePaths.find(path => path === '/pages/router-dynamic/index') ?? 'missing'

  const removeParent = router.addRoute({
    name: 'router-dynamic-parent',
    path: '/router-dynamic/parent/:id',
    children: [
      {
        name: 'router-dynamic-child',
        path: 'child/:tab',
        alias: 'child-alias/:tab',
      },
    ],
  })

  const addedChild = router.hasRoute('router-dynamic-child')
  const childResolved = router.resolve({
    name: 'router-dynamic-child',
    params: {
      id: 5,
      tab: 'metrics',
    },
    query: {
      from: 'dynamic',
    },
  })

  removeParent()
  const removedChild = !router.hasRoute('router-dynamic-child')

  const removeStandalone = router.addRoute({
    name: 'router-dynamic-standalone',
    path: '/router-dynamic/standalone/:key',
  })
  const standaloneAdded = router.hasRoute('router-dynamic-standalone')
  removeStandalone()
  const standaloneRemoved = !router.hasRoute('router-dynamic-standalone')

  addRemoveSummary.value = `${addedChild ? 'added' : 'missing'}|${childResolved.fullPath}|${removedChild ? 'removed' : 'left'}|${standaloneAdded && standaloneRemoved ? 'stable' : 'unstable'}`

  const beforeClearCount = router.getRoutes().length
  router.clearRoutes()
  const afterClearCount = router.getRoutes().length
  clearedRouteCount.value = afterClearCount
  clearSummary.value = `${beforeClearCount}->${afterClearCount}`

  const optionsRoutePaths = (router.options.routes ?? []).map(item => item.path).join(',')
  optionsSummary.value = optionsRoutePaths
  optionsCurrentPath.value = (router.options.routes ?? []).find(item => item.path === '/pages/router-dynamic/index')?.path ?? 'missing'

  const offBeforeEach = router.beforeEach((to) => {
    if (to?.path === 'router-guard/block') {
      return false
    }
  })
  const offBeforeResolve = router.beforeResolve((to) => {
    if (to?.path === 'router-guard/error') {
      throw new Error('guard-fail-intentional')
    }
  })

  let afterEachCount = 0
  const offAfterEach = router.afterEach((_to, _from, failure) => {
    if (failure) {
      afterEachCount += 1
    }
  })

  const errorMessages: string[] = []
  const offOnError = router.onError((error) => {
    if (error instanceof Error) {
      errorMessages.push(error.message)
      return
    }
    errorMessages.push(String(error))
  })

  const blockFailure = await router.push('/router-guard/block')
  const errorFailure = await router.push('/router-guard/error')

  offBeforeEach()
  offBeforeResolve()
  offAfterEach()
  offOnError()

  const blockOk = isNavigationFailure(blockFailure, NavigationFailureType.aborted)
  const errorOk = isNavigationFailure(errorFailure, NavigationFailureType.aborted)
  guardSummary.value = `${blockOk ? 'block-ok' : 'block-bad'}|${errorOk ? 'error-ok' : 'error-bad'}|after=${afterEachCount}`
  errorSummary.value = errorMessages.join('|') || 'none'

  // 真实页面上下文验证 onBeforeRouteLeave / onBeforeRouteUpdate 程序化拦截
  componentGuardTrace.length = 0
  let componentLeaveOk = false
  let componentUpdateOk = false
  try {
    probeGuardMode = 'block-leave'
    const leaveFailure = await router.push('/pages/router-showcase/index')
    componentLeaveOk = isNavigationFailure(leaveFailure, NavigationFailureType.aborted)
      && componentGuardTrace.includes('leave:pages/router-dynamic/index->pages/router-showcase/index')

    probeGuardMode = 'block-update'
    const updateFailure = await router.push('/pages/router-dynamic/index?v5=1')
    componentUpdateOk = isNavigationFailure(updateFailure, NavigationFailureType.aborted)
      && componentGuardTrace.includes('update:/pages/router-dynamic/index->/pages/router-dynamic/index?v5=1')
  }
  finally {
    probeGuardMode = 'off'
  }

  // 验证 caseSensitive: false + routeParsers + warnUnmatched + createScrollRestoration 交叉行为
  const v5PushUrls: string[] = []
  const v5Router = createRouter({
    rejectOnError: false,
    caseSensitive: false,
    warnUnmatched: true,
    history: {
      syncWithNative: false,
      create: () => ({
        push(to) {
          v5PushUrls.push(to.fullPath)
        },
        replace(to) {
          v5PushUrls.push(to.fullPath)
        },
      }),
    },
    routes: [
      { name: 'v5Item', path: '/pages/V5Item/:id' },
    ],
    routeParsers: {
      v5Item: {
        params: {
          id: {
            required: true,
            get(value) {
              if (!value || !value.startsWith('i')) {
                throw new Error('bad-v5-id')
              }
              return Number(value.slice(1))
            },
            set: (id: number) => `i${id}`,
          },
        },
        query: {
          page: {
            get: value => Number(value?.slice(1)),
            set: (page: number) => `p${page}`,
            default: 1,
          },
          tag: {
            get: value => Number(value?.slice(1)),
            set: (tag: number) => `t${tag}`,
          },
        },
      },
    },
  })
  const v5Resolved = v5Router.resolve('/PAGES/v5item/i7?tag=t9')
  await v5Router.push({ name: 'v5Item', params: { id: 8 }, query: { tag: 3 } })
  let requiredErrorCaught = false
  try {
    v5Router.resolve('/pages/V5Item/bad')
  }
  catch (err) {
    requiredErrorCaught = err instanceof Error && err.message === 'bad-v5-id'
  }
  const v5Scroll = createScrollRestoration({ router: v5Router })
  const v5ScrollAutomatic = typeof v5Scroll.automatic === 'boolean'
  v5Scroll.dispose()

  const v5UpgradesOk = v5Router.options.caseSensitive === false
    && v5Router.options.warnUnmatched === true
    && v5Resolved.name === 'v5Item'
    && v5Resolved.path === 'pages/V5Item/i7'
    && v5Resolved.fullPath === '/pages/V5Item/i7?tag=t9'
    && v5Resolved.params.id === 7
    && v5Resolved.query.tag === 9
    && v5Resolved.query.page === 1
    && v5PushUrls[0] === '/pages/V5Item/i8?tag=t3'
    && v5Router.currentRoute.params.id === 8
    && v5Router.currentRoute.query.tag === 3
    && v5Router.currentRoute.query.page === 1
    && requiredErrorCaught
    && v5ScrollAutomatic

  const checks = {
    baseRoutesOk: baseRoutesSummary.value.includes('/pages/router-dynamic/index'),
    addRemoveOk: addRemoveSummary.value.includes('/router-dynamic/parent/5/child/metrics?from=dynamic')
      && addRemoveSummary.value.includes('added')
      && addRemoveSummary.value.includes('removed')
      && addRemoveSummary.value.includes('stable'),
    clearOk: clearSummary.value.endsWith('->0'),
    optionsOk: optionsSummary.value.includes('/pages/router-dynamic/index')
      && !optionsSummary.value.includes('router-dynamic-parent'),
    guardOk: guardSummary.value.includes('block-ok')
      && guardSummary.value.includes('error-ok')
      && guardSummary.value.includes('after=2'),
    errorOk: errorSummary.value.includes('guard-fail-intentional'),
    componentLeaveOk,
    componentUpdateOk,
    v5UpgradesOk,
  }

  const ok = Object.values(checks).every(Boolean)
  runSummary.value = ok ? 'ok' : 'fail'

  return {
    ok,
    checks,
    details: {
      baseRoutesSummary: baseRoutesSummary.value,
      addRemoveSummary: addRemoveSummary.value,
      clearSummary: clearSummary.value,
      optionsSummary: optionsSummary.value,
      guardSummary: guardSummary.value,
      errorSummary: errorSummary.value,
      runSummary: runSummary.value,
    },
  }
}

const _runE2E = runE2E
</script>

<template>
  <view class="router-dynamic-page">
    <view class="router-dynamic-page__title">
      wevu/router 能力展示 (dynamic + guards)
    </view>
    <view class="router-dynamic-page__subtitle">
      展示 add/remove/clear、options 快照、beforeEach/beforeResolve/afterEach/onError
    </view>

    <view id="router-dynamic-base" class="router-dynamic-page__line">
      base routes = {{ baseRoutesSummary }}
    </view>
    <view id="router-dynamic-add-remove" class="router-dynamic-page__line">
      add/remove summary = {{ addRemoveSummary }}
    </view>
    <view id="router-dynamic-clear" class="router-dynamic-page__line">
      clear summary = {{ clearSummary }}
    </view>
    <view id="router-dynamic-options" class="router-dynamic-page__line">
      options summary = {{ optionsSummary }}
    </view>
    <view id="router-dynamic-base-current" class="router-dynamic-page__line">
      base current path = {{ baseCurrentPath }}
    </view>
    <view id="router-dynamic-options-current" class="router-dynamic-page__line">
      options current path = {{ optionsCurrentPath }}
    </view>
    <view id="router-dynamic-cleared-count" class="router-dynamic-page__line">
      routes after clear = {{ clearedRouteCount === null ? 'pending' : clearedRouteCount }}
    </view>
    <view id="router-dynamic-guard" class="router-dynamic-page__line">
      guard summary = {{ guardSummary }}
    </view>
    <view id="router-dynamic-error" class="router-dynamic-page__line">
      error summary = {{ errorSummary }}
    </view>
    <view id="router-dynamic-run" class="router-dynamic-page__line">
      run summary = {{ runSummary }}
    </view>

    <view id="router-dynamic-run-e2e" class="router-dynamic-page__btn" @tap="runE2E">
      run router dynamic e2e
    </view>
  </view>
</template>

<style scoped>
.router-dynamic-page {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 24rpx;
  background: #f8fafc;
}

.router-dynamic-page__title {
  font-size: 32rpx;
  font-weight: 700;
  color: #0f172a;
}

.router-dynamic-page__subtitle {
  margin-top: 10rpx;
  font-size: 22rpx;
  color: #475569;
}

.router-dynamic-page__line {
  margin-top: 12rpx;
  font-size: 22rpx;
  color: #1e293b;
}

.router-dynamic-page__btn {
  min-height: 60rpx;
  padding: 0 20rpx;
  margin-top: 18rpx;
  font-size: 22rpx;
  line-height: 60rpx;
  color: #fff;
  background: #7c3aed;
  border-radius: 9999rpx;
}
</style>
