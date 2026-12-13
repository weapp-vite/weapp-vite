import type { WevuLifecycleHookName } from '@wevu/test-utils'
import type { Ref } from 'wevu'
import {
  flushPromises,
  mount,
  mountComponent,
  mountComposable,
  WEVU_LIFECYCLE_HOOK_NAMES,
  WEVU_ON_BEFORE_UNMOUNT_HOOK,
  WEVU_ON_BEFORE_UPDATE_HOOK,
  WEVU_ON_UPDATED_HOOK,
} from '@wevu/test-utils'
import { wevuSfc } from '@wevu/test-utils/vitest'
import { expectAssignable, expectType } from 'tsd'

const wrapper = mountComposable<{ count: Ref<number>, increment: () => void }, { initial: number }>((props) => {
  return {
    count: { value: props.initial } as Ref<number>,
    increment() {},
  }
}, { props: { initial: 1 } })

expectType<Ref<number>>(wrapper.vm.count)
expectType<number>(wrapper.bindings.count)
expectType<void>(wrapper.bindings.increment())
wrapper.bindings.count = 3
expectType<{ initial: number }>(wrapper.props())
expectType<Record<string, any>>(wrapper.data())
expectType<Record<string, any>>(wrapper.lastSetData())
expectType<void>(wrapper.vm.increment())
expectType<Promise<void>>(wrapper.nextTick())
expectType<Promise<void>>(wrapper.setProps({ initial: 2 }))
expectType<Promise<void>>(wrapper.setData({ count: 2 }))
expectType<unknown[][] | undefined>(wrapper.emitted('change'))
expectType<Promise<void>>(wrapper.triggerHook('onShow'))
expectType<Promise<void>>(wrapper.triggerHook(WEVU_ON_UPDATED_HOOK))
// 旧调用可以从 string 变量传入 hook 名称；类型收窄不能破坏这一形式。
declare const dynamicHookName: string
expectType<Promise<void>>(wrapper.triggerHook(dynamicHookName))
expectAssignable<(name: string, ...args: any[]) => Promise<void>>(wrapper.triggerHook)
expectType<'__wevuOnUpdated'>(WEVU_ON_UPDATED_HOOK)
expectType<'__wevuOnBeforeUpdate'>(WEVU_ON_BEFORE_UPDATE_HOOK)
expectType<'__wevuOnBeforeUnmount'>(WEVU_ON_BEFORE_UNMOUNT_HOOK)
expectAssignable<readonly string[]>(WEVU_LIFECYCLE_HOOK_NAMES)
expectAssignable<WevuLifecycleHookName>(WEVU_LIFECYCLE_HOOK_NAMES[0])
expectType<boolean>(wrapper.isUnmounted)
expectType<Promise<void>>(flushPromises())

interface SfcInstance {
  $props: { count?: number }
  doubled: Ref<number>
  increment: () => void
}
const sfc = {} as new () => SfcInstance
const sfcWrapper = mountComponent(sfc, { props: { count: 2 } })
expectType<Ref<number>>(sfcWrapper.vm.doubled)
expectType<number>(sfcWrapper.bindings.doubled)
expectType<void>(sfcWrapper.vm.increment())
expectType<number>(sfcWrapper.vm.$props.count)
expectType<Promise<void>>(sfcWrapper.setProps({ count: 3 }))
const optionalSfcWrapper = mountComponent(sfc)
expectType<number | undefined>(optionalSfcWrapper.vm.$props.count)

const optionsWrapper = mount<{ label: string }, { label: string }>({
  props: { label: { type: String, default: 'label' } },
  setup: (props: { label: string }) => ({ label: props.label }),
})
expectType<string>(optionsWrapper.vm.label)

const sfcPlugin = wevuSfc({
  async isPage(filename) {
    expectType<string>(filename)
    return filename.endsWith('.page.vue')
  },
})
expectType<'pre'>(sfcPlugin.enforce)
