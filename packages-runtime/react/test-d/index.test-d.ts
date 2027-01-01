import type {
  HostEventHandler,
  MiniProgramPageAdapter,
  NativeComponentProps,
  PageRouter,
  ReactMiniProgramRoot,
  ReactMiniProgramRootOptions,
} from '@weapp-vite/react'
import type { MiniProgramHostProps as PublishedHostProps } from '@weapp-vite/react/types'
import type { ReactElement } from 'react'
import { Button, createNativeComponent, createReactMiniProgramRoot, Slot, Text, useLaunch, useLoad, usePageScroll, useRouter, useShareAppMessage, useShareTimeline, useShow, View } from '@weapp-vite/react'
import { View as ComponentView } from '@weapp-vite/react/components'
import { expectAssignable, expectError, expectType } from 'tsd'

const adapter: MiniProgramPageAdapter = {
  setData() {},
}
const options: ReactMiniProgramRootOptions = {
  renderMode: 'static-bindings',
}
const root = createReactMiniProgramRoot(adapter, options)
root.dispatchEvent({ type: 'tap' })
root.dispatchEvent({ type: 'tap' }, 'capture')
root.dispatchEvent({ type: 'tap' }, 'bubble')

expectType<ReactMiniProgramRoot>(root)
expectAssignable<HostEventHandler>(() => {})
expectAssignable<ReactElement>(View({ children: 'view' }))
expectAssignable<ReactElement>(Text({ children: 'text' }))
expectAssignable<ReactElement>(Button({ children: 'button' }))
expectAssignable<ReactElement>(Slot({}))
expectAssignable<ReactElement>(ComponentView({ children: 'subpath' }))
expectAssignable<PublishedHostProps>({ children: ComponentView({ children: 'typed child' }) })

interface NativeCardProps {
  label: string
  onValueChange?: HostEventHandler
}

const NativeCard = createNativeComponent<NativeCardProps>('native-card')
expectAssignable<ReactElement>(NativeCard({
  children: 'slot content',
  label: 'typed',
  onValueChange() {},
}))
expectAssignable<NativeComponentProps<NativeCardProps>>({ label: 'typed' })
expectAssignable<NativeComponentProps<NativeCardProps>>({
  className: 'card',
  id: 'native-card',
  label: 'typed',
})

expectType<PageRouter>(useRouter())
expectType<string | undefined>(useRouter().params.id)
useLoad(params => expectType<string | undefined>(params.id))
useLaunch(options => expectType<string>(options.path))
useShow(() => {})
expectError(useLoad((params: { id: number }) => params.id))
usePageScroll(({ scrollTop }) => expectType<number>(scrollTop))
useShareAppMessage(({ from }) => ({ title: from, promise: Promise.resolve({ path: '/pages/index/index' }) }))
useShareAppMessage(() => {})
useShareTimeline(() => ({ query: 'id=1' }))
expectError(useShareAppMessage(() => ({ title: 1 })))
expectError(useShareTimeline(() => 'title'))
