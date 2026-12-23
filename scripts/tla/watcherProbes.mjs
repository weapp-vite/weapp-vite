import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { register, tsImport } from 'tsx/esm/api'

function barrier(label) {
  const entered = Promise.withResolvers()
  const resume = Promise.withResolvers()
  let calls = 0
  return {
    get calls() { return calls },
    hold() {
      calls++
      entered.resolve()
      return resume.promise
    },
    get entered() {
      // 仅用于报告生产回调缺失；屏障始终由回调自身推进。
      const timer = setTimeout(() => entered.reject(new Error(`未进入 ${label}`)), 5000)
      return entered.promise.finally(() => clearTimeout(timer))
    },
    release: resume.resolve,
  }
}

/** 独立 tsImport 各有命名空间；三个入口必须共享 controllerClose 的注册表和关闭记录。 */
async function createService(webService) {
  const { createRuntimeState } = await tsImport('../../packages/weapp-vite/src/runtime/runtimeState.ts', import.meta.url)
  const scope = register({ namespace: 'tla-watchers' })
  try {
    const plugin = await scope.import('../../packages/weapp-vite/src/runtime/watcherPlugin.ts', import.meta.url)
    const controllers = await scope.import('../../packages/weapp-vite/src/runtime/watcher/controllerClose.ts', import.meta.url)
    const { createDevWatcherSession } = await scope.import('../../packages/weapp-vite/src/runtime/buildPlugin/devWatcherSession.ts', import.meta.url)
    const context = { runtimeState: createRuntimeState(), webService }
    plugin.createWatcherServicePlugin(context)
    return { service: context.watcherService, plugin, controllers, createDevWatcherSession }
  }
  finally {
    await scope.unregister()
  }
}

export async function watcherService(machine) {
  const web = barrier('webService.close')
  const stopping = barrier('controller.close')
  const sidecar = barrier('sidecar.close')
  const late = barrier('lateController.close')
  const { service, plugin, controllers } = await createService({ close: web.hold })
  const lease = plugin.retainWatcherService(service)
  const external = plugin.retainWatcherService(service)
  let state = machine.step(machine.initial, 'retainExternalLease', [])
  let deferredCleanups = 0
  let controllerCleanups = 0
  let drainCleanups = 0
  plugin.deferWatcherResourceCleanup(service, () => {
    deferredCleanups++
  })
  plugin.onWatcherServiceDrained(service, () => {
    drainCleanups++
  })
  const controller = {
    async close() {
      await stopping.hold()
      await lease.releaseResources()
    },
  }
  controllers.bindWatcherServiceController(service, controller, () => {
    controllerCleanups++
  })
  service.setRollupWatcher(controller)
  service.sidecarWatcherMap.set('shared', { close: sidecar.hold })
  const local = controllers.closeWatcherControllerResources(service, controller)
  try {
    await stopping.entered
    state = machine.step(state, 'startControllerResourceClose', [])
    const drain = service.closeAll()
    state = machine.step(state, 'callCloseAll', [])
    let publicPending = true
    const closing = controller.close().then(() => {
      publicPending = false
    })
    state = machine.step(state, 'callPublicControllerClose', [])
    assert.equal(service.closeAll(), drain)
    assert.equal(web.calls, state.webCloseCalls)
    assert.equal(stopping.calls, state.controllerCloseCalls)
    assert.equal(sidecar.calls, state.sidecarCloseCalls, '控制器尚未释放，sidecar 提前关闭')
    service.setRollupWatcher({ close: late.hold })
    state = machine.step(state, 'registerLateControllerDuringDrain', [])
    web.release()
    state = machine.step(state, 'finishWebClose', [])
    stopping.release()
    await local
    state = machine.step(state, 'finishControllerClose', [])
    assert.equal(controllerCleanups, state.controllerCleanupCalls)
    assert.equal(deferredCleanups, state.deferredCleanupCalls, '外部租约仍持有共享资源')
    await sidecar.entered
    state = machine.step(state, 'startWaitingSidecarClose', [])
    assert.equal(sidecar.calls, state.sidecarCloseCalls)
    assert.equal(late.calls, state.lateControllerCloseCalls)
    let externalPending = true
    const released = external().then(() => {
      externalPending = false
    })
    state = machine.step(state, 'releaseExternalLease', [])
    await external.releaseResources()
    assert.equal(deferredCleanups, state.deferredCleanupCalls)
    sidecar.release()
    state = machine.step(state, 'finishSidecarClose', [])
    await late.entered
    state = machine.step(state, 'drainLateController', [])
    assert.equal(late.calls, state.lateControllerCloseCalls)
    assert.equal(drainCleanups, state.drainCleanupCalls)
    assert.equal(publicPending, state.publicWaiterPending, '公共关闭漏等迟到控制器')
    assert.equal(externalPending, state.publicWaiterPending, '外部租约漏等完整排空')
    late.release()
    await Promise.all([closing, released, drain])
    state = machine.step(state, 'finishLateControllerClose', [])
    state = machine.step(state, 'finishDrain', [])
    assert.equal(publicPending, state.publicWaiterPending)
    assert.equal(externalPending, state.publicWaiterPending)
    assert.equal(drainCleanups, state.drainCleanupCalls)
    assert.equal(deferredCleanups, state.deferredCleanupCalls)
    assert.equal(controllerCleanups, state.controllerCleanupCalls)
    assert.equal(web.calls, state.webCloseCalls)
    assert.equal(sidecar.calls, state.sidecarCloseCalls)
    assert.equal(stopping.calls, state.controllerCloseCalls)
    assert.equal(late.calls, state.lateControllerCloseCalls)
    assert.equal(service.rollupWatcherMap.size, 0)
    assert.equal(service.sidecarWatcherMap.size, 0)
  }
  finally {
    for (const gate of [web, stopping, sidecar, late]) {
      gate.release()
    }
    await Promise.allSettled([local, external(), service.closeAll()])
  }
}

