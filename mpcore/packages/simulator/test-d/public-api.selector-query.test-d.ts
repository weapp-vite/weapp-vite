import type {
  HeadlessSelectorQueryResolverOptions,
  HeadlessWxSelectorQuery,
  HeadlessWxSelectorQueryBoundingClientRectResult,
  HeadlessWxSelectorQueryScrollOffsetResult,
} from '..'
import { expectAssignable, expectError, expectType } from 'tsd'
import { createPageInstance, executeSelectorQueryRequests } from '..'

const options: HeadlessSelectorQueryResolverOptions = {
  page: createPageInstance('/pages/index/index', {}),
  root: { type: 'root', children: [] },
  scopeId: 'page:pages/index/index/component',
  windowInfo: {
    pixelRatio: 1,
    screenWidth: 375,
    screenHeight: 667,
    windowWidth: 375,
    windowHeight: 667,
    statusBarHeight: 20,
    safeArea: { left: 0, top: 20, right: 375, bottom: 667, width: 375, height: 647 },
    safeAreaInsets: { left: 0, top: 20, right: 0, bottom: 0 },
  },
}

expectAssignable<unknown[]>(executeSelectorQueryRequests([], options))
expectError(executeSelectorQueryRequests([], { ...options, scopeId: 42 }))

declare const query: HeadlessWxSelectorQuery
query.select('.item').boundingClientRect((rect) => {
  expectType<HeadlessWxSelectorQueryBoundingClientRectResult | null>(rect)
  if (rect) {
    expectType<string>(rect.id)
    expectType<Record<string, unknown>>(rect.dataset)
    expectType<number>(rect.width)
  }
})
query.selectAll('.item').boundingClientRect((rects) => {
  expectType<HeadlessWxSelectorQueryBoundingClientRectResult[]>(rects)
})
query.select('.item').scrollOffset((offset) => {
  expectType<HeadlessWxSelectorQueryScrollOffsetResult | null>(offset)
  if (offset) {
    expectType<string>(offset.id)
    expectType<Record<string, unknown>>(offset.dataset)
    expectType<number>(offset.scrollTop)
  }
})
query.selectAll('.item').scrollOffset((offsets) => {
  expectType<HeadlessWxSelectorQueryScrollOffsetResult[]>(offsets)
})
query.selectViewport().boundingClientRect((rect) => {
  expectType<number>(rect.height)
  expectError(rect.id)
})
query.selectViewport().scrollOffset((offset) => {
  expectType<number>(offset.scrollLeft)
  expectError(offset.dataset)
})
