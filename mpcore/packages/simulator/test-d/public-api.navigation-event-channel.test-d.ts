import type {
  HeadlessPageInstance,
  HeadlessWx,
  HeadlessWxEmptyEventChannel,
  HeadlessWxEventChannel,
  HeadlessWxNavigateOption,
  HeadlessWxNavigateToOption,
  HeadlessWxNavigateToSuccessResult,
} from '..'
import { expectError, expectType } from 'tsd'

declare const wx: HeadlessWx
declare const page: HeadlessPageInstance
const listener = (id: string, count: number) => `${id}:${count}`

const options: HeadlessWxNavigateToOption = {
  url: '/pages/detail/index',
  events: { reply: listener },
  success(result) {
    expectType<HeadlessWxNavigateToSuccessResult>(result)
    expectType<string>(result.errMsg)
    expectType<HeadlessWxEventChannel>(result.eventChannel)
    expectType<void>(result.eventChannel.emit('message', 'item', 2))
  },
}
wx.navigateTo(options)
const legacyOptions: HeadlessWxNavigateOption = {
  url: options.url,
  success(result) { expectType<void>(result) },
}
wx.navigateTo(legacyOptions)
wx.navigateTo({
  url: legacyOptions.url,
  success(result) { expectType<HeadlessWxNavigateToSuccessResult>(result) },
})

const opener = page.getOpenerEventChannel()
expectType<HeadlessWxEventChannel | HeadlessWxEmptyEventChannel>(opener)
if (opener.on) {
  expectType<void>(opener.on('message', listener))
  expectType<void>(opener.once('message', listener))
  expectType<void>(opener.off('message', listener))
  expectType<void>(opener.off('message'))
  expectError(opener.on('message', 'not a listener'))
}
expectError(wx.redirectTo({ url: options.url, events: { reply: listener } }))
