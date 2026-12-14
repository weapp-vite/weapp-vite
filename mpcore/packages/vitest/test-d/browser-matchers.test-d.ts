import type { MiniProgramLocator, MiniProgramNode } from '@mpcore/test'
import { expectType } from 'tsd'
import { expect } from 'vitest'
import '@mpcore/vitest'
import '@vitest/browser/matchers'

declare const node: MiniProgramNode
declare const element: HTMLElement
declare const locator: MiniProgramLocator

expectType<void>(expect(node).toHaveAttribute('data-kind', 'counter'))
expectType<void>(expect(node).toHaveTextContent(/count/u))
expectType<Promise<void>>(expect(Promise.resolve(node)).resolves.toHaveTextContent(/count/u))
expectType<void>(expect(element).toHaveAttribute('data-count', 2))
expectType<void>(expect(element).toHaveTextContent(2, { normalizeWhitespace: true }))
expectType<Promise<void>>(expect.element(element).toHaveAttribute('data-count', 2))
expectType<Promise<void>>(expect.element(element).toHaveTextContent())
// 与 browser matcher 合并后，这两个 matcher 对 locator 仍声明为同步 R，调用方必须自行 await；
// 其余两个 locator matcher 保持 Promise 声明。
expectType<void>(expect(locator).toHaveAttribute('data-count'))
expectType<void>(expect(locator).toHaveTextContent('count'))
expectType<Promise<void>>(expect(locator).toBeInTheMiniProgram())
expectType<Promise<void>>(expect(locator).toHaveDataset({ kind: 'counter' }))
