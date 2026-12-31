import type { SetDataCommitState } from './setData/commitTracker'
import { queueJob } from '../../scheduler'

export interface PreparedRender {
  install: () => void
  commit: () => void
  abort: () => void
  suspend: () => void
}

/** 挂载器仅暴露当前账本与失效入口，具体事务由 JSX 首次求值时按需创建。 */
export interface RenderPort {
  ledger?: SetDataCommitState
  collecting?: boolean
  invalidate?: () => void
  frame?: RenderFrameHost
}

/** 渲染事务只消费已有 setData 账本，不另判定宿主完成时机。等待确认时合并后续的脏信号。 */
export class RenderFrameHost {
  private pending?: PreparedRender
  waiting?: () => void
  restoring = false
  private queued = false

  constructor(private port: RenderPort) {}

  private restore(run: () => void) {
    this.restoring = true
    try {
      run()
    }
    finally {
      this.restoring = false
    }
  }

  prepare(frame: PreparedRender) {
    this.pending = frame
    if (!this.port.collecting) {
      this.restore(() => frame.suspend())
    }
  }

  defer() {
    if (!this.waiting) {
      return false
    }
    // enableDeferredSetData 会同步放弃缓冲帧，不能等待微任务才解除首帧屏障。
    if (!this.port.ledger!.pending) {
      this.queued = false
      this.waiting()
      return false
    }
    this.queued = true
    return true
  }

  settle(retry: () => void) {
    const frame = this.pending
    if (!frame) {
      return
    }
    const ledger = this.port.ledger!
    const revision = ledger.revision
    const finish = () => {
      if (ledger.disposed || this.pending !== frame) {
        return
      }
      if (this.queued) {
        this.queued = false
        queueJob(retry)
      }
      this.waiting = undefined
      if (ledger.committedRevision === revision && !ledger.needsFullSnapshot) {
        this.pending = undefined
        this.restore(() => frame.install())
        frame.commit()
      }
      else {
        this.dispose()
      }
    }
    if (!ledger.pending) {
      finish()
    }
    else {
      this.waiting = finish
      this.restore(() => frame.suspend())
      void ledger.commitPromise.then(finish)
    }
  }

  dispose() {
    const frame = this.pending
    this.pending = undefined
    this.waiting = undefined
    this.queued = false
    if (frame) {
      this.port.invalidate!()
      this.restore(() => frame.abort())
    }
  }
}
