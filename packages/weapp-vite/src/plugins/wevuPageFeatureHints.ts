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

// 普通依赖占多数；合并字面量匹配，避免为每个候选分别扫描整个模块。
const PAGE_FEATURE_RE = new RegExp([...WEVU_RUNTIME_MODULE_HINTS, ...PAGE_FEATURE_HOOK_HINTS]
  .map(hint => hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  .join('|'))

export function mayNeedWevuPageFeatureAnalysis(code: string) {
  return PAGE_FEATURE_RE.test(code)
}
