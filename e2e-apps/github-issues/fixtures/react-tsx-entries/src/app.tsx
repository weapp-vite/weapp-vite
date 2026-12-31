import { useHide, useLaunch, useShow } from '@weapp-vite/react'
import { recordLifecycle } from './lifecycle-log'

export default function App() {
  useLaunch(() => recordLifecycle('app:launch'))
  useShow(() => recordLifecycle('app:show'))
  useHide(() => recordLifecycle('app:hide'))
  return null
}
