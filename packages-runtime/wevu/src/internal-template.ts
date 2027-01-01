import type { WevuJsxVNode } from './jsxTypes'
import { normalizeClass, normalizeStyle, resolvePropValue } from './runtime/template'

export { normalizeClass, normalizeStyle, resolvePropValue }

/** 与 class/style 共用模板入口，避免 JSX 运行时把独立的模板分包拉入主运行时。 */
export function normalizeProps(props: WevuJsxVNode['props']) {
  if (props?.class != null && typeof props.class !== 'string') {
    props.class = normalizeClass(props.class)
  }
  if (props?.style != null && typeof props.style !== 'string') {
    props.style = normalizeStyle(props.style)
  }
  return props
}
