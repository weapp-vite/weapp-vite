export const nativePageHandoffSource = `
const nativePageHandoffs = new Map();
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
