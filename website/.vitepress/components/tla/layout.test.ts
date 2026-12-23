import type { TlaModelDataset } from './types'
import { describe, expect, it } from 'vitest'
import models from '../../data/tlaStatecharts.json'
import { computeStatechartLayout, getAncestorChain } from './layout'

const datasets = models as unknown as TlaModelDataset[]

describe('TLA-ts Statechart DAG 布局引擎', () => {
  it('包含 6 组核心模型，且 assetSession 修复前抓到反例、修复后 0 违规', () => {
    expect(datasets).toHaveLength(6)
    const bugModel = datasets.find(m => m.id === 'asset-session-bug')
    const fixedModel = datasets.find(m => m.id === 'asset-session-fixed')

    expect(bugModel).toBeDefined()
    expect(bugModel?.status).toBe('violated')
    expect(bugModel?.bugPathNodes).toEqual([0, 2, 7, 16])
    expect(bugModel?.stats.violations).toBe(1)

    expect(fixedModel).toBeDefined()
    expect(fixedModel?.status).toBe('verified')
    expect(fixedModel?.bugPathNodes).toEqual([])
    expect(fixedModel?.stats.violations).toBe(0)
  })

  it('为所有 6 组模型生成有限、非负且无 NaN 的布局坐标与路径', () => {
    for (const model of datasets) {
      const layout = computeStatechartLayout(model)
      expect(layout.cells).toHaveLength(model.states.length)
      expect(layout.links).toHaveLength(model.edges.length)
      expect(Number.isFinite(layout.width) && layout.width > 0).toBe(true)
      expect(Number.isFinite(layout.height) && layout.height > 0).toBe(true)

      for (const cell of layout.cells) {
        expect(Number.isFinite(cell.x)).toBe(true)
        expect(Number.isFinite(cell.top)).toBe(true)
        expect(cell.x - cell.width / 2).toBeGreaterThanOrEqual(0)
        expect(cell.top).toBeGreaterThanOrEqual(0)
      }

      for (const link of layout.links) {
        expect(link.dPath).not.toContain('NaN')
        expect(link.head).not.toContain('NaN')
        expect(Number.isFinite(link.labelX)).toBe(true)
        expect(Number.isFinite(link.labelY)).toBe(true)
      }
    }
  })

  it('能准确还原反例节点的因果祖先链', () => {
    const bugModel = datasets.find(m => m.id === 'asset-session-bug')!
    const chain = getAncestorChain(bugModel, bugModel.failingId!)
    expect([...chain.nodes].sort((a, b) => a - b)).toEqual([0, 2, 7, 16])
    expect([...chain.edges]).toEqual(['7->16', '2->7', '0->2'])
  })
})
