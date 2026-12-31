import type { Page } from '@weapp-core/schematics'
import { generateJs } from '@weapp-core/schematics'
import { expectAssignable, expectNotAssignable, expectType } from 'tsd'

expectType<'App({})' | 'Page({})' | 'Component({})'>(generateJs('app'))

expectAssignable<Page>({
  rendererOptions: { skyline: { defaultContentBox: false } },
  singlePage: {},
})
expectNotAssignable<Page>({ rendererOptions: '否' })
expectNotAssignable<Page>({ singlePage: '否' })
