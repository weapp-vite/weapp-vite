import type { FindByWaitOptions, MiniProgramLocator, MiniProgramMatcherResult, MiniProgramNode, MiniProgramRenderResult } from '@mpcore/test'
import { defaultNormalizeText, mpcoreMatchers } from '@mpcore/test'
import { expectError, expectType } from 'tsd'

declare const result: MiniProgramRenderResult
declare const locator: MiniProgramLocator
declare const node: MiniProgramNode

expectType<string>(defaultNormalizeText('  Hello   World  '))

expectType<MiniProgramLocator>(result.getByTestId('counter'))
expectType<MiniProgramLocator>(result.getByTestId(/counter/u))
expectType<MiniProgramLocator>(result.getByAttribute('data-kind', 'counter'))
expectType<MiniProgramLocator>(result.getByRole('button', { name: /增加/u }))
expectType<MiniProgramLocator>(result.getByRole('checkbox', { checked: true, name: 'Agree' }))
expectType<MiniProgramLocator>(result.getBySelector('[data-testid="counter"]'))
expectType<MiniProgramLocator>(result.getByText(/count/u))
expectType<MiniProgramLocator>(result.getByText('count', { exact: false }))
expectType<MiniProgramLocator>(result.getByLabel('Name'))
expectType<MiniProgramLocator>(result.getByLabelText('Name'))
expectType<MiniProgramLocator>(result.getByPlaceholder('Type here'))
expectType<MiniProgramLocator>(result.getByPlaceholderText('Type here'))
expectType<MiniProgramLocator>(result.getByAltText('Profile'))
expectType<MiniProgramLocator>(result.getByTitle('Avatar title'))
expectType<MiniProgramLocator>(result.getByDisplayValue('prefilled'))

expectType<string[]>(node.classes())
expectType<boolean>(node.classes('primary'))
expectType<boolean>(node.exists())
expectType<boolean>(node.isConnected)
expectType<string>(node.text())
expectType<string>(node.textContent)

const waitOptions: FindByWaitOptions = { timeout: 100 }
expectType<Promise<MiniProgramNode>>(result.screen.findByText('done'))
expectType<Promise<MiniProgramNode>>(result.screen.findByText('done', { exact: false }, waitOptions))
expectType<Promise<MiniProgramNode>>(result.screen.findByText('done', 500))
expectType<Promise<MiniProgramNode[]>>(result.screen.findAllByText('done', { exact: false }, waitOptions))
expectType<Promise<MiniProgramNode>>(result.screen.findByTestId('done', waitOptions))

expectType<MiniProgramLocator>(locator.first())
expectType<MiniProgramLocator>(locator.last())
expectType<MiniProgramLocator>(locator.nth(1))
expectType<MiniProgramLocator>(locator.getByRole('button', { name: '增加' }))
expectType<MiniProgramLocator>(locator.getByRole('button', { name: '增加', includeHidden: false }))
expectType<MiniProgramLocator>(locator.getByRole('button', { name: '增加', hidden: true }))
expectType<MiniProgramLocator>(locator.getByLabel('Name'))
expectType<MiniProgramLocator>(locator.getByPlaceholder('Type here'))
expectError(locator.nth('first'))

expectType<Promise<void>>(locator.click())
expectType<Promise<void>>(locator.tap())
expectType<Promise<void>>(locator.setValue('edited'))
expectType<Promise<void>>(locator.input('edited'))
expectType<Promise<void>>(locator.fill('edited'))
expectType<Promise<void>>(locator.change('edited'))
expectType<Promise<void>>(locator.blur())
expectType<Promise<void>>(locator.trigger('input', { value: 'edited' }))
expectType<Promise<void>>(locator.waitFor())
expectType<Promise<void>>(locator.waitFor({ state: 'detached', timeout: 100 }))
expectError(locator.waitFor({ state: 'visible' }))

expectType<Promise<MiniProgramNode>>(locator.element())
expectType<Promise<MiniProgramNode>>(locator.findElement())
expectType<Promise<MiniProgramNode>>(locator.findElement({ timeout: 100 }))
expectType<Promise<MiniProgramNode>>(locator.findElement({ strict: false, timeout: 100 }))
expectType<Promise<MiniProgramNode[]>>(locator.elements())
expectType<Promise<number>>(locator.count())
expectType<Promise<string>>(locator.text())
expectType<Promise<string>>(locator.textContent())
// 声明沿用基线 `string`（与 queryBy* 的既有约定一致）；属性缺失时运行时返回 `undefined`。
expectType<Promise<string>>(locator.attr('data-kind'))
expectType<Promise<string>>(locator.getAttribute('data-kind'))

expectType<Promise<MiniProgramMatcherResult>>(mpcoreMatchers.toBeInTheMiniProgram(locator))
expectType<Promise<MiniProgramMatcherResult>>(mpcoreMatchers.toHaveAttribute(locator, 'data-kind', 'counter'))
expectType<Promise<MiniProgramMatcherResult>>(mpcoreMatchers.toHaveDataset(locator, { kind: 'counter' }))
expectType<Promise<MiniProgramMatcherResult>>(mpcoreMatchers.toHaveTextContent(locator, /count/u))
