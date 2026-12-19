import type { CompilerContext } from '../../context'
import type { AssetSourceSessionOptions } from './assetSession'
import { createAssetSourceSession } from './assetSession'
import { createFileWatcher } from './fileWatcher'

/** 复制资产由过滤后的侧车发现，不把整个目录登记为原生引擎隐式依赖。 */
export function watchAssetSources(config: CompilerContext['configService'], options: AssetSourceSessionOptions) {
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
  let closingErrors: unknown[] | undefined
  watcher.onError((error) => {
    if (closingErrors) {
      closingErrors.push(error)
      return
    }
    session.fail(error)
  })
  let closing: Promise<void> | undefined
  return {
    ready: session.ready,
    close() {
      closing ??= (async () => {
        const errors: unknown[] = []
        closingErrors = errors
        let results: PromiseSettledResult<void>[]
        try {
          results = await Promise.allSettled([
            Promise.resolve().then(() => watcher.close()),
            Promise.resolve().then(() => session.close()),
          ])
        }
        finally {
          closingErrors = undefined
        }
        errors.push(...results.flatMap(result => result.status === 'rejected' ? [result.reason] : []))
        if (errors.length) {
          const unique = [...new Set(errors)]
          throw unique.length === 1 ? unique[0] : new AggregateError(unique, 'Asset watcher cleanup failed', { cause: unique[0] })
        }
      })()
      return closing
    },
  }
}
