import type { MiniProgramNode } from './screen'
import { expect, it } from 'vitest'
import { toBeInTheMiniProgram, toHaveAttribute, toHaveTextContent } from './matchers'

function textNode(textContent: string) {
  return { text: () => textContent } as MiniProgramNode
}

function presenceNode(exists: boolean) {
  return { exists: () => exists } as unknown as MiniProgramNode
}

it('reports node presence through exists()', () => {
  expect(toBeInTheMiniProgram(presenceNode(true)).pass).toBe(true)
  const absent = toBeInTheMiniProgram(presenceNode(false))
  expect(absent.pass).toBe(false)
  expect(absent.message()).toContain('to be present in the mini-program tree')
  expect(toBeInTheMiniProgram(presenceNode(true)).message()).toContain('not to be present')
})

it('preserves partial text and reusable regular expressions', () => {
  const node = textNode('count: 2')
  const pattern = /count/gu
  expect(toHaveTextContent(node, 'count').pass).toBe(true)
  expect(toHaveTextContent(node, 'missing').pass).toBe(false)
  expect(toHaveTextContent(node, pattern).pass).toBe(true)
  expect(toHaveTextContent(node, pattern).pass).toBe(true)
})

it('handles numeric, nonempty and explicit normalized text assertions', () => {
  expect(toHaveTextContent(textNode('count: 2'), 2).pass).toBe(true)
  expect(toHaveTextContent(textNode('count: 2'), 3).pass).toBe(false)
  expect(toHaveTextContent(textNode('')).pass).toBe(false)
  expect(toHaveTextContent(textNode('ready')).pass).toBe(true)
  expect(toHaveTextContent(textNode('')).message()).toContain('to be non-empty')
  const node = textNode('  count:\n  2  ')
  expect(toHaveTextContent(node, 'count: 2').pass).toBe(false)
  expect(toHaveTextContent(node, 'count: 2', { normalizeWhitespace: true }).pass).toBe(true)
  expect(toHaveTextContent(textNode(' \n '), undefined, { normalizeWhitespace: true }).pass).toBe(false)
})

it('compares attributes without coercing unknown expected values', () => {
  const node = { getAttribute: () => '2' } as unknown as MiniProgramNode
  expect(toHaveAttribute(node, 'data-count', '2').pass).toBe(true)
  expect(toHaveAttribute(node, 'data-count', 2).pass).toBe(false)
  expect(toHaveAttribute(node, 'data-count').pass).toBe(true)
  expect(toHaveAttribute({ getAttribute: () => '' } as unknown as MiniProgramNode, 'data-count').pass).toBe(true)
  expect(toHaveAttribute({ getAttribute: () => undefined } as unknown as MiniProgramNode, 'data-count').pass).toBe(false)
  // 省略 expected 时检查属性存在；失败消息按同一标准描述，而不是声称期望 undefined。
  expect(toHaveAttribute(node, 'data-count').message()).toContain('to have the data-count attribute')
  expect(toHaveAttribute(node, 'data-count').message()).not.toContain('undefined')
})
