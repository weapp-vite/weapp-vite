import type { ComputedRef } from 'wevu'
import { useNetworkStatus, usePageVisibility, useWindowSize } from '@wevu/hooks'
import { expectError, expectType } from 'tsd'

const visible = usePageVisibility()
expectType<ComputedRef<boolean>>(visible)
expectError(visible.value = false)

const { width, height, stop, isSupported } = useWindowSize()
expectType<ComputedRef<number | undefined>>(width)
expectType<ComputedRef<number | undefined>>(height)
expectType<() => void>(stop)
expectType<boolean>(isSupported)
expectError(width.value = 320)

const { isOnline, networkType } = useNetworkStatus()
expectType<ComputedRef<boolean | undefined>>(isOnline)
expectType<ComputedRef<string | undefined>>(networkType)
expectError(networkType.value = 'wifi')
