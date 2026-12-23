import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const OUTPUT_PATH = path.resolve(__dirname, '../.vitepress/data/tlaStatecharts.json')

/**
 * 通用 BFS 状态空间探索器（与 TLA-ts / TLC 相同的广度优先探索顺序）。
 */
function exploreModel({
  id,
  name,
  subtitle,
  file,
  pkg,
  bugMode = false,
  summary,
  invariantName,
  invariantDesc,
  init,
  actions,
  invariant,
  keyOf,
  labelOf,
  varsOf,
  maxStates = 36,
  stopOnFirstBug = false,
}) {
  const states = []
  const edges = []
  const seen = new Map()
  const queue = []

  const addState = (s, depth, parentId, viaAction) => {
    const k = keyOf(s)
    if (seen.has(k)) {
      const existingId = seen.get(k)
      if (parentId !== null && existingId !== parentId) {
        const edgeKey = `${parentId}->${existingId}:${viaAction}`
        if (!edges.some(e => e._k === edgeKey)) {
          edges.push({ _k: edgeKey, from: parentId, to: existingId, label: viaAction })
        }
      }
      return { id: existingId, isNew: false }
    }
    if (states.length >= maxStates) {
      return { id: null, isNew: false }
    }
    const idx = states.length
    seen.set(k, idx)
    const ok = invariant(s)
    const node = {
      id: idx,
      depth,
      parent: parentId,
      via: viaAction,
      label: labelOf(s),
      vars: varsOf(s),
      isStart: idx === 0,
      isFailing: !ok,
      isTerminal: false,
    }
    states.push(node)
    if (parentId !== null) {
      edges.push({ _k: `${parentId}->${idx}:${viaAction}`, from: parentId, to: idx, label: viaAction })
    }
    queue.push({ state: s, idx, depth })
    return { id: idx, isNew: true, isFailing: !ok }
  }

  addState(init, 0, null, null)

  let failingId = null
  let truncated = false

  while (queue.length > 0) {
    const { state, idx, depth } = queue.shift()
    if (states[idx].isFailing) {
      if (failingId === null) {
        failingId = idx
      }
      if (stopOnFirstBug) {
        break
      }
      continue
    }
    let outgoing = 0
    for (const act of actions) {
      const next = act.run(state)
      if (!next) {
        continue
      }
      const k = keyOf(next)
      if (k === keyOf(state)) {
        continue
      }
      const res = addState(next, depth + 1, idx, act.name)
      if (res.id === null) {
        truncated = true
      }
      else {
        outgoing += 1
        if (res.isFailing && failingId === null) {
          failingId = res.id
          if (stopOnFirstBug) {
            break
          }
        }
      }
    }
    if (outgoing === 0) {
      states[idx].isTerminal = true
    }
    if (stopOnFirstBug && failingId !== null) {
      break
    }
  }

  const bugPathNodes = []
  const bugPathEdges = new Set()
  if (failingId !== null) {
    let cur = failingId
    while (cur !== null) {
      bugPathNodes.unshift(cur)
      const p = states[cur].parent
      if (p !== null) {
        bugPathEdges.add(`${p}->${cur}`)
      }
      cur = p
    }
  }

  const cleanEdges = edges.map(({ from, to, label }) => ({
    from,
    to,
    label,
    isOnBugPath: bugPathEdges.has(`${from}->${to}`),
  }))

  return {
    id,
    name,
    subtitle,
    file,
    pkg,
    bugMode,
    summary,
    invariantName,
    invariantDesc,
    status: failingId !== null ? 'violated' : 'verified',
    failingId,
    bugPathNodes,
    truncated,
    stats: {
      states: states.length,
      transitions: cleanEdges.length,
      depth: Math.max(...states.map(s => s.depth)),
      violations: states.filter(s => s.isFailing).length,
    },
    states,
    edges: cleanEdges,
  }
}

