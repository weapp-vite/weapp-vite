import {
  WEVU_HOOKS_KEY,
  WEVU_ON_BEFORE_UNMOUNT_HOOK,
  WEVU_ON_BEFORE_UPDATE_HOOK,
  WEVU_ON_UPDATED_HOOK,
} from '@weapp-core/constants'

// 与 wevu runtime 注册 hook 时使用的键保持一致；Vue 对齐名（onMounted 等）
// 由 wevu 映射到这些键，triggerHook() 只接受 runtime 实际可派发的名称。
export const WEVU_LIFECYCLE_HOOK_NAMES = [
  'onLaunch',
  'onPageNotFound',
  'onUnhandledRejection',
  'onThemeChange',
  'onMemoryWarning',
  'onShow',
  'onLoad',
  'onHide',
  'onUnload',
  'onReady',
  'onPullDownRefresh',
  'onReachBottom',
  'onPageScroll',
  'onRouteDone',
  'onTabItemTap',
  'onResize',
  'onMoved',
  'onAttached',
  'onDetached',
  'onError',
  'onSaveExitState',
  'onShareAppMessage',
  'onShareTimeline',
  'onAddToFavorites',
  WEVU_ON_UPDATED_HOOK,
  WEVU_ON_BEFORE_UPDATE_HOOK,
  WEVU_ON_BEFORE_UNMOUNT_HOOK,
] as const

export type WevuLifecycleHookName = (typeof WEVU_LIFECYCLE_HOOK_NAMES)[number]

/**
 * 校验 triggerHook() 的 hook 名称。
 *
 * runtime 的 callHookList 对未知名称会静默返回，这里提前失败，
 * 避免用例误以为生命周期已经触发。runtime 实际注册的键始终允许，
 * 这样 wevu 新增生命周期时不会误伤原本可派发的 hook。
 */
export function assertWevuLifecycleHookName(name: string, hookHost?: Record<string, any>) {
  const registered = hookHost?.[WEVU_HOOKS_KEY] as Record<string, unknown> | undefined
  if (registered && Object.hasOwn(registered, name)) {
    return
  }
  if (!(WEVU_LIFECYCLE_HOOK_NAMES as readonly string[]).includes(name)) {
    throw new Error(
      `triggerHook() 收到未知的生命周期 hook: "${name}"。可用值: ${WEVU_LIFECYCLE_HOOK_NAMES.join(', ')}`,
    )
  }
}
