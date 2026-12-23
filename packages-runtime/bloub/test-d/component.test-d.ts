import type { Bloub, BloubProps } from '@wevu/bloub'
import { expectAssignable, expectNotAssignable } from 'tsd'

type Props = InstanceType<typeof Bloub>['$props']
expectAssignable<Props>({})
expectAssignable<Props>({ character: 'ghost', state: 'wink', plush: true })
expectAssignable<BloubProps>({ character: 'hoodie', state: 'replying', size: 80 })
expectNotAssignable<Props>({ character: 'unknown' })
expectNotAssignable<Props>({ state: 'loading' })
expectNotAssignable<Props>({ size: '80px' })
expectAssignable<Props>({ preset: { color: '#4FD1C5', expression: 'happy', eyeStyle: 'arc', follow: true }, eyeScale: 0 })
expectAssignable<Props>({ bodySrc: 'body.png', eyeSrc: 'eye.png', animation: { duration: 1800, frames: [{ x: 1 }, { rotate: 5 }] } })
expectNotAssignable<Props>({ eyeStyle: 'unknown' })
expectNotAssignable<Props>({ expression: 'unknown' })
expectNotAssignable<Props>({ animation: { duration: '1s', frames: [] } })
