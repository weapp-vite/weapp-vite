import type { RolldownOutput } from 'rolldown'
import type { StatefulHmrDevEngineUpdate } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/viteAdapter'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { dev } from 'rolldown/experimental'
import { DevRuntime } from 'rolldown/experimental/runtime'
import { compileVueFile, resolveVueSfcHmrSignatures } from 'wevu/compiler'
import { renameAtomicFile } from '../../../../../../e2e/utils/hmrAtomicRename'
import { createLogicalEntryModuleCode, createSidecarModuleCode } from '../../../../../../packages/weapp-vite/src/moduleGraph/logicalEntry'
import { createLogicalEntryId, createSidecarSourceSpecifier, parseSidecarModuleId, parseSidecarSourceRequest } from '../../../../../../packages/weapp-vite/src/moduleGraph/protocol'
import { isStatefulHmrBoundary } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/boundaries'
import { createStatefulHmrRolldownRuntimeSource } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/commonRuntime'
import { createStatefulHmrHostFormatPlugin } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/hostFormat'
import { toStableModuleId } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/initialModuleGraph'
import { createStatefulHmrSidecarModuleCode } from '../../../../../../packages/weapp-vite/src/runtime/statefulHmr/sidecarPlugin'
import { compileVueSharedRuntime } from '../compileVueSharedRuntime'
import { createHmrFixtureTrace } from './diagnostics'
import { createNativeWatchBaseline } from './watchBaseline'

interface VueHmrSequenceOptions {
  type: 'component' | 'page'
  modules?: Record<string, string>
  /** 仅客户端低层伴随测试显式提交模板资产；生产编译模板注册变化仍须回退 classic。 */
  templateAssetDelivery?: boolean
}

