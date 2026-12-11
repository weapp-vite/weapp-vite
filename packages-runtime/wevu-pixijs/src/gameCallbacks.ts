function logCallbackError(message: string, error: unknown) {
  // eslint-disable-next-line no-console -- 回调失败需要可见，但不改变操作结果。
  console.error(message, error)
}

/** 通知时不阻塞任务；同步异常和异步拒绝都只记录。 */
export function notifyGameCallback<Value>(listener: (value: Value) => void, value: Value, failureMessage: string) {
  try {
    // TypeScript 允许返回 Promise 的函数用作 void 回调。
    const result = listener(value) as void | PromiseLike<unknown>
    if (typeof result?.then === 'function') {
      void Promise.resolve(result).catch(error => logCallbackError(failureMessage, error))
    }
  }
  catch (error) {
    logCallbackError(failureMessage, error)
  }
}