/** 旧代离开 map 后才发起 drain；迟到的新代在原重启上下文中释放租约。 */
export async function watcherServiceSession(machine) {
  const { createDevBuildWatcher } = await tsImport('../../packages/weapp-vite/src/runtime/buildPlugin/devBuildWatcher.ts', import.meta.url)
  const { service, plugin, controllers, createDevWatcherSession } = await createService()
  const session = createDevWatcherSession(service)
  const lease = plugin.retainWatcherService(service)
  const handoff = barrier('restart')
  const resources = barrier('lease.releaseResources')
  const sidecar = barrier('session sidecar.close')
  plugin.deferWatcherResourceCleanup(service, resources.hold)
  service.sidecarWatcherMap.set('shared', { close: sidecar.hold })
  const first = createDevBuildWatcher().watcher
  const second = createDevBuildWatcher().watcher
  let firstStops = 0
  let secondStops = 0
  first.on('close', () => {
    firstStops++
  })
  second.on('close', () => {
    secondStops++
    return lease.releaseResources()
  })
  await session.own(first)
  service.setRollupWatcher(first)
  const restarting = session.restart(async () => {
    const retiring = session.stopGeneration(first)
    service.rollupWatcherMap.delete('/')
    await retiring
    await handoff.hold()
    await session.own(second)
  })
  try {
    let state = machine.step(machine.initial, 'startConfigRestart', [])
    await handoff.entered
    state = machine.step(state, 'finishGen1Stop', [])
    state = machine.step(state, 'enterRestartAwaitingNew', [])
    assert.equal(firstStops, state.gen1StopCalls)
    assert.equal(service.getRollupWatcher() === first, state.serviceMapHasGen1)
    assert.equal(controllers.getRegisteredWatcherServiceControllers(service).length, Number(state.sessionRegistered))
    let drained = false
    const draining = service.closeAll().then(() => {
      drained = true
    })
    state = machine.step(state, 'startServiceDrain', [])
    assert.equal(session.isClosing, state.sessionClosed, '空代际 map 漏掉会话控制器')
    assert.equal(sidecar.calls, state.sidecarCloseCalls)
    handoff.release()
    await resources.entered
    state = machine.step(state, 'completeRestartOwnGen2', [])
    assert.equal(secondStops, state.gen2StopCalls)
    assert.equal(resources.calls, state.leaseReleaseCalls)
    assert.equal(sidecar.calls, state.sidecarCloseCalls, '迟到代的租约尚未释放')
    assert.equal(drained, state.serviceDrain === 'settled')
    resources.release()
    await restarting
    state = machine.step(state, 'finishLeaseResourceRelease', [])
    state = machine.step(state, 'finishGen2Stop', [])
    await sidecar.entered
    state = machine.step(state, 'finishSessionControllerClose', [])
    state = machine.step(state, 'startWaitingSidecarClose', [])
    assert.equal(controllers.getRegisteredWatcherServiceControllers(service).length, Number(state.sessionRegistered))
    assert.equal(sidecar.calls, state.sidecarCloseCalls)
    assert.equal(drained, state.serviceDrain === 'settled')
    sidecar.release()
    await draining
    state = machine.step(state, 'finishSidecarClose', [])
    state = machine.step(state, 'finishServiceDrain', [])
    assert.equal(drained, state.serviceDrain === 'settled')
    assert.equal(firstStops, state.gen1StopCalls)
    assert.equal(secondStops, state.gen2StopCalls)
    assert.equal(resources.calls, state.leaseReleaseCalls)
    assert.equal(sidecar.calls, state.sidecarCloseCalls)
  }
  finally {
    handoff.release()
    resources.release()
    sidecar.release()
    await Promise.allSettled([restarting, session.close(), lease.releaseResources(), service.closeAll()])
  }
}

