/** 在各组件模块求值时解析基类；无 DOM 的宿主也可以导入运行时。 */
export function resolveHostElementBase(): typeof HTMLElement {
  return (globalThis.HTMLElement ?? class {}) as typeof HTMLElement
}

export function ensureOpenShadowRoot(host: HTMLElement) {
  return host.shadowRoot ?? host.attachShadow({ mode: 'open' })
}

/** 创建时再读取当前文档，不在模块初始化时捕获浏览器全局对象。 */
export function createHostElement<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string) {
  const element = document.createElement(tag)
  if (className !== undefined) {
    element.className = className
  }
  return element
}

/** 仅缺失属性时采用默认值，保留显式空字符串。 */
export function readHostAttribute(element: Element, name: string): string | undefined
export function readHostAttribute(element: Element, name: string, fallback: string): string
export function readHostAttribute(element: Element, name: string, fallback?: string) {
  return element.getAttribute(name) ?? fallback
}
