import type { DomNodeLike } from '../runtime/render/types'
import { getFoldedComponentRoot, getNativeNodeOwner } from './componentEvent'
import { getInspectionChildren } from './inspectionTree'
import { getProjectedSlotParent } from './renderPass'

export interface SelectorQueryNode extends DomNodeLike {
  children?: SelectorQueryNode[]
  parent?: SelectorQueryNode
  rendered: DomNodeLike
  scope?: SelectorQueryNode
  scopeId?: string
  shadowHost?: SelectorQueryNode
  templateRoot?: SelectorQueryNode
  projectionIndex?: number
}

function linkTemplate(host: SelectorQueryNode, root: SelectorQueryNode, scopeId: string) {
  // 模板与宿主没有普通父边，只有 >>> 可越过这里。
  root.shadowHost = host
  root.scope = root
  root.scopeId = scopeId
  host.templateRoot = root
}

function makeQueryNode(target: DomNodeLike, rendered: DomNodeLike, scope?: SelectorQueryNode): SelectorQueryNode {
  return { attribs: target.attribs, data: target.data, dataset: target.dataset, name: target.name, type: target.type, rendered, scope }
}

export function findSelectorQueryScope(node: DomNodeLike, scopeId: string, includeUnprojected = false): DomNodeLike | undefined {
  const folded = getFoldedComponentRoot(node)
  if (folded && (folded.scopeId === scopeId || folded.hosts.some((host, index) =>
    index < folded.hosts.length - 1 && getNativeNodeOwner(host)?.scopeId === scopeId))) {
    return node
  }
  const children = includeUnprojected ? getInspectionChildren(node) : node.children
  for (const child of children ?? []) {
    const match = findSelectorQueryScope(child, scopeId, includeUnprojected)
    if (match) {
      return match
    }
  }
}

/** 按声明关系查询，仍使用原渲染节点计算布局和读取原生状态。 */
export function createSelectorQueryRoot(renderedRoot: DomNodeLike, scopeId?: string | null) {
  const hosts = new Map<DomNodeLike, SelectorQueryNode>()
  let scopedRoot: SelectorQueryNode | undefined

  const visit = (rendered: DomNodeLike, parent?: SelectorQueryNode): SelectorQueryNode | undefined => {
    const projection = parent && getProjectedSlotParent(rendered)
    if (projection) {
      parent = hosts.get(projection.parent)
      if (!parent) {
        return undefined
      }
    }

    let host: SelectorQueryNode | undefined
    let first: SelectorQueryNode | undefined

    const folded = getFoldedComponentRoot(rendered)
    if (folded) {
      // 事件元数据保留从内到外的宿主；查询索引必须按从外到内重建。
      for (let index = folded.hosts.length - 1; index >= 0; index--) {
        const original = folded.hosts[index]!
        const node = makeQueryNode(original, rendered, parent?.scope)
        if (host) {
          const ownerScopeId = getNativeNodeOwner(original)!.scopeId
          linkTemplate(host, node, ownerScopeId)
          if (scopeId === ownerScopeId) {
            scopedRoot = node
          }
        }
        else {
          first = node
        }
        hosts.set(original, node)
        host = node
      }
    }
    const node: SelectorQueryNode = folded
      ? rendered.name === 'page'
        // 每份模板的 synthetic page 只是内部容器，不是可查询的组件节点。
        ? { rendered, type: 'root' }
        : makeQueryNode({ ...folded.target, name: rendered.name, data: rendered.data, type: rendered.type }, rendered)
      : makeQueryNode(rendered, rendered, parent?.scope)
    if (folded && host) {
      linkTemplate(host, node, folded.scopeId)
      if (scopeId === folded.scopeId) {
        scopedRoot = node
      }
    }
    const declaredNode = first ?? node
    if (parent) {
      declaredNode.parent = parent
      declaredNode.projectionIndex = projection?.index
      ;(parent.children ??= []).push(declaredNode)
    }
    for (const child of rendered.children ?? []) {
      visit(child, node)
    }
    return declaredNode
  }

  const root = visit(renderedRoot)
  // 具名插槽可改变显示顺序，但查询中的兄弟顺序取决于调用处的声明。
  for (const host of hosts.values()) {
    host.children?.sort((left, right) => left.projectionIndex! - right.projectionIndex!)
  }
  return scopeId ? scopedRoot : root
}