async function collectVueHmrSequence(repoRoot: string, source: string, updates: string[], options: VueHmrSequenceOptions) {
  const { type, modules = {}, templateAssetDelivery = false } = options
  const runtime = await compileVueSharedRuntime(repoRoot)
  const root = await realpath(await mkdtemp(path.join(tmpdir(), 'vue-client-companion-')))
  const sourceId = path.join(root, 'index.vue').replaceAll('\\', '/')
  const trace = createHmrFixtureTrace(root, type)
  const { record } = trace
  const baseline = createNativeWatchBaseline(root, record)
  const ownerId = createLogicalEntryId(sourceId, type)
  const compileOptions = { isPage: type === 'page', skipComponentTransform: type === 'component' }
  const delegatedEntries = new Set(type === 'component' ? [sourceId] : [])
  await writeFile(sourceId, source)
  await writeFile(baseline.seedPath, '0')
  const compiled = await compileVueFile(source, sourceId, compileOptions)
  let previousSource = source
  let previousCompiled = compiled
  let output: RolldownOutput | undefined
  let queryRuntime: DevRuntime | undefined
  let buildError: Error | undefined
  let nextUpdate: PromiseWithResolvers<StatefulHmrDevEngineUpdate> | undefined
  let sourceLoads = 0
  let phase: 'initializing' | 'baseline' | 'editing' | 'idle' = 'initializing'
  let targetChangeObserved = false
  const fail = (error: unknown) => {
    record('engine-failure', { phase, error: trace.error(error) })
    buildError ??= error instanceof Error ? error : new Error('Vue companion native engine failed', { cause: error })
    baseline.fail(buildError)
    nextUpdate?.reject(buildError)
  }
  const engine = await dev({
    cwd: root,
    input: ownerId,
    experimental: { devMode: { lazy: false, implement: createStatefulHmrRolldownRuntimeSource() } },
    plugins: [{
      name: 'real-vue-client-companion',
      buildStart() {
        this.addWatchFile(baseline.seedPath)
        record('buildStart:watch-seed')
      },
      watchChange(id, change) {
        record('watchChange', { file: trace.file(id), kind: change.event })
      },
      resolveId(id) {
        if (id in modules) {
          return id
        }
        if (id === ownerId || id === sourceId || parseSidecarModuleId(id) || parseSidecarSourceRequest(id)) {
          return id
        }
        if (id === 'wevu' || id.startsWith('virtual:weapp-vite/runtime')) {
          return path.join(root, 'vue-shared-runtime.js')
        }
      },
      async load(id) {
        if (id in modules) {
          return { code: modules[id]!, moduleType: 'ts' }
        }
        if (id === path.join(root, 'vue-shared-runtime.js')) {
          return runtime.code
        }
        if (id === ownerId) {
          // 脚本侧车只持有依赖身份；低层客户端伴随测试以独立模板边观察宿主资产提交。
          // 此边不进入生产页面图，也不声明 Vue 编译模板可以保留状态更新。
          return createLogicalEntryModuleCode({ sourceId, type }, type === 'page'
            ? [{ kind: 'script', sourceId }, ...(templateAssetDelivery ? [{ kind: 'template' as const, sourceId }] : [])]
            : [])
        }
        const sidecar = parseSidecarModuleId(id)
        if (sidecar) {
          return createSidecarModuleCode(sidecar.ownerId, sidecar.sourceId, sidecar.kind)
        }
        const request = parseSidecarSourceRequest(id)
        if (request) {
          this.addWatchFile(request.sourceId)
          return { code: createStatefulHmrSidecarModuleCode(id, await readFile(request.sourceId, 'utf8'))!, moduleSideEffects: 'no-treeshake' }
        }
        if (id === sourceId) {
          this.addWatchFile(sourceId)
          sourceLoads += 1
          record('source-load:start', { sourceLoads })
          const result = await compileVueFile(await readFile(sourceId, 'utf8'), sourceId, compileOptions)
          if (typeof result.script !== 'string') {
            throw new TypeError('Expected an executable Vue script')
          }
          record('source-load:end', { sourceLoads })
          return result.script
        }
      },
      transform(code, id) {
        if (isStatefulHmrBoundary(id, root, [sourceId], delegatedEntries)) {
          return `${code}\nimport.meta.hot.accept();`
        }
      },
    }, createStatefulHmrHostFormatPlugin()],
  }, { format: 'esm', entryFileNames: 'compiled-component.js' }, {
    // 连续等长修改与还原使用内容轮询，避免宿主文件事件合并导致漏报。
    watch: { skipWrite: true, watcher: { usePolling: true, pollInterval: 20, compareContentsForPolling: true } },
    onOutput(result) {
      record('onOutput', result instanceof Error ? { error: trace.error(result) } : { outputCount: result.output.length })
      if (result instanceof Error) {
        fail(result)
      }
      else {
        output = result
        const entry = result.output.find(item => item.type === 'chunk' && item.isEntry)
        const graphSource = entry?.type === 'chunk' ? /__rolldown_runtime__\.registerGraph\((\{[\s\S]*?\})\);/.exec(entry.code)?.[1] : undefined
        if (graphSource) {
          queryRuntime = new DevRuntime()
          queryRuntime.registerGraph(runInNewContext(`(${graphSource})`) as Parameters<DevRuntime['registerGraph']>[0])
        }
      }
    },
    async onHmrUpdates(result) {
      record('onHmrUpdates', result instanceof Error
        ? { phase, error: trace.error(result) }
        : {
            phase,
            changedFiles: result.changedFiles.slice(0, 8).map(trace.file),
            updateTypes: [result.update.type],
          })
      if (result instanceof Error) {
        fail(result)
        return
      }
      try {
        if (baseline.observe(result.changedFiles, [result.update.type])) {
          // 精确 seed-only Noop 可以晚到；它永远不能完成某次目标编辑。
          return
        }
        if (phase === 'initializing' && result.update.type === 'Noop') {
          record('onHmrUpdates:initial-no-client')
          return
        }
        const targetChange = result.changedFiles.some(file => path.resolve(root, file).replaceAll('\\', '/') === sourceId)
        if (targetChangeObserved && targetChange && result.update.type === 'Noop') {
          record('onHmrUpdates:duplicate-target-noop')
          return
        }
        assert(phase === 'editing' && nextUpdate, 'Unexpected native update outside an active Vue source edit')
        assert(targetChange, 'Vue target update must include the real edited source')
        assert.equal(result.update.type, 'Changed', 'Vue target edit requires a native change notification')
        if (result.update.type !== 'Changed' || !queryRuntime) {
          throw new Error('Missing native change graph')
        }
        // Windows 轮询可能在 renderPatch 尚未返回时再次报告同一目标的 Noop。
        // 只有本次编辑已收到 Changed 才能忽略重复通知，仍须等待真实补丁。
        targetChangeObserved = true
        queryRuntime.markStale(result.update.staleIds, result.update.gen)
        // 此夹具先生成补丁，再由 Node/browser 执行首包；预取全部图节点的工厂，传播仍由真实客户端决定。
        const query = queryRuntime.encodeHave(new Set(queryRuntime.nums.keys()), undefined, result.update.gen)
        const rendered = await engine.renderPatch(query)
        if (rendered.type !== 'Patch') {
          throw new Error(`Vue fixture requires a runnable payload: ${rendered.reason}`)
        }
        nextUpdate.resolve({ ...rendered, changedIds: result.update.changedIds, generation: result.update.gen, filename: `notification-${result.update.gen}.js` })
      }
      catch (error) {
        fail(error)
      }
    },
  })
  record('run:start')
  const running = engine.run()
  const patches: Array<Extract<StatefulHmrDevEngineUpdate, { type: 'Patch' }>> = []
  const templates: string[] = []
  let initialFiles: Array<[string, string]> = []
  try {
    // run 等待初次构建，不是 watcher 的整个存活期；它也不证明 polling 基线。
    await running
    record('run:observed')
    await engine.ensureCurrentBuildFinish()
    record('initialBuild:finished', { ...await engine.getBundleState() })
    if (buildError) {
      throw buildError
    }
    if (!output) {
      throw new Error('Missing DevEngine initial output')
    }
    initialFiles = output.output.filter(item => item.type === 'chunk').map(item => [item.fileName, item.code])
    phase = 'baseline'
    const initialSourceLoads = sourceLoads
    const initialOutput = output
    const initialGraphCode = engine.moduleGraph.getModuleInfo(sourceId)?.code
    await baseline.wait(engine)
    if (buildError) {
      throw buildError
    }
    assert.equal(sourceLoads, initialSourceLoads, 'Watch readiness must not recompile the target Vue source')
    assert.equal(output, initialOutput, 'Watch readiness must not emit another initial bundle')
    assert.equal(engine.moduleGraph.getModuleInfo(sourceId)?.code, initialGraphCode, 'Watch readiness must preserve the target module graph')
    assert.equal(await readFile(sourceId, 'utf8'), source, 'Watch readiness must not rewrite the target Vue source')
    phase = 'idle'
    for (const [index, updated] of updates.entries()) {
      if (buildError) {
        throw buildError
      }
      trace.setEditIndex(index)
      record('edit:start')
      // 与注册 owner 回归保持一致：原子替换源码，避免轮询读取截断后的半成品。
      const pendingSource = `${sourceId}.pending`
      await writeFile(pendingSource, updated)
      record('edit:staged')
      if (buildError) {
        throw buildError
      }
      const update = Promise.withResolvers<StatefulHmrDevEngineUpdate>()
      nextUpdate = update
      phase = 'editing'
      const timer = setTimeout(() => update.reject(new Error('Vue companion native HMR event timed out')), 10_000)
      try {
        const [patch] = await Promise.all([update.promise, renameAtomicFile(pendingSource, sourceId).then(() => record('edit:renamed'))])
        record('patch:observed', { type: patch.type })
        if (patch.type !== 'Patch') {
          throw new Error(`Expected Vue ${type} patch, received ${patch.type}`)
        }
        record('patch-compile:start')
        const currentCompiled = await compileVueFile(updated, sourceId, compileOptions)
        record('patch-compile:end')
        if (templateAssetDelivery) {
          const changedIds = patch.changedIds
          assert(Array.isArray(changedIds), 'Template asset companion requires changed module IDs')
          // 与正式适配器使用同一 cwd-relative runtime ID，保留查询参数中的模板边及 owner 身份。
          const changedModuleIds = changedIds.map(id => toStableModuleId(id, root))
          const changedModuleDiagnostics = JSON.stringify({ changedIds, changedModuleIds })
          const before = resolveVueSfcHmrSignatures(previousSource, sourceId).blockSignatures
          const after = resolveVueSfcHmrSignatures(updated, sourceId).blockSignatures
          assert(before && after, 'Template asset companion requires valid Vue block signatures')
          if (before.script === after.script && before.template !== after.template) {
            assert.equal(currentCompiled.script, previousCompiled.script, 'Template-only asset delivery must not invent an executable script change')
            const templateRequest = toStableModuleId(createSidecarSourceSpecifier(sourceId, sourceId, 'template'), root)
            assert(changedModuleIds.includes(templateRequest), `Template asset delivery must include its real template source request ${JSON.stringify(templateRequest)}; actual=${changedModuleDiagnostics}`)
          }
          if (before.script !== after.script) {
            assert.notEqual(currentCompiled.script, previousCompiled.script, 'Script delivery requires a changed executable module')
            assert(changedModuleIds.includes(toStableModuleId(sourceId, root)), `Script delivery must include its executing source module; actual=${changedModuleDiagnostics}`)
          }
        }
        patches.push(patch)
        templates.push(currentCompiled.template ?? '')
        record('patch:delivered')
        // 回调先于原生监听路径提交；下一次写文件必须等完整 coordinator 事务结束。
        record('patch:coordinator-start')
        await engine.ensureCurrentBuildFinish()
        record('patch:coordinator-end', { ...await engine.getBundleState() })
        targetChangeObserved = false
        if (buildError) {
          throw buildError
        }
        previousSource = updated
        previousCompiled = currentCompiled
      }
      finally {
        clearTimeout(timer)
        nextUpdate = undefined
        phase = 'idle'
      }
    }
  }
  catch (error) {
    trace.report(error)
    throw error
  }
  finally {
    record('engine-close:start')
    await engine.close()
    await running
    record('engine-close:end')
    await rm(root, { recursive: true, force: true })
  }
  return { initialFiles, patches, templates, template: compiled.template }
}

