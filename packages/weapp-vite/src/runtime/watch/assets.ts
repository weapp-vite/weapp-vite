import type { BuildTarget, CompilerContext } from '../../context'
import type { PublicAssetOptions } from '../../plugins/asset/publicSources'
import type { ChangeEvent } from '../../types'
import { createAssetSourceSession } from './assetSession'
import { createFileWatcher } from './fileWatcher'

interface AssetWatchOptions {
  target?: BuildTarget
  publicAssets?: PublicAssetOptions
  isModule?: (file: string) => boolean
  onChange: (file: string, event: ChangeEvent) => void
  onError: (error: Error) => void
}

/** 复制资产由过滤后的侧车发现，不把整个目录登记为原生引擎隐式依赖。 */
export function watchAssetSources(config: CompilerContext['configService'], options: AssetWatchOptions) {
  const session = createAssetSourceSession(config, options)
  const watcher = createFileWatcher(config, session.watchTargets, {
    persistent: true,
    ignoreInitial: false,
    ignored: session.shouldIgnore,
  })
  watcher.onChange((changes) => {
    session.push(changes.flatMap(change => change.kind === 'file' ? [{ file: change.file, event: change.event }] : []))
  })
  void watcher.ready.then((state) => {
    if (state === 'closed') {
      session.cancel()
    }
    else {
      session.start()
    }
  }, session.fail)
  watcher.onError(session.fail)
  let closing: Promise<void> | undefined
  return {
    ready: session.ready,
    close() {
      closing ??= (async () => {
        const results = await Promise.allSettled([watcher.close(), session.close()])
        const errors = results.flatMap(result => result.status === 'rejected' ? [result.reason] : [])
        if (errors.length) {
          throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Asset watcher cleanup failed', { cause: errors[0] })
        }
      })()
      return closing
    },
  }
}
