import { computed, onHide, onScopeDispose, onShow, ref } from 'wevu'

/** 在页面同步 setup 中跟踪 onShow/onHide；首次 onShow 前为 false。 */
export function usePageVisibility() {
  const visible = ref(false)
  let active = true
  onShow(() => {
    if (active) {
      visible.value = true
    }
  })
  onHide(() => {
    if (active) {
      visible.value = false
    }
  })
  onScopeDispose(() => {
    active = false
  })
  return computed(() => visible.value)
}
