import type { Ref as VueRef, ShallowRef as VueShallowRef } from '@vue/reactivity'

/** 保持 Vue Ref 的品牌和读写泛型，不加载模板或宿主声明。 */
export type Ref<T = any, S = T> = VueRef<T, S>
export type ShallowRef<T = any, S = T> = VueShallowRef<T, S>

export type ComputedGetter<T> = () => T
export type ComputedSetter<T> = (value: T) => void

/**
 * 计算属性的缓存比较配置。
 *
 * 传入比较器后，依赖变化会先重新计算结果，仅在比较器判定结果变化时通知消费者。
 */
export interface ComputedOptions<T> {
  equals?: (previousValue: T, nextValue: T) => boolean
}

export interface WritableComputedOptions<T> extends ComputedOptions<T> {
  get: ComputedGetter<T>
  set: ComputedSetter<T>
}
