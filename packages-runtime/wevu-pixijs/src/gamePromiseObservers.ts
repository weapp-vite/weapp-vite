interface PromiseObserver {
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
}

/** 每个共享 Promise 只挂一组订阅；移除订阅后，底层工作不再持有该调用。 */
export function createGamePromiseObservers() {
  const pending = new WeakMap<Promise<unknown>, Set<PromiseObserver>>()
  function subscribersFor(request: Promise<unknown>) {
    const existing = pending.get(request)
    if (existing) {
      return existing
    }
    // 此作用域只含共享任务与订阅表，不捕获首个调用方的回调。
    const subscribers = new Set<PromiseObserver>()
    pending.set(request, subscribers)
    void request.then((value) => {
      pending.delete(request)
      subscribers.forEach(observer => observer.resolve(value))
      subscribers.clear()
    }, (error) => {
      pending.delete(request)
      subscribers.forEach(observer => observer.reject(error))
      subscribers.clear()
    })
    return subscribers
  }

  function subscribe<T>(request: Promise<T>, resolve: (value: T) => void, reject: (error: unknown) => void): () => void {
    const subscribers = subscribersFor(request)
    // 同一 Promise 的订阅只能收到它自身的值；按 Promise 键擦除类型。
    const observer = { resolve: resolve as (value: unknown) => void, reject }
    subscribers.add(observer)
    return () => {
      subscribers.delete(observer)
    }
  }

  function hasSubscribers(request: Promise<unknown>): boolean {
    return !!pending.get(request)?.size
  }

  return { subscribe, hasSubscribers }
}
