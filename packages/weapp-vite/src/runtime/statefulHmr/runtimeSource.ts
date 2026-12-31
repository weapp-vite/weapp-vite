import {
  WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY,
  WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY,
  WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY,
  WEAPP_VITE_STATEFUL_HMR_REGISTRATION_CONTRACT_VERSION,
  WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD,
  WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE,
  WEVU_NATIVE_DECLARATION_METHOD,
} from '@weapp-core/constants'
import { devtoolsTemplateCacheSource } from './devtoolsTemplateCache'
import { nativeInstanceDefaultsSource } from './nativeInstanceDefaults'
import { nativePageHandoffSource } from './nativePageHandoff'
import { nativeRegistrationSource } from './nativeRegistrationSource'
import { statefulHmrUpdatePropagationSource } from './updatePropagationSource'

export interface StatefulHmrControl {
  buildId: string
  token: string
  url: string
  initialReady?: boolean
  outputGeneration?: number
}

export const statefulHmrRolldownRuntimeSource = `
var BaseDevRuntime = DevRuntime;
const currentHmrClient = () => globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}];
class WeappViteHotContext {
  callbacks = [];
  data = {};
  _internal = { updateStyle() {}, removeStyle() {} };
  constructor(moduleId) { this.moduleId = moduleId; }
  accept(...args) {
    if (args.length === 0) this.callbacks.push({ deps: this.moduleId, callback: undefined });
    else if (args.length === 1 && typeof args[0] === 'function') this.callbacks.push({ deps: this.moduleId, callback: args[0] });
    else if (args.length === 1) this.callbacks.push({ deps: args[0], callback: undefined });
    else this.callbacks.push({ deps: args[0], callback: args[1] });
  }
  acceptExports(_exports, callback) { this.accept(callback); }
  dispose(callback) { this.disposer = callback; }
  prune() {}
  invalidate() {}
  on() {}
  off() {}
  send() {}
}
class WeappViteDevRuntime extends BaseDevRuntime {
  contexts = new Map();
  initialChunkLoaders = new Map();
  patchedModules = new Set();
  applyingPatch = false;
  currentModuleId = '';
  registrationModuleId = '';
  requestQuery(updateIds, lazyIds, nonce) {
    // Rolldown 在编码与导入之间会 await，旧请求不能借用新客户端的凭证。
    const query = this.encodeHave(updateIds, lazyIds, nonce);
    if (this === globalThis.__rolldown_runtime__) currentHmrClient()?.reservePayload(query);
    return query;
  }
  patchUrl(query) { return query; }
  importPatch(query) {
    if (this !== globalThis.__rolldown_runtime__) throw new Error('HMR runtime replaced');
    return currentHmrClient().pullPatch(query, true);
  }
  createModuleHotContext(moduleId) {
    const previous = this.contexts.get(moduleId);
    const context = new WeappViteHotContext(moduleId);
    this.registrationModuleId = moduleId;
    if (previous) {
      context.data = previous.data;
    }
    this.contexts.set(moduleId, context);
    return context;
  }
  registerModule(id, exportsHolder, isCommonJs) {
    this.registrationModuleId = id;
    return super.registerModule(id, exportsHolder, isCommonJs);
  }
  initModule(id) {
    const previousId = this.currentModuleId;
    this.currentModuleId = id;
    try {
      if (!this.isExecuted(id) && !this.hasFactory(id)) {
        const chunk = this.initialChunkLoaders.get(id);
        if (chunk) {
          if (chunk.loading) throw new Error('Circular initial HMR chunk loading: ' + id);
          if (chunk.ids.some((moduleId) => this.patchedModules.has(moduleId))) throw new Error('Initial HMR chunk contains updated modules: ' + id);
          chunk.loading = true;
          try { chunk.load(); }
          finally { chunk.loading = false; }
        }
      }
      const result = super.initModule(id);
      if (this.applyingPatch) this.patchedModules.add(id);
      return result;
    }
    finally { this.currentModuleId = previousId; }
  }
  beginPatch() { this.applyingPatch = true; }
  endPatch() { this.applyingPatch = false; }
${statefulHmrUpdatePropagationSource}
}
const runtime = new WeappViteDevRuntime('weapp-vite-stateful');
const generation = globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY)}]?.outputGeneration;
if (Number.isInteger(generation)) runtime.setOutputGeneration(generation);
runtime.hooks = {
  onPayloadReleased(query) {
    if (runtime === globalThis.__rolldown_runtime__) currentHmrClient()?.releasePayload(query);
  },
  onCaughtUp() {
    if (runtime === globalThis.__rolldown_runtime__) currentHmrClient()?.caughtUp();
  },
  onReloadNeeded(reason) {
    if (runtime === globalThis.__rolldown_runtime__) currentHmrClient()?.reloadNeeded(reason);
  },
  onModuleCacheRemoval(id) {
    const context = runtime.contexts.get(id);
    if (!context) return;
    context.disposer?.(context.data);
    context.disposer = undefined;
    context.callbacks.length = 0;
  },
};
globalThis.__rolldown_runtime__ = runtime;
const bridgeKey = ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)};
const definitions = new Map();
const registered = new Set();
const instances = new Map();
let instanceSnapshots = new WeakMap();
const moduleSnapshots = new Map();
const pendingNativeDefinitions = new Map();
const unsupportedWevuState = ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE)};
const wevuRefreshes = new Map();
const wevuDisposals = new Map();
const disposedWevuReceivers = new WeakSet();
const wevuRefreshGenerations = new Map();
const wevuInstanceGenerations = new WeakMap();
const pendingWevuInstanceRefreshes = new WeakSet();
let nativeLifecycleReplayInstances = new WeakSet();
const nativeSetDataTrackedInstances = new WeakSet();
const nativeUpdateSnapshots = new Map();
let suppressLifecycles = false;
let preserveNativeInstanceState = false;
let suppressNativeLifecycleReplay = false;
let lifecycleSuppressionGeneration = 0;
const nativeRegistrations = {};
${nativeRegistrationSource}
${devtoolsTemplateCacheSource}
${nativeInstanceDefaultsSource}
${nativePageHandoffSource}
function getInstances(moduleId) {
  let values = instances.get(moduleId);
  if (!values) instances.set(moduleId, values = new Set());
  return values;
}
function cloneInstanceData(value) {
  if (Array.isArray(value)) return value.map(cloneInstanceData);
  if (!value || typeof value !== 'object') return value;
  const result = {};
  for (const [key, child] of Object.entries(value)) result[key] = cloneInstanceData(child);
  return result;
}
function instanceDataMatches(current, snapshot) {
  if (Object.is(current, snapshot)) return true;
  if (Array.isArray(current) || Array.isArray(snapshot)) {
    return Array.isArray(current) && Array.isArray(snapshot)
      && current.length === snapshot.length
      && current.every((value, index) => instanceDataMatches(value, snapshot[index]));
  }
  if (!current || !snapshot || typeof current !== 'object' || typeof snapshot !== 'object') return false;
  const currentKeys = Object.keys(current);
  const snapshotKeys = Object.keys(snapshot);
  return currentKeys.length === snapshotKeys.length
    && snapshotKeys.every(key => Object.prototype.hasOwnProperty.call(current, key)
      && instanceDataMatches(current[key], snapshot[key]));
}
function installNativeSetDataTracker(instance, moduleId) {
  if (nativeSetDataTrackedInstances.has(instance) || typeof instance?.setData !== 'function' || instance.setData.mock) return;
  const originalSetData = instance.setData;
  try {
    instance.setData = function (data, ...args) {
      const result = originalSetData.call(this, data, ...args);
      if (data && this.data && typeof this.data === 'object') Object.assign(this.data, cloneInstanceData(data));
      if (preserveNativeInstanceState && !runtime.applyingPatch && instances.get(moduleId)?.has(this)) {
        rememberInstanceState(this, moduleId, true);
      }
      return result;
    };
    nativeSetDataTrackedInstances.add(instance);
  }
  catch {}
}
function resetNativeStateForNavigation() {
  instances.clear();
  moduleSnapshots.clear();
  nativePageHandoffs.clear();
  nativeUpdateSnapshots.clear();
  instanceSnapshots = new WeakMap();
  nativeLifecycleReplayInstances = new WeakSet();
  preserveNativeInstanceState = false;
  suppressNativeLifecycleReplay = false;
  suppressLifecycles = false;
  lifecycleSuppressionGeneration++;
}
function rememberInstanceState(instance, moduleId, force = false) {
  if (!instance?.data || typeof instance.data !== 'object') return;
  // 更新事务内保留进入事务时的状态，不用字段数量猜测宿主重建与用户操作。
  if (!force && runtime.applyingPatch && instanceSnapshots.has(instance)) return;
  const snapshot = { data: cloneInstanceData(instance.data), moduleId };
  instanceSnapshots.set(instance, snapshot);
  moduleSnapshots.set(moduleId, snapshot);
  const viewId = pageViewId(instance);
  const route = pageRoute(instance);
  const handoff = nativePageHandoffs.get(moduleId)?.get(viewId);
  if (force && handoff && handoff.route === route) handoff.snapshot = snapshot;
}
function rememberRefreshedInstanceState(instance, moduleId) {
  if (!instance?.data || typeof instance.data !== 'object') return;
  const snapshot = { data: cloneInstanceData(instance.data), moduleId };
  instanceSnapshots.set(instance, snapshot);
  moduleSnapshots.set(moduleId, snapshot);
  const viewId = pageViewId(instance);
  const route = pageRoute(instance);
  if (typeof viewId !== 'number' || !route) return;
  const snapshotsByView = nativeUpdateSnapshots.get(moduleId);
  const updateSnapshot = snapshotsByView?.get(viewId);
  if (updateSnapshot?.route === route) snapshotsByView.set(viewId, { route, snapshot });
}
function trackInstance(instance, moduleId, deferRestore = false) {
  const values = getInstances(moduleId);
  const viewId = pageViewId(instance);
  const route = pageRoute(instance);
  let inherited = false;
  const handoff = nativePageHandoffs.get(moduleId)?.get(viewId);
  // 轮询可能先给页面栈包装器写过 data，不能据此判定接收者已经接管局部绑定。
  if (typeof viewId === 'number' && route && handoff?.route === route
    && (!instanceSnapshots.has(instance) || (handoff.bindings && !values.has(instance)))) {
    instanceSnapshots.set(instance, handoff.snapshot);
    if (handoff.bindings) pendingWevuBindings.set(instance, handoff.bindings);
    nativePageHandoffs.get(moduleId)?.delete(viewId);
    if (nativePageHandoffs.get(moduleId)?.size === 0) nativePageHandoffs.delete(moduleId);
    inherited = true;
  }
  if (typeof viewId === 'number' && route) {
    for (const previous of values) {
      if (previous !== instance && pageViewId(previous) === viewId && pageRoute(previous) === route) {
        // DevTools 写入补丁文件时可能先替换宿主接收者，再调用 beginUpdate。
        const bindings = wevuRefreshes.has(moduleId) && (pendingWevuBindings.get(previous) || captureWevuBindings(previous));
        if (bindings) pendingWevuBindings.set(instance, bindings);
        pendingWevuBindings.delete(previous);
        if (!instanceSnapshots.has(instance)) {
          rememberInstanceState(previous, moduleId);
          const snapshot = instanceSnapshots.get(previous);
          if (snapshot) {
            instanceSnapshots.set(instance, snapshot);
            inherited = true;
          }
        }
        values.delete(previous);
        instanceSnapshots.delete(previous);
      }
    }
  }
  values.add(instance);
  if (inherited) {
    if (!deferRestore) restoreInstanceState(instance, moduleId);
    if (wevuRefreshes.has(moduleId)) pendingWevuInstanceRefreshes.add(instance);
  }
  if (instanceSnapshots.has(instance)) return;
  const snapshot = (suppressLifecycles || preserveNativeInstanceState) && moduleSnapshots.get(moduleId);
  if (snapshot) {
    instanceSnapshots.set(instance, snapshot);
    if (!deferRestore) restoreInstanceState(instance, moduleId);
  } else {
    rememberInstanceState(instance, moduleId);
  }
}
function trackWevuPageInstance(instance, moduleId, deferRestore) {
  const values = getInstances(moduleId);
  const pageId = pageViewId(instance);
  if (!values.has(instance) && typeof pageId === 'number' && wevuRefreshGenerations.has(moduleId)) {
    // DevTools 可能在补丁结束后、旧页面卸载前，用同一个 WebView 创建新的页面实例。
    // 只有同模块、同 WebView 的存活页面可以交接状态，正常导航的新 WebView 仍从默认值开始。
    for (const previous of values) {
      if (pageRoute(previous) !== instance.is || pageViewId(previous) !== pageId) continue;
      rememberInstanceState(previous, moduleId);
      const snapshot = instanceSnapshots.get(previous);
      if (snapshot) instanceSnapshots.set(instance, snapshot);
      break;
    }
  }
  trackInstance(instance, moduleId, deferRestore);
}
function forgetInstance(instance, moduleId, bindings) {
  const snapshot = instanceSnapshots.get(instance);
  const viewId = pageViewId(instance);
  const route = pageRoute(instance);
  if ((bindings || (!suppressLifecycles && !preserveNativeInstanceState)) && snapshot
    && typeof viewId === 'number' && route) {
    let handoffs = nativePageHandoffs.get(moduleId);
    if (!handoffs) nativePageHandoffs.set(moduleId, handoffs = new Map());
    handoffs.set(viewId, { route, snapshot, bindings });
  }
  getInstances(moduleId).delete(instance);
  instanceSnapshots.delete(instance);
  initializedNativeInstances.delete(instance);
  pendingNativeDefaults.delete(instance);
  if (!suppressLifecycles && !preserveNativeInstanceState) moduleSnapshots.delete(moduleId);
}
function forgetWevuInstance(instance, moduleId, bindings) {
  try {
    if ((suppressLifecycles || suppressNativeLifecycleReplay) && !disposedWevuReceivers.has(instance)) {
      disposedWevuReceivers.add(instance);
      wevuDisposals.get(moduleId)?.(instance);
    }
  } finally {
    const pending = pendingWevuBindings.get(instance);
    pendingWevuBindings.delete(instance);
    if (getInstances(moduleId).has(instance)) forgetInstance(instance, moduleId, pending || bindings);
  }
}
function restoreInstanceState(instance, moduleId) {
  invalidateDevtoolsTemplatePlaceholders();
  const snapshot = instanceSnapshots.get(instance);
  if (!snapshot || snapshot.moduleId !== moduleId) return;
  const data = cloneInstanceData(snapshot.data);
  if (instance.data && typeof instance.data === 'object') Object.assign(instance.data, data);
  if (typeof instance.setData === 'function') instance.setData(data);
}
function rememberTrackedInstances() {
  nativeUpdateSnapshots.clear();
  for (const [moduleId, values] of instances) {
    for (const instance of values) {
      const viewId = pageViewId(instance);
      const route = pageRoute(instance);
      // 页面栈包装对象可能停留在上次 HMR 的数据，以实际事件接收者保存当前状态。
      rememberInstanceState(instance, moduleId);
      const snapshot = instanceSnapshots.get(instance);
      if (typeof viewId === 'number' && route && snapshot) {
        let moduleSnapshotsByView = nativeUpdateSnapshots.get(moduleId);
        if (!moduleSnapshotsByView) nativeUpdateSnapshots.set(moduleId, moduleSnapshotsByView = new Map());
        moduleSnapshotsByView.set(viewId, { route, snapshot });
      }
    }
  }
}
function restoreTrackedInstances() {
  for (const [moduleId, values] of instances) {
    for (const instance of values) {
      const generation = wevuRefreshGenerations.get(moduleId) || 0;
      if (generation > 0 && wevuInstanceGenerations.get(instance)?.get(moduleId) === generation) continue;
      restoreInstanceState(instance, moduleId);
    }
  }
}
function markNativeLifecycleReplayInstances() {
  for (const values of instances.values()) {
    for (const instance of values) nativeLifecycleReplayInstances.add(instance);
  }
}
function reconcileCurrentNativePages() {
  if (typeof getCurrentPages !== 'function') return;
  const pages = getCurrentPages();
  for (const page of pages) {
    const viewId = pageViewId(page);
    const route = pageRoute(page);
    if (typeof viewId !== 'number' || !route) continue;
    for (const [moduleId, values] of instances) {
      let previous;
      for (const candidate of values) {
        if (candidate !== page && pageViewId(candidate) === viewId && pageRoute(candidate) === route) {
          previous = candidate;
          break;
        }
      }
      const handoff = nativePageHandoffs.get(moduleId)?.get(viewId);
      const updateSnapshot = nativeUpdateSnapshots.get(moduleId)?.get(viewId);
      if (!previous && values.has(page)) {
        nativeUpdateSnapshots.get(moduleId)?.delete(viewId);
        // 当前对象仍在页面栈中不代表 DevTools 不会稍后重建同一 WebView 的页面实例。
        // 保留交接快照，直到替换实例接管，或真实导航显式清除旧状态。
        if (handoff?.route === route) {
          const snapshot = instanceSnapshots.get(page) || handoff.snapshot;
          if (!instanceDataMatches(page.data, snapshot.data)) restoreInstanceState(page, moduleId);
        }
        continue;
      }
      if (handoff?.route !== route) {
        if (!previous) continue;
        // 轮询期间仅给新包装器交接，不能把旧快照重复写回已接收过补丁的页面，
        // 否则会覆盖 Wevu 在事件回调结束后异步提交的计算属性。
        if (updateSnapshot?.route !== route && instanceSnapshots.get(page)?.moduleId === moduleId) continue;
      }
      const snapshot = updateSnapshot?.route === route
        ? updateSnapshot.snapshot
        : (previous && instanceSnapshots.get(previous)) || handoff?.snapshot;
      if (!snapshot) continue;
      instanceSnapshots.set(page, snapshot);
      // 同步页面栈的可见数据，同时保留持有最新交互状态的接收者。
      if (!previous) values.add(page);
      restoreInstanceState(page, moduleId);
      if (handoff?.route === route) {
        if (handoff.bindings) {
          pendingWevuBindings.set(page, handoff.bindings);
          pendingWevuInstanceRefreshes.add(page);
        }
        nativePageHandoffs.get(moduleId)?.delete(viewId);
        if (nativePageHandoffs.get(moduleId)?.size === 0) nativePageHandoffs.delete(moduleId);
      }
      nativeUpdateSnapshots.get(moduleId)?.delete(viewId);
      break;
    }
  }
}
function refreshWevuInstance(instance, moduleId) {
  if (!instance || (typeof instance !== 'object' && typeof instance !== 'function')) return;
  const generation = wevuRefreshGenerations.get(moduleId) || 0;
  if (generation === 0 && !suppressLifecycles && !pendingWevuInstanceRefreshes.has(instance)) return;
  let generations = wevuInstanceGenerations.get(instance);
  if (generations?.get(moduleId) === generation) return;
  const refresh = wevuRefreshes.get(moduleId);
  if (typeof refresh !== 'function') return;
  restoreInstanceState(instance, moduleId);
  const snapshot = instanceSnapshots.get(instance) || moduleSnapshots.get(moduleId);
  refreshWevuReceiver(refresh, instance, cloneInstanceData(snapshot?.data));
  pendingWevuInstanceRefreshes.delete(instance);
  rememberRefreshedInstanceState(instance, moduleId);
  if (!generations) wevuInstanceGenerations.set(instance, generations = new Map());
  generations.set(moduleId, generation);
}
function proxyFunction(moduleId, path, fallback, lifecycleOwned) {
  return function (...args) {
    const replayLifecycle = lifecycleOwned && nativeLifecycleReplayInstances.has(this)
      && /(?:created|attached|ready|onLoad|onShow|onHide|onUnload)$/.test(path);
    if (replayLifecycle) {
      nativeLifecycleReplayInstances.delete(this);
      restoreInstanceState(this, moduleId);
    }
    if (suppressLifecycles && /(?:created|attached|ready|detached|onLoad|onShow|onHide|onUnload)$/.test(path)) return;
    if (suppressNativeLifecycleReplay && /(?:created|attached|ready|detached|onLoad|onUnload)$/.test(path)) return;
    const definition = definitions.get(moduleId);
    const segments = path.split('.');
    let value = definition;
    for (const segment of segments) value = value && value[segment];
    const tracked = !lifecycleOwned || instances.get(moduleId)?.has(this) || Boolean(pageRoute(this));
    if (tracked) {
      if (!lifecycleOwned) initializeNativeInstanceDefaults(this, moduleId, false);
      if (lifecycleOwned) installNativeSetDataTracker(this, moduleId);
      trackInstance(this, moduleId);
    }
    const dataBefore = tracked ? cloneInstanceData(this.data) : undefined;
    try {
      return (typeof value === 'function' ? value : fallback)?.apply(this, args);
    } finally {
      if (tracked && !instanceDataMatches(this.data, dataBefore)) {
        const lifecycleCall = lifecycleOwned && /(?:created|attached|ready|detached|onLoad|onShow|onHide|onUnload)$/.test(path);
        if (preserveNativeInstanceState && !runtime.applyingPatch && !lifecycleCall) {
          rememberInstanceState(this, moduleId, true);
        }
        else {
          rememberInstanceState(this, moduleId);
        }
      }
    }
  };
}
function decorateObject(value, moduleId, prefix = '', trackLifecycle = false, trackPage = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const result = { ...value };
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? prefix + '.' + key : key;
    if (typeof child === 'function') result[key] = proxyFunction(moduleId, path, child, trackLifecycle || trackPage);
    else if (child && typeof child === 'object' && ['lifetimes', 'methods', 'pageLifetimes'].includes(key)) {
      result[key] = decorateObject(child, moduleId, path, trackLifecycle, trackPage);
    }
  }
  if (!prefix && trackPage) {
    const onLoad = result.onLoad;
    const onUnload = result.onUnload;
    result.onLoad = function (...args) {
      initializeNativeInstanceDefaults(this, moduleId, true, true);
      const wasTracked = instances.get(moduleId)?.has(this) === true;
      const replaced = restoreNativePageHandoff(this, moduleId);
      installNativeSetDataTracker(this, moduleId);
      // 开发者工具可能在 HMR 事务的短暂保留窗口结束后才对同一 Page 对象重放 onLoad。
      const replayed = !replaced && wasTracked;
      if (replayed) restoreInstanceState(this, moduleId);
      trackInstance(this, moduleId);
      if (!replaced && !replayed) return onLoad?.apply(this, args);
    };
    result.onUnload = function (...args) {
      preserveNativePageHandoff(this, moduleId);
      try {
        return onUnload?.apply(this, args);
      } finally {
        forgetInstance(this, moduleId);
      }
    };
  }
  if (!prefix && (trackLifecycle || (result.lifetimes && typeof result.lifetimes === 'object'))) {
    const lifetimes = { ...(result.lifetimes || {}) };
    const created = lifetimes.created || result.created;
    const attached = lifetimes.attached || result.attached;
    const detached = lifetimes.detached || result.detached;
    result.lifetimes = lifetimes;
    if (trackLifecycle) {
      result.lifetimes.created = function (...args) {
        initializeNativeInstanceDefaults(this, moduleId, false, true);
        return created?.apply(this, args);
      };
    }
    if (trackLifecycle || typeof attached === 'function') {
      result.lifetimes.attached = function (...args) {
        initializeNativeInstanceDefaults(this, moduleId, true, true);
        installNativeSetDataTracker(this, moduleId);
        trackInstance(this, moduleId);
        return attached?.apply(this, args);
      };
    }
    if (trackLifecycle || typeof detached === 'function') {
      result.lifetimes.detached = function (...args) {
        try {
          return detached?.apply(this, args);
        } finally {
          forgetInstance(this, moduleId);
        }
      };
    }
  }
  return result;
}
function decorateWevuComponent(definition, moduleId) {
  const result = { ...definition };
  const track = typeof definition.onLoad === 'function' ? trackWevuPageInstance : trackInstance;
  const resolveWevuDefinition = () => definitions.get(moduleId) || definition;
  const callLatestWevuFunction = (instance, path, fallback, args) => {
    const segments = path.split('.');
    let value = resolveWevuDefinition();
    for (const segment of segments) value = value && value[segment];
    return (typeof value === 'function' ? value : fallback)?.apply(instance, args);
  };
  const methods = { ...(definition.methods || {}) };
  for (const name of Object.keys(methods)) {
    const fallback = methods[name];
    if (typeof fallback !== 'function') continue;
    methods[name] = function (...args) {
      trackInstance(this, moduleId);
      refreshWevuInstance(this, moduleId);
      try {
        return callLatestWevuFunction(this, 'methods.' + name, fallback, args);
      } finally {
        rememberInstanceState(this, moduleId);
      }
    };
  }
  result.methods = methods;
  const pageHookNames = ['onLoad', 'onShow', 'onReady', 'onHide', 'onResize', 'onUnload', 'onPullDownRefresh', 'onReachBottom', 'onShareAppMessage', 'onShareTimeline', 'onAddToFavorites'];
  for (const name of pageHookNames) {
    const fallback = result[name];
    if (typeof fallback !== 'function') continue;
    result[name] = function (...args) {
      // 新接收者可能已接管同一视图。迟到的 onUnload 只能清理自身，不可反向接管。
      if (name !== 'onUnload') {
        trackInstance(this, moduleId);
        refreshWevuInstance(this, moduleId);
      }
      const bindings = name === 'onUnload' && captureWevuBindings(this);
      try {
        if (suppressLifecycles && /^(?:onLoad|onShow|onHide|onUnload)$/.test(name)) return;
        if (suppressNativeLifecycleReplay && /^(?:onLoad|onUnload)$/.test(name)) return;
        return callLatestWevuFunction(this, name, fallback, args);
      } finally {
        if (getInstances(moduleId).has(this)) rememberInstanceState(this, moduleId);
        if (name === 'onUnload') forgetWevuInstance(this, moduleId, bindings);
      }
    };
  }
  const lifetimes = { ...(definition.lifetimes || {}) };
  for (const name of new Set([...Object.keys(lifetimes), 'attached', 'detached'])) {
    const fallback = lifetimes[name];
    if (typeof fallback !== 'function' && name !== 'attached' && name !== 'detached') continue;
    lifetimes[name] = function (...args) {
      // created 可能先于旧实例 detached。先接收快照，但微信要到 attached 才允许 setData。
      if (name === 'created' || name === 'attached') {
        disposedWevuReceivers.delete(this);
        track(this, moduleId, name === 'created');
        if (name === 'attached') refreshWevuInstance(this, moduleId);
      }
      const bindings = name === 'detached' && captureWevuBindings(this);
      try {
        if (suppressLifecycles || (suppressNativeLifecycleReplay && /^(?:created|attached|detached)$/.test(name))) return;
        return callLatestWevuFunction(this, 'lifetimes.' + name, fallback, args);
      } finally {
        if (name === 'detached') forgetWevuInstance(this, moduleId, bindings);
      }
    };
  }
  const pageLifetimes = { ...(definition.pageLifetimes || {}) };
  for (const name of Object.keys(pageLifetimes)) {
    const fallback = pageLifetimes[name];
    if (typeof fallback !== 'function') continue;
    pageLifetimes[name] = function (...args) {
      trackInstance(this, moduleId);
      refreshWevuInstance(this, moduleId);
      try {
        return callLatestWevuFunction(this, 'pageLifetimes.' + name, fallback, args);
      } finally {
        rememberInstanceState(this, moduleId);
      }
    };
  }
  return { ...result, lifetimes, pageLifetimes };
}
function registerDefinition(name, definition, nativeRegistration) {
  const moduleId = runtime.currentModuleId || runtime.registrationModuleId || name;
  if (!runtime.applyingPatch && runtime.patchedModules.has(moduleId)) return;
  if (!wevuRefreshes.has(moduleId)) assertNativeRegistrationShape(moduleId, definition);
  if (!wevuRefreshes.has(moduleId)) definitions.set(moduleId, definition);
  if (registered.has(moduleId)) {
    if (name === 'Page' && runtime.applyingPatch) captureNativePageHandoffs(moduleId);
    return;
  }
  nativeInitialDefinitions.set(moduleId, definition);
  const nativeDefinition = wevuRefreshes.has(moduleId)
    ? definition
    : decorateObject(definition, moduleId, '', name === 'Component', name === 'Page');
  if (name === 'Component') {
    let pending = pendingNativeDefinitions.get(name);
    if (!pending) pendingNativeDefinitions.set(name, pending = []);
    pending.push(nativeDefinition);
    registered.add(moduleId);
    return;
  }
  const original = nativeRegistration || nativeRegistrations[name];
  if (typeof original !== 'function') throw new Error(name + ' registration API is unavailable');
  registered.add(moduleId);
  return original.call(globalThis, nativeDefinition);
}
globalThis[bridgeKey] = {
  App(definition) { return registerDefinition('App', definition); },
  Page(definition) { return registerDefinition('Page', definition); },
  Component(definition, nativeRegistration) { return registerDefinition('Component', definition, nativeRegistration); },
  installNative(name, registration) {
    if (typeof registration === 'function') nativeRegistrations[name] = registration;
  },
  takeNativeDefinitions(name) {
    const pending = pendingNativeDefinitions.get(name) || [];
    pendingNativeDefinitions.delete(name);
    return pending;
  },
  isApplying() { return runtime.applyingPatch; },
  getDebugSnapshot(includeState = false) {
    return {
      definitions: [...definitions.keys()],
      instances: [...instances.entries()].map(([moduleId, values]) => ({
        moduleId,
        count: values.size,
        ...(includeState ? {
          initialDefinitionData: cloneInstanceData(nativeInitialDefinitions.get(moduleId)?.data),
          latestDefinitionData: cloneInstanceData(definitions.get(moduleId)?.data),
          definitionPropertyKeys: Object.keys(definitions.get(moduleId)?.properties || {}),
          definitionChanged: nativeInitialDefinitions.get(moduleId) !== definitions.get(moduleId),
          states: [...values].map(instance => ({
            route: instance.route,
            pageId: instance.__wxWebviewId__ ?? instance.__webviewId__,
            instancePropertyKeys: Object.keys(instance.properties || {}),
            dataReferenceStable: instance.data === instance.data,
            pendingDefaultKeys: [...(pendingNativeDefaults.get(instance) || [])],
            data: cloneInstanceData(instance.data),
            snapshot: cloneInstanceData(instanceSnapshots.get(instance)?.data),
            generation: wevuInstanceGenerations.get(instance)?.get(moduleId),
          })),
        } : {}),
      })),
      registered: [...registered.values()],
      refreshes: [...wevuRefreshes.keys()],
      refreshGenerations: [...wevuRefreshGenerations.entries()],
    };
  },
  registrationContractVersion: ${WEAPP_VITE_STATEFUL_HMR_REGISTRATION_CONTRACT_VERSION},
  trackWevuComponent(definition, refresh, dispose, registrationContract) {
    const moduleId = runtime.currentModuleId || runtime.registrationModuleId || 'Component';
    if (!runtime.applyingPatch && runtime.patchedModules.has(moduleId)) {
      return decorateWevuComponent(definition, moduleId);
    }
    const previous = definitions.get(moduleId);
    if (!registrationContract || registrationContract.version !== ${WEAPP_VITE_STATEFUL_HMR_REGISTRATION_CONTRACT_VERSION}) {
      throw unsupportedNativeRegistration('Wevu registration contract is unavailable; classic rebuild is required.');
    }
    assertNativeRegistrationShape(moduleId, definition, registrationContract);
    if (runtime.applyingPatch && previous
      && (typeof previous.methods?.[${JSON.stringify(WEVU_NATIVE_DECLARATION_METHOD)}] === 'function')
        !== (typeof definition.methods?.[${JSON.stringify(WEVU_NATIVE_DECLARATION_METHOD)}] === 'function')) {
      const error = new Error('Native slot context participation changed; classic rebuild is required for native component registration.');
      error.code = ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE)};
      throw error;
    }
    definitions.set(moduleId, definition);
    if (typeof refresh === 'function') wevuRefreshes.set(moduleId, refresh);
    if (typeof dispose === 'function') wevuDisposals.set(moduleId, dispose);
    if (runtime.applyingPatch) {
      wevuRefreshGenerations.set(moduleId, (wevuRefreshGenerations.get(moduleId) || 0) + 1);
      for (const instance of [...getInstances(moduleId)]) refreshWevuInstance(instance, moduleId);
      return definition;
    }
    return decorateWevuComponent(definition, moduleId);
  },
  ready: true,
  markInternalNavigation() {
    nativeNavigationInternal = true;
  },
  beginUpdate() {
    rememberTrackedInstances();
    lifecycleSuppressionGeneration++;
    suppressLifecycles = true;
    runtime.beginPatch();
  },
  endUpdate() {
    runtime.endPatch();
    try {
      restoreTrackedInstances();
      reconcileCurrentNativePages();
    }
    finally {
      // 保留页面状态到宿主完成替换生命周期，同时让 show/hide 等实时事件继续运行。
      const generation = ++lifecycleSuppressionGeneration;
      preserveNativeInstanceState = true;
      suppressNativeLifecycleReplay = true;
      suppressLifecycles = false;
      markNativeLifecycleReplayInstances();
      let reconciliationAttempts = 0;
      const finishLifecyclePreservation = () => {
        if (lifecycleSuppressionGeneration !== generation) return;
        reconcileCurrentNativePages();
        const pendingHandoffs = [...nativePageHandoffs.values()].some(value => value.size > 0);
        const pendingUpdates = [...nativeUpdateSnapshots.values()].some(value => value.size > 0);
        if (typeof getCurrentPages === 'function' && (pendingHandoffs || pendingUpdates) && reconciliationAttempts++ < 40) {
          setTimeout(finishLifecyclePreservation, 50);
          return;
        }
        preserveNativeInstanceState = false;
        suppressNativeLifecycleReplay = false;
      };
      setTimeout(finishLifecyclePreservation);
    }
  }
};
const runtimeGlobal = globalThis.wx || globalThis.my || globalThis.swan || globalThis.tt || globalThis.ali || globalThis.hd || globalThis.qq || globalThis.ks || globalThis.zfb || globalThis.jd || globalThis.xhs;
let nativeNavigationInternal = false;
if (runtimeGlobal) {
  for (const name of ['reLaunch', 'redirectTo', 'navigateTo', 'switchTab', 'navigateBack']) {
    const original = runtimeGlobal[name];
    if (typeof original !== 'function' || original.__weappViteStatefulNavigationWrapper) continue;
    const wrapped = function (...args) {
      const internal = nativeNavigationInternal;
      nativeNavigationInternal = false;
      if (!internal) resetNativeStateForNavigation();
      return original.apply(this, args);
    };
    wrapped.__weappViteStatefulNavigationWrapper = true;
    runtimeGlobal[name] = wrapped;
  }
}
if (runtimeGlobal && !runtimeGlobal[bridgeKey]) runtimeGlobal[bridgeKey] = globalThis[bridgeKey];
`

