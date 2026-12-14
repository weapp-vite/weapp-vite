import type { MiniProgramScreen } from './index'
import { createMiniProgramTreeSnapshot } from '../snapshot/tree'
import { implicitRole } from './helpers'

export class MiniProgramNode {
  constructor(
    private readonly owner: MiniProgramScreen,
    readonly nodeId: string,
  ) {}

  private get current() {
    return this.owner.resolveNode(this.nodeId)
  }

  get attributes() {
    return { ...this.current.attrs }
  }

  get dataset() {
    return Object.fromEntries(
      Object.entries(this.current.attrs)
        .filter(([key]) => key.startsWith('data-'))
        .map(([key, value]) => [
          key.slice('data-'.length).replace(/-([a-z])/g, (_match, char: string) => char.toUpperCase()),
          value,
        ]),
    )
  }

  /** DOM 风格存在性字段，与 `exists()` 完全一致。 */
  get isConnected() {
    return this.owner.hasNode(this.nodeId)
  }

  get role() {
    return implicitRole(this.current)
  }

  get tagName() {
    return this.current.tag
  }

  /** DOM 风格文本字段，与 `text()` 读取完全一致。 */
  get textContent() {
    return this.current.text
  }

  classes(): string[]
  classes(className: string): boolean
  classes(className?: string) {
    const classes = (this.current.attrs.class ?? '').split(/\s+/u).filter(Boolean)
    return className === undefined ? classes : classes.includes(className)
  }

  exists() {
    return this.owner.hasNode(this.nodeId)
  }

  text() {
    return this.current.text
  }

  /**
   * 读取逻辑树属性。声明类型沿用基线 `string`；
   * 属性缺失时运行时返回 `undefined`，`toHaveAttribute` 的存在性判断依赖该语义。
   */
  getAttribute(name: string) {
    return this.current.attrs[name]
  }

  /** 返回当前节点的稳定语义树，卸载后的节点不能生成快照。 */
  snapshot() {
    return createMiniProgramTreeSnapshot(this.current)
  }
}