function buildAssetSession(fixed) {
  return exploreModel({
    id: fixed ? 'asset-session-fixed' : 'asset-session-bug',
    name: fixed ? 'assetSession · 修复后' : 'assetSession · 修复前（抓到真实反例）',
    subtitle: fixed
      ? 'closeSettled 后迟到 fail() 转发至 options.onError，0 违规'
      : 'closeSettled 后迟到 fail() 写入 closingFailures 被静默吞错',
    file: 'packages/weapp-vite/src/runtime/watch/assetSession.tla.ts',
    pkg: 'weapp-vite',
    bugMode: !fixed,
    summary: fixed
      ? '修复后追踪 closeState === "settled"：关闭排空期错误写入 closingFailures 由 close() 抛出；收敛后迟到错误通过 lateErrorForwarded 转发至 options.onError。'
      : 'PR #1509 建模时 TLC 发现的真实缺陷：session.close() 收敛后（closeState="settled"），若再触发 session.fail()，旧代码仍将其写入 closingFailures，但 close() 早已结束，错误永久丢失。',
    invariantName: 'settledCloseIsCleanAndReportsFailures',
    invariantDesc: 'closeState === "settled" => (!closingFailureRecorded || closeReportedFailure)',
    init: {
      initialized: false,
      closed: false,
      closeState: 'idle',
      readyState: 'pending',
      queueState: 'idle',
      closingFailureRecorded: false,
      closeReportedFailure: false,
      lateErrorForwarded: false,
      onErrorDispatched: false,
    },
    actions: [
      {
        name: 'callStart()',
        run: (s) => {
          if (s.initialized || s.closed) {
            return null
          }
          return { ...s, initialized: true, queueState: 'initialScan' }
        },
      },
      {
        name: 'finishInitialScan()',
        run: (s) => {
          if (s.queueState !== 'initialScan') {
            return null
          }
          if (s.closed) {
            return {
              ...s,
              readyState: s.readyState === 'pending' ? 'closed' : s.readyState,
              queueState: 'idle',
            }
          }
          return {
            ...s,
            readyState: s.readyState === 'pending' ? 'ready' : s.readyState,
            queueState: 'idle',
          }
        },
      },
      {
        name: 'callClose()',
        run: (s) => {
          if (s.closeState !== 'idle') {
            return null
          }
          return {
            ...s,
            closed: true,
            readyState: s.readyState === 'pending' ? 'closed' : s.readyState,
            closeState: 'closing',
          }
        },
      },
      {
        name: 'finishClose()',
        run: (s) => {
          if (s.closeState !== 'closing' || s.queueState !== 'idle') {
            return null
          }
          return {
            ...s,
            closeReportedFailure: s.closingFailureRecorded,
            closeState: 'settled',
          }
        },
      },
      {
        name: 'callFail()',
        run: (s) => {
          if (s.closed) {
            if (fixed && s.closeState === 'settled') {
              if (s.lateErrorForwarded) {
                return null
              }
              return { ...s, lateErrorForwarded: true }
            }
            if (s.closingFailureRecorded) {
              return null
            }
            return { ...s, closingFailureRecorded: true }
          }
          if (!s.initialized) {
            if (s.readyState !== 'pending') {
              return null
            }
            return { ...s, readyState: 'rejected' }
          }
          if (s.onErrorDispatched) {
            return null
          }
          return { ...s, onErrorDispatched: true }
        },
      },
    ],
    invariant: (s) => {
      if (s.closeState !== 'settled') {
        return true
      }
      return s.queueState === 'idle' && s.readyState !== 'pending' && (!s.closingFailureRecorded || s.closeReportedFailure)
    },
    keyOf: s => [
      s.initialized ? 1 : 0,
      s.closed ? 1 : 0,
      s.closeState,
      s.readyState,
      s.queueState,
      s.closingFailureRecorded ? 1 : 0,
      s.closeReportedFailure ? 1 : 0,
      s.lateErrorForwarded ? 1 : 0,
      s.onErrorDispatched ? 1 : 0,
    ].join('|'),
    labelOf: (s) => {
      if (s.closeState === 'settled') {
        if (s.closingFailureRecorded && !s.closeReportedFailure) {
          return 'settled · 错误被吞!'
        }
        if (s.lateErrorForwarded) {
          return 'settled · 迟错转发'
        }
        if (s.closeReportedFailure) {
          return 'settled · 上报失败'
        }
        return 'settled · 已收敛'
      }
      if (s.closeState === 'closing') {
        return s.closingFailureRecorded ? 'closing · 记错待报' : `closing (${s.queueState})`
      }
      if (s.readyState === 'rejected') {
        return 'rejected · 启动失败'
      }
      if (s.queueState === 'initialScan') {
        return 'scanning · 初始扫描'
      }
      if (s.readyState === 'ready') {
        return s.onErrorDispatched ? 'ready · onError' : 'ready · 运行中'
      }
      return 'init · pending'
    },
    varsOf: s => ({
      closeState: s.closeState,
      readyState: s.readyState,
      queueState: s.queueState,
      closingFailureRecorded: s.closingFailureRecorded,
      closeReportedFailure: s.closeReportedFailure,
      ...(fixed ? { lateErrorForwarded: s.lateErrorForwarded } : {}),
    }),
    maxStates: 26,
    stopOnFirstBug: !fixed,
  })
}

