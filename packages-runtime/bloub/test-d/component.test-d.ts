import type { Bloub, BloubProps } from '@wevu/bloub'
import { expectAssignable, expectNotAssignable } from 'tsd'

type Props = InstanceType<typeof Bloub>['$props']
expectAssignable<Props>({})
expectAssignable<Props>({ character: 'ghost', state: 'wink', plush: true })
expectAssignable<BloubProps>({ character: 'hoodie', state: 'replying', size: 80 })
expectNotAssignable<Props>({ character: 'unknown' })
expectNotAssignable<Props>({ state: 'loading' })
expectNotAssignable<Props>({ size: '80px' })
