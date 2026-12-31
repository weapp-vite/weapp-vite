import type { ComputedRef } from '../../reactivity'
import type { RenderPort } from './renderFrame'
import { WEVU_JSX_ISLAND_DATA_KEY } from '@weapp-core/constants'
import { createComputedEffect, track, trigger } from '../../reactivity/core'
import { markAsRef } from '../../reactivity/ref'

interface ComputedOptions {
  renderHost?: RenderPort
  includeComputed: boolean
  setDataStrategy: 'diff' | 'patch'
}

export function createComputedAccessors(options: ComputedOptions) {
  const computedRefs: Record<string, ComputedRef<any>> = Object.create(null)
  const computedSetters: Record<string, (value: any) => void> = Object.create(null)
  const dirtyComputedKeys = new Set<string>()

  const createTrackedComputed = <T>(
    key: string,
    getter: () => T,
    setter?: (value: T) => void,
  ): ComputedRef<T> => {
    let value: T
    let dirty = true
    let runner!: () => T
    const port = key === WEVU_JSX_ISLAND_DATA_KEY ? options.renderHost : undefined
    if (port) {
      port.invalidate = () => {
        dirty = true
        if (options.setDataStrategy === 'patch') {
          dirtyComputedKeys.add(key)
        }
      }
    }
    const obj: any = {
      get value() {
        track(obj, 'value')
        if (dirty && !port?.frame?.waiting) {
          value = runner()
          dirty = false
        }
        return value
      },
      set value(nextValue: T) {
        if (!setter) {
          throw new Error('计算属性是只读的')
        }
        setter(nextValue)
      },
    }
    markAsRef(obj)
    runner = createComputedEffect(getter, {
      lazy: true,
      scheduler: () => {
        if (port) {
          if (port.frame?.restoring) {
            return
          }
          // 在宿主 flush 时统一求值；列表 splice 中间态不应挂载组件或提交监听器。
          port.invalidate!()
          trigger(obj, 'value')
          return
        }
        if (!dirty) {
          const previousValue = value
          const nextValue = runner()
          value = nextValue
          dirty = false
          if (!Object.is(previousValue, nextValue)) {
            if (options.setDataStrategy === 'patch' && options.includeComputed) {
              dirtyComputedKeys.add(key)
            }
            trigger(obj, 'value')
          }
        }
      },
    })
    return obj as ComputedRef<T>
  }

  const computedProxy = new Proxy(
    {},
    {
      get(_target, key: string | symbol) {
        if (typeof key === 'string' && computedRefs[key]) {
          return computedRefs[key].value
        }
        return undefined
      },
      has(_target, key: string | symbol) {
        return typeof key === 'string' && Boolean(computedRefs[key])
      },
      ownKeys() {
        return Object.keys(computedRefs)
      },
      getOwnPropertyDescriptor(_target, key: string | symbol) {
        if (typeof key === 'string' && computedRefs[key]) {
          return {
            configurable: true,
            enumerable: true,
            value: computedRefs[key].value,
          }
        }
        return undefined
      },
    },
  )

  return {
    computedRefs,
    computedSetters,
    dirtyComputedKeys,
    createTrackedComputed,
    computedProxy,
  }
}
