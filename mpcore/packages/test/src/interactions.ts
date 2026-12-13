import type { HeadlessTestingLogicalNode, HeadlessTestingNodeHandle, HeadlessTestingPageHandle } from '@mpcore/simulator'
import type { MiniProgramScreen } from './screen'
import { resolveMiniProgramEventBinding } from '@mpcore/simulator'
import { MiniProgramNode } from './screen'

export interface MiniProgramInteractionContext {
  page: HeadlessTestingPageHandle
  screen: MiniProgramScreen
}

export interface MiniProgramInteractionTarget {
  handle: HeadlessTestingNodeHandle
  node: MiniProgramNode
}

function xpathLiteral(value: string) {
  if (!value.includes('\'')) {
    return `'${value}'`
  }
  if (!value.includes('"')) {
    return `"${value}"`
  }
  return `concat(${value.split('\'').map((part, index) => index === 0 ? `'${part}'` : `"'", '${part}'`).join(', ')})`
}

/** 与模拟器派发器共享同一套绑定解析，避免“找得到目标但派发器认为没有绑定”的分歧。 */
function hasMiniProgramEventBinding(node: HeadlessTestingLogicalNode, eventName: string) {
  return Boolean(resolveMiniProgramEventBinding(node.attrs, eventName)?.method)
}

function findEventBindingTarget(
  node: HeadlessTestingLogicalNode,
  eventName: string,
  includeDescendants: boolean,
): HeadlessTestingLogicalNode | null {
  if (hasMiniProgramEventBinding(node, eventName)) {
    return node
  }
  if (!includeDescendants) {
    return null
  }
  for (const child of node.children) {
    if (child.type !== 'element') {
      continue
    }
    const target = findEventBindingTarget(child, eventName, true)
    if (target) {
      return target
    }
  }
  return null
}

/** 只有组件宿主锚点（组件根节点）才把交互解析到后代绑定；普通节点不会静默重定向。 */
function isComponentHost(node: HeadlessTestingLogicalNode) {
  return Boolean(node.component)
}

function describeNode(node: HeadlessTestingLogicalNode) {
  const attributes = Object.entries(node.attrs)
    .filter(([name]) => !name.startsWith('data-sim-'))
    .slice(0, 6)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('')
  return `<${node.tag ?? 'unknown'}${attributes}>`
}

export async function findMiniProgramNodeHandle(page: HeadlessTestingPageHandle, nodeId: string) {
  const handles = await page.getElementsByXpath(`//*[@data-sim-node=${xpathLiteral(nodeId)}]`)
  return handles[0] ?? null
}

export async function resolveMiniProgramInteractionTarget(
  context: MiniProgramInteractionContext,
  node: MiniProgramNode,
  eventName: string,
  options: { requireBinding?: boolean } = {},
): Promise<MiniProgramInteractionTarget> {
  let root: HeadlessTestingLogicalNode
  try {
    root = context.screen.resolveNode(node.nodeId)
  }
  catch {
    throw new Error('The mini-program node is no longer available for interaction.')
  }

  const target = findEventBindingTarget(root, eventName, isComponentHost(root))
  if (!target && options.requireBinding !== false) {
    throw new Error(isComponentHost(root)
      ? `No ${eventName} binding was found on ${describeNode(root)} or its descendants in the mini-program tree.`
      : `No ${eventName} binding was found on ${describeNode(root)}; descendant bindings are resolved only for component host anchors.`)
  }

  const resolved = target ?? root
  const nodeId = resolved.nodeId
  if (!nodeId) {
    throw new Error('The mini-program interaction target has no runtime node id.')
  }

  const handle = await findMiniProgramNodeHandle(context.page, nodeId)
  if (!handle) {
    throw new Error('The mini-program node is no longer available for interaction.')
  }

  return {
    handle,
    node: resolved === root ? node : new MiniProgramNode(context.screen, nodeId),
  }
}
