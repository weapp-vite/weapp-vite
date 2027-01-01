import { WEAPP_VITE_RUNTIME_VIRTUAL_IDS } from '@weapp-core/constants'

const WEVU_RUNTIME_MODULE_HINTS = [
  '\'wevu\'',
  '"wevu"',
  '\'wevu/internal-runtime\'',
  '"wevu/internal-runtime"',
  ...Object.values(WEAPP_VITE_RUNTIME_VIRTUAL_IDS)
    .flatMap(moduleId => [`'${moduleId}'`, `"${moduleId}"`]),
]

const PAGE_FEATURE_HOOK_HINTS = [
  'onPageScroll',
  'onPullDownRefresh',
  'onReachBottom',
  'onRouteDone',
  'onTabItemTap',
  'onResize',
  'onShareAppMessage',
  'onShareTimeline',
  'onAddToFavorites',
  'onSaveExitState',
]

// 运行时模块保留两侧引号，生命周期沿用子串提示。无状态表达式可以在多份源码间重复使用。
const PAGE_FEATURE_HINT_RE = new RegExp([...WEVU_RUNTIME_MODULE_HINTS, ...PAGE_FEATURE_HOOK_HINTS]
  .map(hint => hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|'))

export function mayNeedWevuPageFeatureAnalysis(code: string) {
  return PAGE_FEATURE_HINT_RE.test(code)
}