function buildCompilerSession() {
  return exploreModel({
    id: 'compiler-session',
    name: 'CompilerSession',
    subtitle: '7 态单调生命周期与关闭阶段有序收敛',
    file: 'packages/weapp-vite/src/runtime/compilerSession/compilerSession.tla.ts',
    pkg: 'weapp-vite',
    summary: '建模 created → preparing → ready → building → watching 及任意阶段触发 close() 后严格按 pending → cleanup → closeAll → releaseResources 收敛至终态 closed。',
    invariantName: 'closingStateIsMonotonic & shutdownOrderPreserved',
    invariantDesc: '进入 closing 后永不回退 ready；cleanup / closeAll / leaseRelease 均幂等且严格保序',
    init: {
      state: 'created',
      closeStep: 'idle',
    },
    actions: [
      { name: 'initialize()', run: s => (s.state === 'created' ? { ...s, state: 'preparing' } : null) },
      { name: 'initDone()', run: s => (s.state === 'preparing' ? { ...s, state: 'ready' } : null) },
      { name: 'run()', run: s => (s.state === 'ready' ? { ...s, state: 'building' } : null) },
      { name: 'enterWatch()', run: s => (s.state === 'building' ? { ...s, state: 'watching' } : null) },
      {
        name: 'callClose()',
        run: (s) => {
          if (s.state === 'closing' || s.state === 'closed') {
            return null
          }
          return { state: 'closing', closeStep: 'awaitPending' }
        },
      },
      { name: 'awaitPending()', run: s => (s.state === 'closing' && s.closeStep === 'awaitPending' ? { ...s, closeStep: 'cleanup' } : null) },
      { name: 'runCleanup()', run: s => (s.state === 'closing' && s.closeStep === 'cleanup' ? { ...s, closeStep: 'watcherDrain' } : null) },
      { name: 'closeAll()', run: s => (s.state === 'closing' && s.closeStep === 'watcherDrain' ? { ...s, closeStep: 'leaseRelease' } : null) },
      { name: 'releaseLease()', run: s => (s.state === 'closing' && s.closeStep === 'leaseRelease' ? { state: 'closed', closeStep: 'done' } : null) },
    ],
    invariant: s => !(s.state === 'closed' && s.closeStep !== 'done'),
    keyOf: s => `${s.state}|${s.closeStep}`,
    labelOf: s => (s.state === 'closing' ? `closing · ${s.closeStep}` : s.state),
    varsOf: s => ({
      state: s.state,
      closeStep: s.closeStep,
    }),
    maxStates: 20,
  })
}

