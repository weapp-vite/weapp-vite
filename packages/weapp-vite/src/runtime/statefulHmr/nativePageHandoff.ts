export const nativePageHandoffSource = `
const nativePageHandoffs = new Map();
// 开发者工具热更新时会在同一 WebView 换掉页面接收者，局部闭包不属于可序列化的 data。
const pendingWevuBindings = new WeakMap();
function captureWevuBindings(instance) {
  const owner = instance.__wevu?.proxy;
  if (typeof owner?.__wevuCaptureJsxState !== 'function') return;
  try {
    const bindings = owner.__wevuCaptureJsxState();
    if (bindings) return { bindings };
  } catch (error) {
    // 正常卸载不能抛出热更新诊断。只有同一 WebView 真正交接时才需要回退。
    return { error };
  }
}
function refreshWevuReceiver(refresh, instance, snapshot) {
  const saved = pendingWevuBindings.get(instance);
  pendingWevuBindings.delete(instance);
  try {
    if (saved?.error) throw saved.error;
    if (saved) refresh(instance, snapshot, saved.bindings);
    else refresh(instance, snapshot);
  } catch (error) {
    const client = currentHmrClient();
    if (runtime.applyingPatch || error?.code !== unsupportedWevuState || !client?.requestClassicFallback) throw error;
    client.requestClassicFallback({ reason: 'patch-failed', code: error.code, message: error.message });
  }
}
function pageViewId(instance) {
  return instance.__wxWebviewId__ ?? instance.__webviewId__;
}
function pageRoute(instance) {
  return instance.route || instance.is;
}
function captureNativePageHandoffs(moduleId) {
  const handoffs = new Map();
  for (const instance of instances.get(moduleId) || []) {
    const viewId = pageViewId(instance);
    const route = pageRoute(instance);
    const snapshot = instanceSnapshots.get(instance);
    if (typeof viewId === 'number' && route && snapshot) handoffs.set(viewId, { route, snapshot });
  }
  // 生命周期交接只属于被更新的页面模块和当时存活的 WebView。
  if (handoffs.size) nativePageHandoffs.set(moduleId, handoffs);
  else nativePageHandoffs.delete(moduleId);
}
function preserveNativePageHandoff(instance, moduleId) {
  const handoff = nativePageHandoffs.get(moduleId)?.get(pageViewId(instance));
  if (!handoff || handoff.route !== pageRoute(instance) || !instances.get(moduleId)?.has(instance)) return;
  const snapshot = instanceSnapshots.get(instance);
  // DevTools 可能先把活跃页面的数据重置为定义默认值，再派发卸载生命周期。
  // 仅用仍与页面数据一致的快照更新交接，避免把宿主重置误认为用户状态。
  if (snapshot && instanceDataMatches(instance.data, snapshot.data)) handoff.snapshot = snapshot;
}
function restoreNativePageHandoff(instance, moduleId) {
  const handoffs = nativePageHandoffs.get(moduleId);
  const viewId = pageViewId(instance);
  const handoff = handoffs?.get(viewId);
  if (!handoff || handoff.route !== pageRoute(instance) || instances.get(moduleId)?.has(instance)) return;
  // DevTools 可能在补丁结束后先卸载旧页面，再用同一个 WebView 加载替代实例。
  handoffs.delete(viewId);
  if (handoffs.size === 0) nativePageHandoffs.delete(moduleId);
  instanceSnapshots.set(instance, handoff.snapshot);
  restoreInstanceState(instance, moduleId);
  return true;
}
`