export async function devWatcherSession(machine) {
  const { createDevWatcherSession } = await tsImport('../../packages/weapp-vite/src/runtime/buildPlugin/devWatcherSession.ts', import.meta.url)
  const { createDevBuildWatcher } = await tsImport('../../packages/weapp-vite/src/runtime/buildPlugin/devBuildWatcher.ts', import.meta.url)
  for (const [failedStop, replace] of [[false, false], [false, true], [true, false], [true, true]]) {
    const session = createDevWatcherSession()
    const first = createDevBuildWatcher().watcher
    const second = createDevBuildWatcher().watcher
    const stopFailure = new Error('generation stop failed')
    const restartFailure = new Error('restart failed')
    let firstStops = 0
    let secondStops = 0
    let resourceStops = 0
    let cleanups = 0
    first.on('close', () => {
      firstStops++
      if (failedStop) {
        throw stopFailure
      }
    })
    second.on('close', () => {
      secondStops++
    })
    session.setCleanup(() => {
      cleanups++
    })
    await session.own(first)
    const release = await session.ownResource(async () => {
      resourceStops++
    })
    let state = machine.step(machine.initial, 'ownShortLivedResource', [])
    try {
      state = machine.step(state, 'stopFirstGeneration', [])
      const [stopped] = await Promise.allSettled([session.stopGeneration(first)])
      state = machine.step(state, 'finishGen1Stop', [failedStop])
      assert.equal(stopped.status === 'rejected', state.gen1StopFailed)
      if (stopped.status === 'rejected') {
        assert.equal(stopped.reason, stopFailure)
      }
      assert.equal(session.isClosing, state.sessionClosed)
      state = machine.step(state, 'enqueueRestart', [])
      await assert.rejects(session.restart(async () => {
        state = machine.step(state, 'startQueuedRestart', [])
        throw restartFailure
      }), error => error === restartFailure)
      state = machine.step(state, 'failRunningRestart', [])
      state = machine.step(state, 'enqueueRestart', [])
      await session.restart(async () => {
        state = machine.step(state, 'startQueuedRestart', [])
        if (replace) {
          await session.own(second)
          release()
          state = machine.step(state, 'releaseShortLivedResource', [])
        }
      })
      state = machine.step(state, replace ? 'finishRestartWithReplacement' : 'finishRestartWithoutReplacement', [])
      let started = false
      const queued = session.restart(async () => {
        started = true
      })
      state = machine.step(state, 'enqueueRestart', [])
      const closing = first.close()
      state = machine.step(state, 'callSessionClose', [])
      assert.equal(session.isClosing, state.sessionClosed)
      assert.equal(session.close(), closing)
      await queued
      state = machine.step(state, 'startQueuedRestart', [])
      assert.equal(started, state.restartState === 'running', '关闭后仍启动了排队的重启')
      const [result] = await Promise.allSettled([closing])
      state = machine.step(state, replace ? 'finishGen2Stop' : 'finishResourceStop', [])
      state = machine.step(state, 'finishSessionClose', [])
      assert.equal(firstStops, state.gen1StopCalls)
      assert.equal(secondStops, state.gen2StopCalls)
      assert.equal(resourceStops, state.resStopCalls)
      assert.equal(cleanups, state.cleanupCalls)
      const failures = result.status === 'fulfilled' ? [] : result.reason instanceof AggregateError ? result.reason.errors : [result.reason]
      assert.equal(failures.includes(stopFailure), state.closeReportedGenFailure, '后续重启抹除了旧代停止失败')
      assert.equal(failures.includes(restartFailure), state.closeReportedRestartFailure, '未按新代接管结果恢复重启失败')
      assert.equal(failures.length, Number(state.closeReportedGenFailure) + Number(state.closeReportedRestartFailure))
    }
    finally {
      await Promise.allSettled([session.close()])
    }
  }
}

