/** Wevu JSX island 使用的内部节点结构。 */
export interface WevuJsxVNode {
  children?: unknown
  props?: Record<string, unknown> | null
  type: unknown
}

/** 动态岛的插槽是本次渲染传入的内容，与静态模板的插槽存在性标记相互独立。 */
export interface WevuJsxContext {
  attrs: Record<string, unknown>
  slots: Record<string, (...args: unknown[]) => unknown[]>
  emit: (name: string, ...args: unknown[]) => void
  expose: (value?: Record<string, unknown>) => void
}
