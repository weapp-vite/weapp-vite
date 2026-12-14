import type { MiniProgramLocator } from './locator'
import type { MiniProgramNode } from './screen'
import type { MiniProgramEmissionSource, MiniProgramMatcherResult } from './types'

type MatcherResult = MiniProgramMatcherResult | Promise<MiniProgramMatcherResult>

function isMiniProgramLocator(value: unknown): value is MiniProgramLocator {
  return Boolean(value) && typeof (value as MiniProgramLocator).element === 'function'
}

function presenceResult(node: MiniProgramNode | undefined): MiniProgramMatcherResult {
  const pass = node?.exists() === true
  return {
    message: () => pass
      ? 'Expected node not to be present in the mini-program tree.'
      : 'Expected node to be present in the mini-program tree.',
    pass,
  }
}

async function locatorPresence(locator: MiniProgramLocator): Promise<MiniProgramMatcherResult> {
  const matches = await locator.elements()
  if (matches.length > 1) {
    // 存在性断言同样要求唯一命中；交给 element() 生成与其他读取入口一致的严格命中错误。
    return presenceResult(await locator.element())
  }
  return presenceResult(matches[0])
}

export function toBeInTheMiniProgram(node: MiniProgramNode): MiniProgramMatcherResult
export function toBeInTheMiniProgram(locator: MiniProgramLocator): Promise<MiniProgramMatcherResult>
export function toBeInTheMiniProgram(node: MiniProgramNode | MiniProgramLocator): MatcherResult {
  if (isMiniProgramLocator(node)) {
    // 读取命中列表而不是 element()，无命中时返回失败结果，使 `.not` 表示“节点不存在”。
    return locatorPresence(node)
  }
  return presenceResult(node)
}

export function toHaveTextContent(node: MiniProgramNode, expected?: string | number | RegExp, options?: { normalizeWhitespace: boolean }): MiniProgramMatcherResult
export function toHaveTextContent(locator: MiniProgramLocator, expected?: string | number | RegExp, options?: { normalizeWhitespace: boolean }): Promise<MiniProgramMatcherResult>
export function toHaveTextContent(node: MiniProgramNode | MiniProgramLocator, expected?: string | number | RegExp, options?: { normalizeWhitespace: boolean }): MatcherResult {
  if (isMiniProgramLocator(node)) {
    return node.element().then(resolved => toHaveTextContent(resolved, expected, options))
  }
  const actual = options?.normalizeWhitespace ? node.text().replace(/\s+/gu, ' ').trim() : node.text()
  if (expected instanceof RegExp) {
    expected.lastIndex = 0
  }
  const pass = expected === undefined
    ? actual.length > 0
    : expected instanceof RegExp ? expected.test(actual) : actual.includes(String(expected))
  return {
    message: () => expected === undefined
      ? `Expected mini-program node text ${JSON.stringify(actual)} to be non-empty.`
      : `Expected mini-program node text ${JSON.stringify(actual)} to match ${String(expected)}.`,
    pass,
  }
}

export function toHaveEmitted(
  source: MiniProgramEmissionSource,
  eventName: string,
  expected?: unknown,
): MiniProgramMatcherResult {
  const emissions = source.emitted(eventName)
  const pass = expected === undefined
    ? emissions.length > 0
    : emissions.some(value => JSON.stringify(value) === JSON.stringify(expected))
  return {
    message: () => `Expected mini-program event ${eventName} to be emitted${expected === undefined ? '' : ` with ${JSON.stringify(expected)}`}, received ${JSON.stringify(emissions)}.`,
    pass,
  }
}

export function toHaveAttribute(node: MiniProgramNode, name: string, expected?: unknown): MiniProgramMatcherResult
export function toHaveAttribute(locator: MiniProgramLocator, name: string, expected?: unknown): Promise<MiniProgramMatcherResult>
export function toHaveAttribute(node: MiniProgramNode | MiniProgramLocator, name: string, expected?: unknown): MatcherResult {
  if (isMiniProgramLocator(node)) {
    return node.element().then(resolved => toHaveAttribute(resolved, name, expected))
  }
  const actual = node.getAttribute(name)
  const pass = expected === undefined ? actual !== undefined : actual === expected
  return {
    message: () => expected === undefined
      ? `Expected mini-program node to have the ${name} attribute, received ${JSON.stringify(actual)}.`
      : `Expected mini-program node attribute ${name} to be ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}.`,
    pass,
  }
}

export function toHaveDataset(node: MiniProgramNode, expected: Record<string, unknown>): MiniProgramMatcherResult
export function toHaveDataset(locator: MiniProgramLocator, expected: Record<string, unknown>): Promise<MiniProgramMatcherResult>
export function toHaveDataset(node: MiniProgramNode | MiniProgramLocator, expected: Record<string, unknown>): MatcherResult {
  if (isMiniProgramLocator(node)) {
    return node.element().then(resolved => toHaveDataset(resolved, expected))
  }
  const actual = node.dataset
  const pass = JSON.stringify(actual) === JSON.stringify(expected)
  return {
    message: () => `Expected mini-program node dataset ${JSON.stringify(actual)} to equal ${JSON.stringify(expected)}.`,
    pass,
  }
}

export const mpcoreMatchers = {
  toBeInTheMiniProgram,
  toHaveAttribute,
  toHaveDataset,
  toHaveEmitted,
  toHaveTextContent,
}
