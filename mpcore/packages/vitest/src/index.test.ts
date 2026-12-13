import type { MiniProgramEmissionSource, MiniProgramLocator, MiniProgramNode } from '@mpcore/test'
import { mergeConfig } from 'vite'
import { describe, expect, it } from 'vitest'
import { mpcoreTest, registerMpcoreMatchers } from './index'

describe('@mpcore/vitest', () => {
  it('appends its setup module without replacing user setup files', () => {
    const plugin = mpcoreTest()
    const initial = {
      test: { setupFiles: ['./existing.ts'] },
    }
    const config = mergeConfig(initial, plugin.config(initial))

    expect(config.test.setupFiles[0]).toBe('./existing.ts')
    expect(config.test.setupFiles[1]).toMatch(/setup\.mjs$/)
    expect(config.test.setupFiles).toHaveLength(2)
    expect(mergeConfig(config, plugin.config(config)).test.setupFiles).toEqual(config.test.setupFiles)
  })

  it('registers mini-program matchers explicitly', async () => {
    registerMpcoreMatchers()
    const node = {
      dataset: { kind: 'counter' },
      getAttribute(name: string) {
        return name === 'data-kind' ? 'counter' : undefined
      },
      exists: () => true,
      text: () => 'count: 2',
    } as unknown as MiniProgramNode
    const emissions: MiniProgramEmissionSource = {
      emitted: eventName => eventName === 'change' ? [{ value: 2 }] : [],
    }

    expect(node).toBeInTheMiniProgram()
    expect(node).toHaveTextContent('count: 2')
    expect(node).toHaveTextContent(2)
    expect(node).toHaveTextContent()
    expect(node).toHaveTextContent('count: 2', { normalizeWhitespace: true })
    expect(node).toHaveAttribute('data-kind', 'counter')
    expect(node).toHaveDataset({ kind: 'counter' })
    expect(emissions).toHaveEmitted('change', { value: 2 })

    const locator = { element: async () => node, elements: async () => [node] } as unknown as MiniProgramLocator
    await expect(locator).toBeInTheMiniProgram()
    await expect(locator).toHaveTextContent('count: 2')
    await expect(locator).toHaveAttribute('data-kind', 'counter')
    await expect(locator).toHaveDataset({ kind: 'counter' })

    const missing = { element: async () => node, elements: async () => [] } as unknown as MiniProgramLocator
    await expect(missing).not.toBeInTheMiniProgram()
  })
})