function buildWatcherServiceSession() {
  return exploreModel({
    id: 'watcher-service-session',
    name: 'WatcherService × Session',
    subtitle: '配置重启空图窗口与 Service Drain 跨层协同',
    file: 'packages/weapp-vite/src/runtime/watcher/watcherServiceSession.tla.ts',
    pkg: 'weapp-vite',
    summary: '验证配置重启停掉旧代进入空图窗口期间触发 closeAll 时，Service Drain 必须等待在途重启与会话控制器排空后才允许关闭共享 Sidecar，杜绝重复关闭与过早停服。',
    invariantName: 'sidecarWaitsForSessionAndInflightRestart',
    invariantDesc: 'sidecar 关闭前 gen1/gen2、在途重启与 sessionController 均已完全排空',
    init: {
      gen: 'gen1',
      restart: 'idle',
      drain: 'idle',
      sidecar: 'active',
    },
    actions: [
      {
        name: 'startConfigRestart()',
        run: s => (s.gen === 'gen1' && s.restart === 'idle' && s.drain === 'idle'
          ? { ...s, gen: 'stoppingGen1', restart: 'stopping' }
          : null),
      },
      {
        name: 'enterEmptyWindow()',
        run: s => (s.gen === 'stoppingGen1' && s.restart === 'stopping' && s.drain === 'idle'
          ? { ...s, gen: 'emptyWindow', restart: 'awaitingNew' }
          : null),
      },
      {
        name: 'ownGen2()',
        run: (s) => {
          if (s.restart === 'awaitingNew' && s.drain === 'idle') {
            return { ...s, gen: 'gen2', restart: 'done' }
          }
          if (s.drain === 'waitRestart') {
            return { ...s, gen: 'gen2', restart: 'done', drain: 'stopGen' }
          }
          return null
        },
      },
      {
        name: 'abortRestart()',
        run: s => (s.drain === 'waitRestart'
          ? { ...s, gen: 'stopped', restart: 'done', drain: 'releaseLease' }
          : null),
      },
      {
        name: 'startServiceDrain()',
        run: (s) => {
          if (s.drain !== 'idle') {
            return null
          }
          if (s.restart === 'stopping' || s.restart === 'awaitingNew') {
            return { ...s, drain: 'waitRestart' }
          }
          return { ...s, drain: 'stopGen' }
        },
      },
      { name: 'finishGenStop()', run: s => (s.drain === 'stopGen' ? { ...s, gen: 'stopped', drain: 'releaseLease' } : null) },
      { name: 'releaseLease()', run: s => (s.drain === 'releaseLease' ? { ...s, drain: 'unregister' } : null) },
      { name: 'unregisterSession()', run: s => (s.drain === 'unregister' ? { ...s, drain: 'closeSidecar', sidecar: 'closing' } : null) },
      { name: 'finishSidecarClose()', run: s => (s.drain === 'closeSidecar' ? { ...s, drain: 'settled', sidecar: 'closed' } : null) },
    ],
    invariant: (s) => {
      if (s.sidecar !== 'active') {
        return s.gen === 'stopped' && (s.restart === 'idle' || s.restart === 'done')
      }
      return true
    },
    keyOf: s => `${s.gen}|${s.restart}|${s.drain}|${s.sidecar}`,
    labelOf: (s) => {
      if (s.drain === 'settled') {
        return 'settled · 服务已排空'
      }
      if (s.drain === 'closeSidecar') {
        return 'closing Sidecar'
      }
      if (s.drain === 'unregister') {
        return '注销会话控制器'
      }
      if (s.drain === 'releaseLease') {
        return '释放共享构建资源'
      }
      if (s.drain === 'stopGen') {
        return `Drain 停止 ${s.gen}`
      }
      if (s.drain === 'waitRestart') {
        return 'Drain 等待在途重启'
      }
      if (s.gen === 'emptyWindow') {
        return '重启 · 空图窗口'
      }
      if (s.gen === 'stoppingGen1') {
        return '重启 · 停止 gen1'
      }
      if (s.gen === 'gen2') {
        return 'gen2 运行中'
      }
      return 'gen1 运行中'
    },
    varsOf: s => ({
      gen: s.gen,
      restart: s.restart,
      drain: s.drain,
      sidecar: s.sidecar,
    }),
    maxStates: 24,
  })
}

