import type { HeadlessTestingLogicalNode, HeadlessTestingNodeHandle, HeadlessTestingPageHandle } from '@mpcore/simulator'
import type { MiniProgramScreen } from './screen'
import { hasMiniProgramEventBinding } from '@mpcore/simulator'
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

/** 与模拟器派发器共享同一套绑定解析（含捕获阶段），避免“找得到目标但派发器认为没有绑定”的分歧。 */
function findEventBindingTarget(
  node: HeadlessTestingLogicalNode,
  eventName: string,
  includeDescendants: boolean,
): HeadlessTestingLogicalNode | null {
  if (hasMiniProgramEventBinding(node.attrs, eventName)) {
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

/** locator 动作里只有 tap 沿祖先冒泡；input / change / blur 在宿主上不向祖先传播。 */
function hasAncestorTapBinding(screen: MiniProgramScreen, nodeId: string) {
  return screen.ancestorElements(nodeId)
    .some(node => hasMiniProgramEventBinding(node.attrs, 'tap'))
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
  const requireBinding = options.requireBinding !== false
  // tap 沿祖先冒泡：祖先声明了可执行绑定（含捕获阶段）时直接在匹配节点上派发，由原生路径执行。
  const handledByAncestor = requireBinding
    && !target
    && eventName === 'tap'
    && Boolean(root.nodeId)
    && hasAncestorTapBinding(context.screen, root.nodeId!)
  if (!target && !handledByAncestor && requireBinding) {
    // tap 还检查了祖先路径，诊断信息需与实际检查范围一致。
    const ancestorNote = eventName === 'tap' ? ' or its ancestors' : ''
    throw new Error(isComponentHost(root)
      ? `No ${eventName} binding was found on ${describeNode(root)}, its descendants${ancestorNote} in the mini-program tree.`
      : `No ${eventName} binding was found on ${describeNode(root)}${ancestorNote}; descendant bindings are resolved only for component host anchors.`)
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
