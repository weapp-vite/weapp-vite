import type { HostProps, MiniProgramPageAdapter } from '../types'
import type { HostRendererBackend } from './backend'
import type { HostNode, HostParent } from './nodes'
import { WEAPP_REACT_ROOT_DATA_KEY, WEAPP_REACT_SLOTS_DATA_KEY } from '@weapp-core/constants'
import { HostElement } from './nodes'
import { hasSerializedPropChanges } from './serialization'
import { hasStaticBindingChanges, readStaticBindingFields, readStaticSlot, StaticBindingState } from './staticBindings'

export type { HostRendererBackend } from './backend'
export { HostElement, HostText } from './nodes'
export type { HostNode, HostParent } from './nodes'
export { hasSerializedPropChanges } from './serialization'
export type HostRenderMode = 'static-bindings' | 'tree'

export class HostRoot {
  readonly children: HostNode[] = []
  readonly renderMode: HostRenderMode
  private dirtyNodes = new Set<HostNode>()
  private dirtyStructures = new Set<HostParent>()
  private mounted = false
  private nodeId = 0
  private nodes = new Map<string, HostNode>()
  private pendingFlush = false
  private readonly adapter: MiniProgramPageAdapter
  readonly backend: HostRendererBackend | undefined
  private readonly staticBindings = new StaticBindingState()
  private staticMismatch: Error | undefined
  private unmounting = false

  constructor(adapter: MiniProgramPageAdapter, renderMode: HostRenderMode = 'tree', backend?: HostRendererBackend) {
    this.adapter = adapter
    this.renderMode = renderMode
    this.backend = backend
  }

  createElement(type: string) {
    return this.backend?.createElement(type)
  }

  createText(value: string) {
    return this.backend?.createText(value)
  }

  private nativeParent(parent: HostParent) {
    return parent instanceof HostRoot ? this.backend?.container : parent.nativeNode
  }

  private isAncestor(ancestor: HostParent, descendant: HostParent) {
    let current: HostParent | null = descendant
    while (current instanceof HostElement) {
      current = current.parent
      if (current === ancestor) {
        return true
      }
    }
    return false
  }

  attachChild(parent: HostParent, child: HostNode, before?: HostNode, notify = true) {
    if (child === before && parent.children.includes(child)) {
      return
    }
    const previousParent = child.parent
    let destinationCovered = false
    if (previousParent) {
      const previousIndex = previousParent.children.indexOf(child)
      if (previousIndex >= 0) {
        previousParent.children.splice(previousIndex, 1)
        if (notify && previousParent !== parent) {
          destinationCovered = this.isAncestor(previousParent, parent)
          if (!this.isAncestor(parent, previousParent)) {
            this.markStructure(previousParent)
          }
        }
      }
    }
    child.parent = parent
    const index = before ? parent.children.indexOf(before) : -1
    const nativeParent = this.nativeParent(parent)
    if (before && index >= 0) {
      parent.children.splice(index, 0, child)
      if (nativeParent && child.nativeNode && before.nativeNode) {
        this.backend?.insertBefore(nativeParent, child.nativeNode, before.nativeNode)
      }
    }
    else {
      parent.children.push(child)
      if (nativeParent && child.nativeNode) {
        this.backend?.appendChild(nativeParent, child.nativeNode)
      }
    }
    if (notify && !destinationCovered) {
      this.markStructure(parent)
    }
  }

  removeNativeChild(parent: HostParent, child: HostNode) {
    const nativeParent = this.nativeParent(parent)
    if (nativeParent && child.nativeNode) {
      this.backend?.removeChild(nativeParent, child.nativeNode)
    }
  }

  beginUnmount() {
    this.unmounting = true
  }

  assertStaticTemplateValid() {
    if (!this.staticMismatch) {
      return
    }
    const error = this.staticMismatch
    this.staticMismatch = undefined
    throw error
  }

  createElementSid(props: HostProps) {
    return this.renderMode === 'static-bindings' && !this.backend ? readStaticSlot(props) : this.nextSid()
  }

  nextSid() {
    this.nodeId += 1
    return `r${this.nodeId}`
  }

  register(node: HostNode) {
    if (!this.backend && this.renderMode === 'static-bindings' && node instanceof HostElement && this.nodes.has(node.sid)) {
      throw new Error(`static template slot 冲突：${node.sid}`)
    }
    this.nodes.set(node.sid, node)
  }

  unregisterTree(node: HostNode) {
    this.nodes.delete(node.sid)
    if (node.nativeNode) {
      this.backend?.disposeNode(node.nativeNode)
    }
    if (node instanceof HostElement) {
      node.children.forEach(child => this.unregisterTree(child))
    }
  }

  getNode(sid: string) {
    return this.nodes.get(sid)
  }

  append(child: HostNode) {
    this.attachChild(this, child)
  }

  insertBefore(child: HostNode, before: HostNode) {
    this.attachChild(this, child, before)
  }

