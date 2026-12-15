interface NetworkResult {
  networkAvailable?: boolean
  networkType?: string
}

export interface MiniGameNetworkHost {
  /** 按需读取宿主网络状态，不发起请求探测网络。 */
  getNetworkType?: (options: { success: (result: NetworkResult) => void, fail: () => void }) => void
}

function readOnline(result: NetworkResult | undefined): boolean | undefined {
  if (typeof result?.networkAvailable === 'boolean') {
    return result.networkAvailable
  }
  const type = result?.networkType
  switch (typeof type === 'string' ? type.toLowerCase() : undefined) {
    case 'wifi':
    case '2g':
    case '3g':
    case '4g':
    case '5g':
    case 'wwan':
      return true
    case 'none':
    case 'notreachable':
      return false
  }
}

export function createGameNetwork(host: MiniGameNetworkHost, isStopped: () => boolean) {
  type Result = boolean | undefined
  let pending: { promise: Promise<Result>, resolve: (value: Result) => void } | undefined

  return {
    getNetworkStatus(): Promise<Result> {
      if (isStopped()) {
        return Promise.resolve(undefined)
      }
      if (pending) {
        return pending.promise
      }
      let resolve!: (value: Result) => void
      const promise = new Promise<Result>((finish) => {
        resolve = finish
      })
      const query = { promise, resolve }
      pending = query
      function finish(value: Result) {
        if (pending === query) {
          pending = undefined
          resolve(value)
        }
      }
      try {
        const get = host.getNetworkType
        // 自定义宿主读取查询方法时，可能同步停止当前游戏。
        if (pending !== query) {
          return promise
        }
        if (get) {
          get.call(host, {
            success(result) {
              if (pending === query) {
                finish(readOnline(result))
              }
            },
            fail: () => finish(undefined),
          })
        }
        else {
          finish(undefined)
        }
      }
      catch {
        finish(undefined)
      }
      return promise
    },
    dispose() {
      const query = pending
      pending = undefined
      query?.resolve(undefined)
    },
  }
}
