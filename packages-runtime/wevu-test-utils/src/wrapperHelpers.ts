import type { UnwrappedBindings } from './types'
import { isRef, nextTick } from 'wevu'

/**
 * 创建 setup 绑定的解包视图。
 *
 * 读取 ref/computed 时返回其 value，写入时回写到对应 ref；
 * 非 ref 键保持直接读写，与 setup 返回值共享同一份状态。
 * `__` 前缀键属于运行时内部状态（如 `useCssVars` 注入的 CSS 变量），
 * 枚举、读取和写入都不可见；严格模式下写入会抛 TypeError。
 */
export function createUnwrappedBindings<Bindings extends Record<string, any>>(
  resolveSource: () => Record<string, any> | undefined,
): UnwrappedBindings<Bindings> {
  const isPublicKey = (key: string) => !key.startsWith('__')

  return new Proxy(Object.create(null) as Record<string, any>, {
    get(_target, key) {
      if (typeof key !== 'string' || !isPublicKey(key)) {
        return undefined
      }
      const value = resolveSource()?.[key]
      return isRef(value) ? value.value : value
    },
    set(_target, key, value) {
      if (typeof key !== 'string' || !isPublicKey(key)) {
        return false
      }
      const source = resolveSource()
      if (!source) {
        return false
      }
      const current = source[key]
      if (isRef(current)) {
        current.value = value
      }
      else {
        source[key] = value
      }
      return true
    },
    has(_target, key) {
      if (typeof key !== 'string' || !isPublicKey(key)) {
        return false
      }
      const source = resolveSource()
      return Boolean(source && key in source)
    },
    ownKeys() {
      const source = resolveSource()
      return source
        ? Reflect.ownKeys(source).filter((key): key is string => typeof key === 'string' && isPublicKey(key))
        : []
    },
    getOwnPropertyDescriptor(_target, key) {
      if (typeof key !== 'string' || !isPublicKey(key)) {
        return undefined
      }
      const source = resolveSource()
      if (!source || !(key in source)) {
        return undefined
      }
      return {
        configurable: true,
        enumerable: true,
        get: () => {
          const value = resolveSource()?.[key]
          return isRef(value) ? value.value : value
        },
      }
    },
  }) as UnwrappedBindings<Bindings>
}

/** 返回顶层浅拷贝：改写返回对象的顶层字段不会写回宿主，嵌套对象仍共享引用。 */
export function snapshotRecord<T extends Record<string, any>>(source: T | undefined): T {
  return { ...(source ?? {}) } as T
}

export interface SetDataRecorder {
  readonly calls: Record<string, any>[]
  recordHostPayload: (payload: Record<string, any>) => void
  recordWrapperPayload: (payload: Record<string, any>) => void
  last: () => Record<string, any>
}

/**
 * 记录 setData 历史与最近一笔载荷。
 *
 * runtime 调度可能把不存在的路径中间对象展开成嵌套对象，所以
 * wrapper.setData() 在等待调度后再用自己的入参覆盖“最近一笔”，
 * 让 lastSetData() 保留调用时的路径键；组件内部 this.setData()
 * 仍记录 runtime 实际交给宿主的载荷。setDataCalls 保持原有记录不变。
 */
export function createSetDataRecorder(): SetDataRecorder {
  const calls: Record<string, any>[] = []
  let latest: Record<string, any> | undefined
  return {
    calls,
    recordHostPayload(payload) {
      calls.push({ ...payload })
      latest = { ...payload }
    },
    recordWrapperPayload(payload) {
      latest = { ...payload }
    },
    last() {
      return latest ? { ...latest } : {}
    },
  }
}

/**
 * 等待 Wevu 调度队列与一轮宏任务落定。
 *
 * @vue/test-utils 的 flushPromises 只用一次宏任务收尾；这里在让出
 * setTimeout(0) 之前先 await nextTick，让 Wevu 调度队列先行落定。
 * 用于 triggerHook / setData / emitted 之后统一收尾。
 */
export async function flushPromises(): Promise<void> {
  await nextTick()
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })
}