export function createStatefulHmrControlSource(control: StatefulHmrControl): string {
  return `
globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY)}] = ${JSON.stringify(control)};
(() => {
  const control = globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CONTROL_KEY)}];
  const previousClient = globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}];
  let replacedClient = false;
  try {
    const previousState = previousClient?.getTransportState?.();
    replacedClient = Boolean(previousState && previousState.phase !== 'stopped');
  } catch {}
  previousClient?.stop?.();
  if (Number.isInteger(control.outputGeneration)) globalThis.__rolldown_runtime__?.setOutputGeneration(control.outputGeneration);
  const { buildId } = control;
  let retryDelay = 100;
  let version = 0;
  const payloads = [];
  let initialReady = false;
  let phase = 'registering';
  let pendingBatch;
  let classicFallbackRequested = false;
  let requestGeneration = 0;
  let activeRequest;
  let lastRequestError;
  let lastResponse;
  let timer;
  const pulls = new Map();
  // 旧客户端的异步拉取可能在控制脚本重载后才释放，不能用新会话发送它的回执。
  const ownedPayloads = new Set();
  const runtimeMethods = ['prepareUpdate', 'prepareRunnableUpdate', 'ensureRunnable', 'applyPreparedUpdate', 'refetchDropped', 'hasCaughtUpChanges', 'reloadNeeded'];
  let pollDeferred = false;
  const cancelled = new Error('HMR client stopped or replaced');
  const resourceRequests = new Map();
  const reportResource = (action, query, requestVersion = version) => new Promise((resolve, reject) => {
    if (phase === 'stopped' || classicFallbackRequested) return reject(cancelled);
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      resourceRequests.delete(finish);
      if (error) reject(error); else resolve();
    };
    const task = wx.request({
      url: control.url, method: 'POST', timeout: 30000,
      data: { token: control.token, buildId, sessionId, version: requestVersion, action, query },
      success(result) {
        const type = result?.data?.type;
        const statusCode = result?.statusCode;
        if (statusCode === 200 && type === (action === 'pull' ? 'payload-published' : 'acknowledged')) finish();
        else finish(Object.assign(new Error('HMR resource request failed: ' + String(type)), {
          action, type, statusCode, buildId: result?.data?.buildId
        }));
      },
      fail(error) { finish(new Error(String(error?.errMsg || 'HMR resource request failed'))); }
    });
    if (!settled) resourceRequests.set(finish, task);
  });
  const warnReportFailure = (error) => {
    if (error !== cancelled && phase !== 'stopped') console.warn('[weapp-vite] stateful HMR resource report failed', error);
  };
  const sessionId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const cancelScheduledRequest = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };
  const cancelRequests = (reason = cancelled) => {
    requestGeneration++;
    pendingBatch = undefined;
    pollDeferred = false;
    cancelScheduledRequest();
    activeRequest?.abort?.();
    activeRequest = undefined;
    for (const [finish, task] of resourceRequests) { finish(cancelled); task?.abort?.(); }
    for (const pending of pulls.values()) { clearTimeout(pending.timeout); pending.reject(reason); }
    pulls.clear();
    ownedPayloads.clear();
  };
  const registerAgain = (nextBuildId, reason) => {
    phase = 'registering';
    if (nextBuildId && nextBuildId !== buildId) return client.stop();
    cancelRequests(reason);
    version = 0;
    initialReady = false;
    schedule(retryDelay);
    retryDelay = Math.min(1000, retryDelay * 2);
  };
  const finishPull = (query, pending, settle, value) => {
    if (pulls.get(query) !== pending) return;
    clearTimeout(pending.timeout);
    pulls.delete(query);
    settle(value);
    if (pollDeferred && !pulls.size && phase === 'polling' && !globalThis.__rolldown_runtime__?.hasCaughtUpChanges?.()) send('poll');
  };
  const resourceFailed = (query, pending, error) => {
    if (pulls.get(query) !== pending) return;
    const { action, statusCode, type } = error;
    if (statusCode === 410 || type === 'retired') {
      lastResponse = { action, statusCode, type };
      return client.stop();
    }
    if ((statusCode === 202 || statusCode === 409) && type === 'rebuilding') {
      lastResponse = { action, statusCode, type };
      return registerAgain(error.buildId, error);
    }
    finishPull(query, pending, pending.reject, error);
  };
  const schedule = (delay) => {
    cancelScheduledRequest();
    if (classicFallbackRequested || (phase !== 'registering' && phase !== 'polling')) {
      return;
    }
    const expectedPhase = phase;
    const expectedVersion = version;
    timer = setTimeout(() => {
      timer = undefined;
      if (phase !== expectedPhase || version !== expectedVersion) return;
      send(phase === 'registering' ? 'register' : 'poll');
    }, delay);
  };
  const send = (action, failure) => {
    if (phase === 'stopped' || (classicFallbackRequested && action !== 'rebuild')) return;
    if (action === 'poll' && pulls.size) {
      pollDeferred = true;
      return;
    }
    pollDeferred = false;
    const generation = ++requestGeneration;
    activeRequest?.abort?.();
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    const page = pages[pages.length - 1];
    activeRequest = wx.request({
      url: control.url,
      method: 'POST',
      data: { token: control.token, action, buildId, sessionId, version, failure, payloads, initialReady, page: page?.route || page?.__route__ },
      timeout: 30000,
      success(result) {
        if (generation !== requestGeneration) return;
        activeRequest = undefined;
        lastRequestError = undefined;
        const type = result?.data?.type;
        lastResponse = { action, statusCode: result?.statusCode, type };
        if (classicFallbackRequested) {
          const accepted = result?.statusCode === 410
            || (result?.statusCode >= 200 && result?.statusCode < 300 && (type === 'retired' || type === 'rebuilding'));
          if (!accepted) {
            lastRequestError = {
              action,
              errMsg: 'request:fail classic fallback rejected (HTTP ' + String(result?.statusCode) + ', type ' + String(type) + ')',
              statusCode: result?.statusCode,
              type,
            };
            console.error('[weapp-vite] stateful HMR classic fallback request failed', lastRequestError);
          }
          client.stop();
          return;
        }
        if (type === 'error') console.error('[weapp-vite] stateful HMR stopped after a patch error');
        if (action === 'register' && type === 'handoff-pending') { schedule(100); return; }
        if (type === 'retired' || type === 'error' || result?.statusCode === 410) {
          client.stop();
          return;
        }
        if (action === 'register' && type === 'registered') {
          retryDelay = 100;
          initialReady = result.data.ready === true;
          phase = 'polling';
          let hasUnappliedChanges = false;
          try { hasUnappliedChanges = globalThis.__rolldown_runtime__?.hasCaughtUpChanges?.() === true; } catch {}
          if (replacedClient && (pendingBatch || hasUnappliedChanges)) {
            pendingBatch = undefined;
            requestClassicFallback({
              reason: 'runtime-contract',
              message: '宿主替换状态保持 HMR 客户端后，增量载荷可能无法重新执行，改用完整构建。',
            });
            return;
          }
          if (pendingBatch) client.receiveBatch(pendingBatch.meta, pendingBatch.apply);
          else if (globalThis.__rolldown_runtime__?.hasCaughtUpChanges?.()) client.caughtUp();
          else send('poll');
        } else if (type === 'ready') { initialReady = true; send('poll'); }
        else if ((type === 'idle' || type === 'changed') && phase === 'polling') send('poll');
        else if (type === 'batch-published' && phase === 'polling') {
          if (replacedClient) {
            requestClassicFallback({
              reason: 'runtime-contract',
              message: '宿主替换状态保持 HMR 客户端后，增量载荷可能无法重新执行，改用完整构建。',
            });
          }
          else schedule(2000);
        }
        else if (type === 'rebuilding') registerAgain(result.data.buildId);
        else schedule(500);
      },
      fail(error) {
        if (generation !== requestGeneration) return;
        activeRequest = undefined;
        lastRequestError = {
          action,
          errMsg: String(error?.errMsg || ''),
          errno: error?.errno,
        };
        if (classicFallbackRequested) {
          console.error('[weapp-vite] stateful HMR classic fallback request failed', lastRequestError);
          client.stop();
          return;
        }
        schedule(500);
      }
    });
  };
  const requestClassicFallback = (failure) => {
    if (classicFallbackRequested || phase === 'stopped') return;
    classicFallbackRequested = true;
    cancelRequests();
    phase = 'polling';
    send('rebuild', failure);
  };
  const relaunch = () => {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    const page = pages[pages.length - 1];
    const route = page?.route || page?.__route__;
    const complete = () => {
      if (phase !== 'relaunching') return;
      phase = 'polling';
      send('poll');
    };
    if (!route) return complete();
    const query = Object.entries(page?.options || {})
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => encodeURIComponent(key) + '=' + encodeURIComponent(String(value)))
      .join('&');
    globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}]?.markInternalNavigation?.();
    wx.reLaunch({ url: '/' + route + (query ? '?' + query : ''), complete });
  };
  const client = {
    requestClassicFallback,
    lastApply: undefined,
    payloadDelivered(filename, sourceBuildId) {
      if (sourceBuildId !== buildId || classicFallbackRequested || phase === 'stopped') return;
      if (payloads.indexOf(filename) < 0) { payloads.push(filename); schedule(0); }
    },
    getVersion() { return version; },
    getLastApply() { return this.lastApply; },
    getTransportState() {
      return {
        phase,
        version,
        initialReady,
        sessionId,
        pulls: [...pulls.keys()],
        ownedPayloads: [...ownedPayloads],
        replacedClient,
        lastRequestError,
        lastResponse,
      };
    },
    [${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD)}](nativeEntry = false) {
      if (classicFallbackRequested || phase === 'stopped') return false;
      const bridge = globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}];
      const runtime = globalThis.__rolldown_runtime__;
      if (bridge?.ready && typeof bridge.beginUpdate === 'function' && typeof bridge.endUpdate === 'function'
        && runtimeMethods.every(name => typeof runtime?.[name] === 'function')
        && (!nativeEntry || ['installNative', 'takeNativeDefinitions', 'App', 'Page', 'Component'].every(name => typeof bridge[name] === 'function'))) return true;
      console.warn('[weapp-vite] stateful HMR bridge is not ready; rebuilding in classic mode');
      requestClassicFallback({ reason: 'bridge-not-ready' });
      return false;
    },
    reservePayload(query) {
      if (phase !== 'stopped' && !classicFallbackRequested) ownedPayloads.add(query);
    },
    pullPatch(query, reserved = false) {
      if (pulls.has(query)) return pulls.get(query).promise;
      if (!reserved) this.reservePayload(query);
      if (!ownedPayloads.has(query)) return Promise.reject(cancelled);
      let resolve, reject;
      const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
      const pending = { promise, resolve, reject, version, executing: false, timeout: setTimeout(() => {
        finishPull(query, pending, reject, new Error('HMR payload execution timed out'));
      }, 30000) };
      pulls.set(query, pending);
      reportResource('pull', query).catch(error => {
        // 文件可能比发布响应更早执行；此时只由执行回执决定结果。
        if (!pending.executing) resourceFailed(query, pending, error);
      });
      return promise;
    },
    receivePayload(meta, apply) {
      const pending = pulls.get(meta.query);
      if (!pending || pending.executing || meta.buildId !== buildId || meta.sessionId !== sessionId) return;
      pending.executing = true;
      clearTimeout(pending.timeout);
      try {
        apply();
      } catch (error) {
        if (pulls.get(meta.query) !== pending) return;
        reportResource('payload-failed', meta.query, pending.version).catch(warnReportFailure);
        return finishPull(meta.query, pending, pending.reject, error);
      }
      if (pulls.get(meta.query) !== pending) return;
      reportResource('payload-executed', meta.query, pending.version).then(
        () => finishPull(meta.query, pending, pending.resolve),
        error => resourceFailed(meta.query, pending, error)
      );
    },
    releasePayload(query) {
      if (ownedPayloads.delete(query)) reportResource('release', query).catch(warnReportFailure);
    },
    stop() {
      phase = 'stopped';
      cancelRequests();
    },
    reloadNeeded(reason) {
      if (phase === 'stopped' || classicFallbackRequested) return;
      console.warn('[weapp-vite] stateful HMR requires a full reload', reason);
      phase = 'registering';
      cancelRequests();
      send('rebuild');
    },
    caughtUp() {
      if (phase === 'polling' && !classicFallbackRequested) return runUpdate();
    },
    async receiveBatch(meta, apply) {
      if (classicFallbackRequested || phase === 'stopped') return;
      if (meta.sessionId !== undefined && meta.sessionId !== sessionId) return;
      if (phase === 'registering') {
        if (meta.buildId === buildId && meta.fromVersion === version) pendingBatch = { meta, apply };
        return;
      }
      pendingBatch = undefined;
      if (phase !== 'polling') return;
      if (meta.buildId !== buildId || meta.fromVersion !== version) return send('poll');
      return runUpdate(meta, apply);
    }
  };
  const runUpdate = async (meta, apply) => {
    // 通知、动态导入和补拉共享同一轮传播；只有通知能推进传输版本。
    cancelScheduledRequest();
    phase = 'applying';
    const generation = ++requestGeneration;
    activeRequest?.abort?.();
    activeRequest = undefined;
    if (!client[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_RUNTIME_CONTRACT_METHOD)}]()) return;
    const bridge = globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_BRIDGE_KEY)}];
    const runtime = globalThis.__rolldown_runtime__;
    const current = () => generation === requestGeneration && runtime === globalThis.__rolldown_runtime__;
    try {
      const previousPush = runtime.pushedGen;
      apply?.();
      if (!current()) return;
      // 动态导入可能已执行本次通知对应的代次，仍需确认版本，但不能重复执行模块。
      const alreadyApplied = runtime.pushedGen > previousPush && runtime.pushedGen <= runtime.appliedGen;
      let changedIds = alreadyApplied ? [] : meta?.changedIds ?? [];
      for (;;) {
        const prepared = await runtime.prepareRunnableUpdate(changedIds, current);
        if (!current()) return;
        // 只包裹同步模块执行，等网络和执行回执时保留真实输入与生命周期。
        bridge.beginUpdate();
        try {
          client.lastApply = runtime.applyPreparedUpdate(prepared);
          runtime.appliedGen = prepared.generation;
        } finally {
          bridge.endUpdate();
        }
        if (!current()) return;
        await runtime.refetchDropped();
        if (!current()) return;
        if (!runtime.hasCaughtUpChanges()) break;
        changedIds = [];
      }
      if (meta) version = meta.targetVersion;
      phase = meta?.compatible === false ? 'relaunching' : 'polling';
      if (phase === 'relaunching') relaunch();
      else send('poll');
    } catch (error) {
      if (!current()) return;
      const unsupportedRegistration = error?.code === ${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_UNSUPPORTED_REGISTRATION_CODE)};
      if (unsupportedRegistration) console.warn('[weapp-vite] stateful HMR registration requires a classic rebuild', error);
      else console.error('[weapp-vite] stateful HMR patch failed', error);
      const failure = { reason: 'patch-failed', code: unsupportedRegistration ? error.code : undefined, message: String(error?.message || error).slice(0, 4096), stack: typeof error?.stack === 'string' ? error.stack.slice(0, 4096) : undefined };
      if (unsupportedRegistration) return requestClassicFallback(failure);
      phase = 'polling';
      send('rebuild', failure);
    }
  };
  globalThis[${JSON.stringify(WEAPP_VITE_STATEFUL_HMR_CLIENT_KEY)}] = client;
  send('register');
})();
`
}