export async function classicConfigWatcher(machine) {
  const { createClassicConfigWatcher } = await tsImport('../../packages/weapp-vite/src/runtime/buildPlugin/classicConfigWatcher.ts', import.meta.url)
  const { createNativeWatchBridge } = await tsImport('../../packages/weapp-vite/src/runtime/watch/nativeWatch.ts', import.meta.url)
  const directory = await mkdtemp(path.join(tmpdir(), 'tla-config-'))
  const file = path.join(directory, 'vite.config.ts')
  const versions = ['initial', 'first save', 'second save']
  try {
    for (const closeDuringLoad of [false, true]) {
      await writeFile(file, versions[0])
      const registration = barrier('native registration')
      const loading = barrier('reload.load')
      let registrationCloses = 0
      const { bridge, dispatch } = createNativeWatchBridge({
        createInputRegistration() {
          return {
            ready: registration.hold(),
            async close() {
              registrationCloses++
            },
          }
        },
      })
      const config = { inlineConfig: {}, configFileDependencies: [file] }
      const owner = createClassicConfigWatcher(config, assert.fail, () => bridge)
      let updating
      let reloading
      try {
        await owner.prepareDependencies()
        let state = machine.step(machine.initial, 'prepareForNativeHandoff', [])
        updating = owner.updateDependencies()
        await registration.entered
        state = machine.step(state, 'startNativeRegistration', [])
        assert.equal(registrationCloses, Number(state.registrationState === 'closed'))
        if (!closeDuringLoad) {
          await writeFile(file, versions[1])
          state = machine.step(state, 'saveConfigOnDisk', [])
          assert.equal(owner.hasPendingChanges, state.revision !== state.loadedRevision)
        }
        registration.release('registered')
        await updating
        state = machine.step(state, 'finishNativeRegistration', [])
        assert.equal(registrationCloses, Number(state.registrationState === 'closed'))
        assert.equal(owner.hasPendingChanges, state.revision !== state.loadedRevision, '启动窗口内的保存丢失')
        let notifications = 0
        if (closeDuringLoad) {
          owner.subscribe(() => {
            notifications++
          })
          state = machine.step(state, 'subscribeConfigChanges', [])
          await writeFile(file, versions[1])
          dispatch({ file, event: 'update' })
          state = machine.step(state, 'saveConfigOnDisk', [])
          assert.equal(notifications, state.notifyCount)
        }
        const loaded = []
        reloading = owner.reload(async () => {
          assert(loaded.length < 2, '两次保存后仍重复加载配置')
          loaded.push(await readFile(file, 'utf8'))
          await loading.hold()
        }, () => false)
        await loading.entered
        state = machine.step(state, 'startReload', [])
        const expected = [versions[state.reloadObservedRevision]]
        if (closeDuringLoad) {
          await owner.close()
          state = machine.step(state, 'callClose', [])
          state = machine.step(state, 'finishClose', [])
        }
        await writeFile(file, versions[2])
        dispatch({ file, event: 'update' })
        state = machine.step(state, 'saveConfigOnDisk', [])
        assert.equal(notifications, state.notifyCount)
        loading.release()
        await reloading
        state = machine.step(state, 'finishReloadLoad', [])
        if (state.reloadPhase === 'updatingDeps') {
          state = machine.step(state, 'finishReloadUpdateDeps', [])
          if (state.reloadPhase === 'loading') {
            expected.push(versions[state.reloadObservedRevision])
            state = machine.step(state, 'finishReloadLoad', [])
            state = machine.step(state, 'finishReloadUpdateDeps', [])
          }
        }
        assert.deepEqual(loaded, expected, '重载期间的保存未合并或关闭后仍在加载')
        assert.equal(owner.hasPendingChanges, state.revision !== state.loadedRevision)
        assert.equal(owner.isClosed, state.closed)
        if (!closeDuringLoad) {
          await owner.close()
          state = machine.step(state, 'callClose', [])
          state = machine.step(state, 'finishClose', [])
          assert.equal(owner.isClosed, state.closed)
        }
      }
      finally {
        registration.release('closed')
        loading.release()
        await Promise.allSettled([updating, reloading, owner.close()])
      }
    }
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
}
