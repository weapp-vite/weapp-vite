/// <reference types="miniprogram-api-typings" />

export { Button, createNativeComponent, Input, Slot, Text, View } from './components'
export type { NativeComponentProps } from './components'
export { registerReactApp, registerReactPage } from './entry'
export type { ReactEventPhase } from './event'
export {
  useHide,
  useLaunch,
  useLoad,
  usePageScroll,
  usePullDownRefresh,
  useReachBottom,
  useReady,
  useRouter,
  useShareAppMessage,
  useShareTimeline,
  useShow,
  useUnload,
} from './lifecycle'
export type { PageParams, PageRouter } from './lifecycle'
export { createReactMiniProgramRoot } from './renderer'
export type { ReactMiniProgramRoot, ReactMiniProgramRootOptions } from './renderer'
export type {
  HostEventHandler,
  HostProps,
  MiniProgramEventLike,
  MiniProgramHostProps,
  MiniProgramPageAdapter,
  SerializedHostNode,
} from './types'