function buildHmrTransport() {
  return exploreModel({
    id: 'hmr-transport',
    name: 'StatefulHmrTransport',
    subtitle: '客户端注册、串行写盘与 Classic 回退确认',
    file: 'packages/weapp-vite/src/runtime/statefulHmr/transport.tla.ts',
    pkg: 'weapp-vite',
    summary: '验证 publicationChain 串行化批次写盘与按需 Pull、fullBuild 切换清空在途交付，以及 retire 后仅新鲜已加载首屏会话可确认 Classic 重载。',
    invariantName: 'publicationChainSerialized & classicReloadOnlyConfirmedByFreshLoadedSession',
    invariantDesc: 'batchPub 与 pullPub 互斥串行；Classic 重载仅在 retired 且新鲜首屏注册后确认',
    init: {
      phase: 'idle',
      buildId: 1,
      pubBusy: false,
      classicOk: false,
    },
    actions: [
      {
        name: 'clientRegister()',
        run: (s) => {
          if (s.phase === 'idle' || s.phase === 'fullBuild') {
            return { ...s, phase: 'active' }
          }
          if (s.phase === 'retired') {
            return { ...s, phase: 'classicOk', classicOk: true }
          }
          return null
        },
      },
      { name: 'publishBatch()', run: s => (s.phase === 'active' ? { ...s, phase: 'batchPub', pubBusy: true } : null) },
      { name: 'finishBatch()', run: s => (s.phase === 'batchPub' ? { ...s, phase: 'active', pubBusy: false } : null) },
      { name: 'startPull()', run: s => (s.phase === 'active' ? { ...s, phase: 'pullPub', pubBusy: true } : null) },
      { name: 'finishPullPub()', run: s => (s.phase === 'pullPub' ? { ...s, phase: 'pullWait', pubBusy: false } : null) },
      { name: 'pullRelease()', run: s => (s.phase === 'pullWait' ? { ...s, phase: 'active' } : null) },
      { name: 'commitFullBuild()', run: s => (s.phase === 'active' && s.buildId === 1 ? { ...s, phase: 'fullBuild', buildId: 2 } : null) },
      { name: 'retire()', run: s => (s.phase === 'active' ? { ...s, phase: 'retired' } : null) },
      { name: 'close()', run: s => ((s.phase === 'active' || s.phase === 'retired' || s.phase === 'classicOk') ? { ...s, phase: 'closed', pubBusy: false } : null) },
    ],
    invariant: s => !(s.classicOk && s.phase !== 'classicOk' && s.phase !== 'closed'),
    keyOf: s => `${s.phase}|${s.buildId}|${s.pubBusy ? 1 : 0}|${s.classicOk ? 1 : 0}`,
    labelOf: (s) => {
      const map = {
        idle: 'idle · 等待注册',
        active: `active · build#${s.buildId}`,
        batchPub: `batchPub · build#${s.buildId}`,
        pullPub: `pullPub · build#${s.buildId}`,
        pullWait: `pullWait · build#${s.buildId}`,
        fullBuild: 'fullBuild · build#2',
        retired: 'retired · 回退 Classic',
        classicOk: 'classicOk · 首屏已确认',
        closed: 'closed · 已关闭',
      }
      return map[s.phase]
    },
    varsOf: s => ({
      phase: s.phase,
      buildId: s.buildId,
      publicationBusy: s.pubBusy,
      classicReloadConfirmed: s.classicOk,
    }),
    maxStates: 24,
  })
}

