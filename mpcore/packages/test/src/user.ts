import type { HeadlessTestingNodeHandle, HeadlessTestingPageHandle } from '@mpcore/simulator'
import type { MiniProgramNode, MiniProgramScreen } from './screen'
import { findMiniProgramNodeHandle, resolveMiniProgramInteractionTarget } from './interactions'

export class MiniProgramUser {
  constructor(
    private readonly page: HeadlessTestingPageHandle,
    private readonly screen: MiniProgramScreen,
    private readonly settle: () => Promise<void>,
  ) {}

  private async finish() {
    await this.settle()
    await this.screen.refresh()
  }

  private async dispatch(
    node: MiniProgramNode,
    eventName: string,
    invoke: (handle: HeadlessTestingNodeHandle) => Promise<unknown>,
  ) {
    // 有声明绑定时解析到真实绑定节点；没有时回落到节点自身，保留 navigator、
    // form-type 与原生表单值编辑等宿主行为（与统一解析层引入前一致）。
    const target = await resolveMiniProgramInteractionTarget(
      { page: this.page, screen: this.screen },
      node,
      eventName,
      { requireBinding: false },
    )
    await invoke(target.handle)
    await this.finish()
  }

  private async dispatchDirect(
    node: MiniProgramNode,
    invoke: (handle: HeadlessTestingNodeHandle) => Promise<unknown>,
  ) {
    const handle = await findMiniProgramNodeHandle(this.page, node.nodeId)
    if (!handle) {
      throw new Error('The mini-program node is no longer available for interaction.')
    }
    await invoke(handle)
    await this.finish()
  }

  async tap(node: MiniProgramNode, event: Record<string, any> = {}) {
    await this.dispatch(node, 'tap', handle => handle.tap(event))
  }

  async input(node: MiniProgramNode, value: string, event: Record<string, any> = {}) {
    await this.dispatch(node, 'input', handle => handle.input(value, event))
  }

  async change(node: MiniProgramNode, value: string, event: Record<string, any> = {}) {
    await this.dispatch(node, 'change', handle => handle.change(value, event))
  }

  async blur(node: MiniProgramNode, value?: string, event: Record<string, any> = {}) {
    await this.dispatch(node, 'blur', handle => handle.blur(value, event))
  }

  async trigger(node: MiniProgramNode, eventName: string, event: Record<string, any> = {}) {
    // 与 locator.trigger() 一致：原始派发只作用于传入节点，不重定向到后代绑定。
    await this.dispatchDirect(node, handle => handle.trigger(eventName, event))
  }
}
