import type { RenderPort } from './app/renderFrame'
import type { WevuJsxIslandNode } from './jsxIsland'
import type { IslandTree } from './jsxIslandTree'
import { createComputedEffect, runOutsideEffect, track, trigger } from '../reactivity/core'
import { runtimeInstanceFields } from './app/context'
import { RenderFrameHost } from './app/renderFrame'
import { runTeardownSteps } from './teardown'

type Output = WevuJsxIslandNode | null
type Project = () => Output

/** 依赖仅在各自的岛内收集。普通对象直接求值，不假设它具备响应式通知能力。 */
function createBlock(host: RenderFrameHost) {
  const block = {
    dirty: true,
    value: null as Output,
    project: undefined as Project | undefined,
    run: createComputedEffect<Output>((): Output => block.project!(), {
      lazy: true,
      scheduler() {
        if (host.restoring) {
          return
        }
        block.dirty = true
        trigger(block, 'value')
      },
    }),
  }
  return block
}

type Block = ReturnType<typeof createBlock>

export class IslandBatch {
  private readonly trees: IslandTree[] = []
  private readonly changed: Block[] = []
  private readonly host?: RenderFrameHost
  private readonly blocks?: Map<string, Block>

  constructor(owner: any, multiple = false) {
    const fields = owner?.[runtimeInstanceFields]
    const port: RenderPort | undefined = fields?.renderHost
    if (port) {
      this.host = port.frame ??= new RenderFrameHost(port)
      this.host.dispose()
      if (multiple) {
        this.blocks = fields.islandBlocks ??= new Map()
      }
    }
  }

  add(tree: IslandTree) {
    this.trees.push(tree)
  }

  evaluate(id: string, project: Project) {
    if (!this.blocks) {
      return project()
    }
    let block = this.blocks.get(id)
    if (!block) {
      block = runOutsideEffect(() => createBlock(this.host!))
      this.blocks.set(id, block)
    }
    track(block, 'value')
    if (block.dirty) {
      this.changed.push(block)
      block.project = project
      try {
        block.value = block.run()
        block.dirty = false
      }
      finally {
        block.project = undefined
      }
    }
    return block.value
  }

  publish() {
    if (this.host) {
      this.host.prepare(this)
    }
    else {
      this.install()
      this.commit()
    }
  }

  install() {
    // 先切换所有事件表，再运行可能重入的 ref、生命周期和订阅回调。
    for (const tree of this.trees) {
      tree.install()
    }
  }

  commit() {
    for (const tree of this.trees) {
      tree.detach()
    }
    for (const tree of this.trees) {
      tree.finish()
    }
  }

  suspend() {
    for (const tree of this.trees) {
      tree.suspend()
    }
  }

  abort() {
    for (const block of this.changed) {
      block.dirty = true
      block.value = null
    }
    runTeardownSteps(this.trees.map(tree => () => tree.abort()))
  }
}