function buildDevtoolsOwnership() {
  return exploreModel({
    id: 'devtools-ownership',
    name: 'devtoolsProjectOwnership',
    subtitle: '单窗口预算与至多一次 cli close 派发',
    file: 'packages/weapp-ide-cli/src/devtoolsProjectOwnership/devtoolsProjectOwnership.tla.ts',
    pkg: 'weapp-ide-cli',
    summary: '验证微信开发者工具单窗口预算约束、宿主身份漂移防护、以及自有/借用/未确认回执记录在退出时的安全释放与至多一次 cli close 派发。',
    invariantName: 'closeCliDispatchedAtMostOnce & singleWindowBudgetNeverExceeded',
    invariantDesc: 'cli close 派发次数 <= 1；未拥有或宿主身份漂移的记录绝不派发关闭命令',
    init: {
      record: 'none',
      closeCliCalls: 0,
      hostVerified: true,
      budgetUsed: 0,
    },
    actions: [
      { name: 'beginProject()', run: s => (s.record === 'none' ? { ...s, record: 'starting', budgetUsed: 1 } : null) },
      { name: 'cancelBeforeLaunch()', run: s => (s.record === 'starting' ? { ...s, record: 'released', budgetUsed: 0 } : null) },
      { name: 'settle(owned)', run: s => (s.record === 'starting' ? { ...s, record: 'owned', budgetUsed: 1 } : null) },
      { name: 'settle(borrowed)', run: s => (s.record === 'starting' ? { ...s, record: 'borrowed', budgetUsed: 0 } : null) },
      { name: 'settle(unconfirmed)', run: s => (s.record === 'starting' ? { ...s, record: 'unconfirmed', budgetUsed: 1 } : null) },
      { name: 'releaseBorrowed()', run: s => (s.record === 'borrowed' ? { ...s, record: 'released', budgetUsed: 0 } : null) },
      { name: 'dispatchClose()', run: s => (s.record === 'owned' && s.hostVerified && s.closeCliCalls === 0 ? { ...s, record: 'closing', closeCliCalls: 1 } : null) },
      { name: 'hostDrift()', run: s => (s.record === 'owned' && s.hostVerified ? { ...s, record: 'failed', hostVerified: false } : null) },
      { name: 'confirmClosed()', run: s => (s.record === 'closing' ? { ...s, record: 'released', budgetUsed: 0 } : null) },
      { name: 'closeTimeout()', run: s => (s.record === 'closing' ? { ...s, record: 'failed' } : null) },
      { name: 'installationExit()', run: s => ((s.record === 'failed' || s.record === 'unconfirmed') ? { ...s, record: 'released', budgetUsed: 0 } : null) },
    ],
    invariant: s => s.closeCliCalls <= 1 && s.budgetUsed <= 1,
    keyOf: s => `${s.record}|${s.closeCliCalls}|${s.hostVerified ? 1 : 0}|${s.budgetUsed}`,
    labelOf: (s) => {
      const map = {
        none: 'none · 空闲',
        starting: 'starting · 占预算',
        owned: 'owned · 自有窗口',
        borrowed: 'borrowed · 借用窗口',
        unconfirmed: 'unconfirmed · 回执未知',
        closing: 'closing · cli close ×1',
        failed: s.hostVerified ? 'failed · 关窗超时' : 'failed · 宿主漂移',
        released: 'released · 已释放',
      }
      return map[s.record]
    },
    varsOf: s => ({
      recordState: s.record,
      closeCliCalls: s.closeCliCalls,
      hostIdentityVerified: s.hostVerified,
      windowBudget: s.budgetUsed,
    }),
    maxStates: 20,
  })
}

const models = [
  buildAssetSession(false),
  buildAssetSession(true),
  buildWatcherServiceSession(),
  buildCompilerSession(),
  buildHmrTransport(),
  buildDevtoolsOwnership(),
]

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true })
fs.writeFileSync(OUTPUT_PATH, `${JSON.stringify(models, null, 2)}\n`, 'utf8')
console.log(`Generated ${models.length} TLA statechart models -> ${OUTPUT_PATH}`)