const compiledFixtures = new Map<string, ReturnType<typeof collectVueHmrSequence>>()

/** 缓存真实引擎生成的首包、模板与补丁，浏览器和 Node 使用同一编辑序列。 */
export function compileVueHmrSequence(repoRoot: string, source: string, updates: string[], options: VueHmrSequenceOptions) {
  const key = JSON.stringify([repoRoot, source, updates, options])
  let compiled = compiledFixtures.get(key)
  if (!compiled) {
    compiled = collectVueHmrSequence(repoRoot, source, updates, options)
    compiledFixtures.set(key, compiled)
  }
  return compiled
}

/** 保留子组件连续脚本更新与恢复的共享 fixture。 */
export async function compileVueComponentHmr(repoRoot: string, source: string, modules: Record<string, string> = {}) {
  const patchedSource = source
    .replace('count.value += 1', 'count.value += 2')
    .replace('store.increment(1)', 'store.increment(2)')
    .replace('step:1', 'step:2')
    .replace('STATEFUL-VUE-BASE', 'STATEFUL-VUE-PATCHED')
  const repatchedSource = patchedSource
    .replace('count.value += 2', 'count.value += 3')
    .replace('store.increment(2)', 'store.increment(3)')
    .replace('step:2', 'step:3')
  const compiled = await compileVueHmrSequence(repoRoot, source, [patchedSource, repatchedSource, source, patchedSource], { type: 'component', modules })
  return { ...compiled, patched: compiled.patches[0]!, repatched: compiled.patches[1]!, restored: compiled.patches[2]!, patchedAgain: compiled.patches[3]! }
}
