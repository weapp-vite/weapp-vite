function logProgressError(message: string, error: unknown) {
  // eslint-disable-next-line no-console -- 进度回调失败需要可见，但不改变加载结果。
  console.error(message, error)
}

/** 进度回调不阻塞加载；同步异常和异步拒绝都只记录。 */
export function notifyGameProgress<Progress>(listener: (progress: Progress) => void, progress: Progress, failureMessage: string) {
  try {
    // TypeScript 允许返回 Promise 的函数用作 void 回调。
    const result = listener(progress) as void | PromiseLike<unknown>
    if (typeof result?.then === 'function') {
      void Promise.resolve(result).catch(error => logProgressError(failureMessage, error))
    }
  }
  catch (error) {
    logProgressError(failureMessage, error)
  }
}
