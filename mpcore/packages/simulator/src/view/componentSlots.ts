import type { DomNodeLike, RuntimeRenderScope, RuntimeSlotContent } from '../runtime/render/types'
import type { TemplateRenderState } from './templateRuntime'
import { selectConditionalChildren } from './conditionalChildren'
import { interpolateTemplateText } from './templateText'
import { wxsScopeData } from './wxs'

export function slotNameInScope(raw: string | undefined, scope: RuntimeRenderScope) {
  if (!raw?.includes('{{')) {
    return raw?.trim() || 'default'
  }
  return interpolateTemplateText(raw, wxsScopeData(scope), true).trim() || 'default'
}

type ExpandLoop = (node: DomNodeLike, scope: RuntimeRenderScope) => {
  node: DomNodeLike
  scope: RuntimeRenderScope
  instanceSuffix: string
}[]

export function collectComponentSlots(
  componentNode: DomNodeLike,
  scope: RuntimeRenderScope,
  ownerJsonPath: string,
  ownerFilePath: string,
  instancePath: string,
  templateRenderState: TemplateRenderState<DomNodeLike>,
  expandLoop: ExpandLoop,
  evaluateCondition: (node: DomNodeLike, scope: RuntimeRenderScope) => boolean,
) {
  const slots = new Map<string, RuntimeSlotContent[]>()
  let declarationIndex = 0
  function add(name: string, node: DomNodeLike, scope: RuntimeRenderScope, instancePath: string) {
    let entries = slots.get(name)
    if (!entries) {
      slots.set(name, entries = [])
    }
    entries.push({ node, scope, instancePath, declarationIndex: declarationIndex++, ownerFilePath, ownerJsonPath, templateRenderState })
  }
  function collect(children: DomNodeLike[], scope: RuntimeRenderScope, parentPath: string) {
    // 先在声明顺序中选择 if/else，不能按投影名称拆散一组兄弟分支。
    for (const { node, index } of selectConditionalChildren(children, node => evaluateCondition(node, scope))) {
      const raw = node.attribs?.slot
      const bound = raw?.includes('{{')
      const path = `${parentPath}/slot-${bound ? 'bound' : raw?.trim() || 'default'}/node-${index}`
      if (node.name === 'block' && raw === undefined) {
        // 无目标名的 block 只组织结构；子节点仍是当前宿主的插槽声明。
        if (node.attribs?.['wx:for']) {
          for (const entry of expandLoop(node, scope)) {
            collect(node.children ?? [], entry.scope, path + entry.instanceSuffix)
          }
        }
        else {
          collect(node.children ?? [], scope, path)
        }
      }
      else if (bound && node.attribs?.['wx:for']) {
        for (const entry of expandLoop(node, scope)) {
          // 此副本已进入单项作用域，投影和未投影生命周期均不得再次展开循环。
          delete entry.node.attribs!['wx:for']
          add(slotNameInScope(raw, entry.scope), entry.node, entry.scope, path + entry.instanceSuffix)
        }
      }
      else {
        add(slotNameInScope(raw, scope), node, scope, path)
      }
    }
  }
  collect(componentNode.children ?? [], scope, instancePath)
  for (const key of Object.keys(componentNode.attribs ?? {})) {
    const prefix = 'generic:scoped-slots-'
    if (key.startsWith(prefix)) {
      const name = key.slice(prefix.length)
      const inherited = scope.slots?.get(name)
      if (name && inherited?.length && !slots.has(name)) {
        slots.set(name, inherited)
      }
    }
  }
  if (componentNode.name?.startsWith('scoped-slots-') && !slots.has('default')) {
    const inherited = scope.slots?.get(componentNode.name.slice('scoped-slots-'.length))
    if (inherited?.length) {
      slots.set('default', inherited)
    }
  }
  return slots
}