  remove(child: HostNode) {
    const index = this.children.indexOf(child)
    if (index < 0) {
      return
    }
    this.children.splice(index, 1)
    child.parent = null
    this.removeNativeChild(this, child)
    this.unregisterTree(child)
    this.markStructure(this)
  }

  clear() {
    for (const child of this.children) {
      this.removeNativeChild(this, child)
      this.unregisterTree(child)
    }
    this.children.length = 0
    this.markStructure(this)
  }

  markNode(node: HostNode) {
    if (this.backend) {
      return
    }
    this.dirtyNodes.add(node)
    this.scheduleFlush()
  }

  markElementProps(element: HostElement, previous: HostProps, next: HostProps) {
    if (this.backend) {
      return
    }
    if (this.renderMode === 'static-bindings') {
      this.staticBindings.markProps(element, previous, next)
      this.scheduleFlush()
      return
    }
    this.markNode(element)
  }

  markStaticText(element: HostElement) {
    if (this.backend) {
      return
    }
    this.staticBindings.markField(element, 'text')
    this.scheduleFlush()
  }

  markStructure(parent: HostParent) {
    if (this.backend) {
      return
    }
    if (this.renderMode === 'static-bindings') {
      // React 不会为空字符串创建文本节点，文本在空与非空之间切换时会增删子节点，但模板结构不变。
      if (parent instanceof HostElement && readStaticBindingFields(parent.props).includes('text')) {
        this.markStaticText(parent)
        return
      }
      if (this.mounted && !this.unmounting) {
        this.scheduleFlush()
        this.staticMismatch = new Error('static template 运行时结构发生变化，需要切换 dynamic island fallback')
      }
      return
    }
    this.dirtyStructures.add(parent)
    this.scheduleFlush()
  }

  private scheduleFlush() {
    if (this.pendingFlush) {
      return
    }
    this.pendingFlush = true
    Promise.resolve().then(() => {
      this.flush()
      // 同步渲染和事件派发已自行抛出；这里只会报告原生事件之外的更新产生的错误。
      this.assertStaticTemplateValid()
    })
  }

  private pathOf(target: HostParent | HostNode): string | undefined {
    if (target instanceof HostRoot) {
      return 'root'
    }
    const parent = target.parent
    if (!parent) {
      return undefined
    }
    const parentPath = this.pathOf(parent)
    const index = parent.children.indexOf(target)
    return parentPath && index >= 0 ? `${parentPath}.cn[${index}]` : undefined
  }

  private hasStructuralAncestor(node: HostNode) {
    let parent = node.parent
    while (parent) {
      if (this.dirtyStructures.has(parent)) {
        return true
      }
      parent = parent instanceof HostElement ? parent.parent : null
    }
    return false
  }

  snapshot() {
    return {
      cn: this.children.map(child => child.serialize()),
    }
  }

  shouldNotifyPropUpdate(previous: HostProps, next: HostProps) {
    if (this.backend) {
      return true
    }
    return this.renderMode === 'static-bindings'
      ? hasStaticBindingChanges(previous, next)
      : hasSerializedPropChanges(previous, next)
  }

  private staticElements() {
    return Array.from(this.nodes.values()).filter((node): node is HostElement => node instanceof HostElement)
  }

  private flushStaticBindings() {
    if (this.staticMismatch) {
      this.staticBindings.clear()
      return
    }
    if (!this.mounted) {
      this.mounted = true
      this.staticBindings.clear()
      this.adapter.setData({ [WEAPP_REACT_SLOTS_DATA_KEY]: this.staticBindings.snapshot(this.staticElements()) })
      return
    }
    const payload = this.staticBindings.takePayload()
    if (Object.keys(payload).length > 0 && !this.unmounting) {
      this.adapter.setData(payload)
    }
  }

  flush() {
    this.pendingFlush = false
    if (this.backend) {
      this.backend.flush()
      return
    }
    if (this.renderMode === 'static-bindings') {
      this.flushStaticBindings()
      return
    }
    if (!this.mounted) {
      this.mounted = true
      this.dirtyNodes.clear()
      this.dirtyStructures.clear()
      this.adapter.setData({ [WEAPP_REACT_ROOT_DATA_KEY]: this.snapshot() })
      return
    }

    const payload: Record<string, unknown> = {}
    for (const parent of this.dirtyStructures) {
      const path = this.pathOf(parent)
      if (path) {
        payload[`${path}.cn`] = parent.children.map(child => child.serialize())
      }
    }
    for (const node of this.dirtyNodes) {
      if (this.hasStructuralAncestor(node)) {
        continue
      }
      const path = this.pathOf(node)
      if (path) {
        payload[path] = node.serialize()
      }
    }

    this.dirtyNodes.clear()
    this.dirtyStructures.clear()
    if (Object.keys(payload).length > 0) {
      this.adapter.setData(payload)
    }
  }
}
