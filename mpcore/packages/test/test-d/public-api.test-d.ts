import type { HeadlessSession, HeadlessTestingSessionHandle } from '@mpcore/simulator'
import type { MiniProgramNode, MiniProgramScreen } from '@mpcore/test'
import {
  artifactFromProject,
  createTestProject,
  createWxMock,
  wechat,
} from '@mpcore/test'
import { expectAssignable, expectType } from 'tsd'

const project = createTestProject({
  artifact: artifactFromProject('/project'),
  configureSession: (session) => {
    expectType<HeadlessSession>(session)
    session.callWxMethod('setStorageSync', 'seed', 'value')
  },
  host: createWxMock(),
  onSessionCreated: (session) => {
    expectType<HeadlessTestingSessionHandle>(session)
    expectType<Promise<unknown>>(session.send('Page.getData'))
  },
  platform: wechat(),
})

expectType<Promise<void>>(project.close())
expectType<ReturnType<typeof project.renderPage>>(project.renderPage('/pages/index/index?from=test'))
expectType<ReturnType<typeof project.renderComponent>>(project.renderComponent('components/counter/index', {
  properties: { value: 1 },
  slots: { default: '<text>counter</text>' },
}))

declare const result: Awaited<ReturnType<typeof project.renderComponent>>
// emitted 新增无参重载后，仍兼容基线单参函数签名。
expectAssignable<(eventName: string) => unknown[]>(result.emitted)
declare const pageResult: Awaited<ReturnType<typeof project.renderPage>>
expectAssignable<(eventName: string) => unknown[]>(pageResult.emitted)
const nested = result.screen.within(result.screen.getByTestId('counter'))
expectType<Promise<void>>(result.user.tap(nested.getByRole('button')))
expectType<Promise<void>>(result.user.input(nested.getByRole('textbox'), 'edited'))

// locator 功能只增不改：screen 的字符串 test id、数字第二参 find 与数值 timeout 保持可用。
declare const legacyScreen: MiniProgramScreen
expectType<MiniProgramNode>(legacyScreen.getByTestId('counter'))
expectType<Promise<MiniProgramNode>>(legacyScreen.findByText('missing', 20))
expectType<Promise<MiniProgramNode[]>>(legacyScreen.findAllByRole('button', {}, 20))
expectType<Promise<MiniProgramNode>>(legacyScreen.findByAttribute('data-kind', 'counter', 20))
// queryBy* 的声明类型沿用基线（运行时无命中返回 null，但索引推断未带 undefined）。
expectType<MiniProgramNode>(legacyScreen.queryByAttribute('data-kind', /counter/u))
