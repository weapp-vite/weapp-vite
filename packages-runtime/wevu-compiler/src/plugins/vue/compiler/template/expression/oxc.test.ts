import { oxcAstEngine } from '@weapp-vite/ast'
import { describe, expect, it, vi } from 'vitest'
import { compileVueTemplateToWxml } from '../../template'
import { analyzeExpression } from './analysis'
import { analyzeOxcExpression } from './oxc'

describe('Oxc 模板表达式分析', () => {
  it.each([
    'a',
    'list[0].value',
    'map["中文😀"]',
    'a[b.c][d][e.f]',
    'value + Math.PI + undefined + arguments',
    'a ? b.c && d : e',
    'typeof key',
    'safe(x, f(item.id), 1)',
    'a[b[i]][j].name',
    'π.长度',
    'null',
    'false',
  ])('对齐依赖顺序、全局变量和运行时标志 %s', (source) => {
    const expected = analyzeExpression(source, 'babel')
    expect(analyzeOxcExpression(source)).toEqual(expected)
    expect(analyzeExpression(source, 'oxc')).toEqual(expected)
  })

  it.each(['list.map(x => x.id)', 'f(...items)', 'a?.b', 'a +', 'a as string', '({ a, b })', 'x + fn.call(this)', '20n'])('完整回退 %s', (source) => {
    expect(analyzeOxcExpression(source)).toBeUndefined()
    expect(analyzeExpression(source, 'oxc')).toEqual(analyzeExpression(source, 'babel'))
  })

  it('解析器失败时重走 Babel，且两种引擎不共享结果缓存', () => {
    const input = 'independentCache.uniqueValue'
    const expected = analyzeExpression(input, 'babel')
    const parser = vi.spyOn(oxcAstEngine, 'parseJsLike').mockImplementationOnce(() => {
      throw new Error('parser unavailable')
    })
    try {
      expect(analyzeExpression(input, 'oxc')).toEqual(expected)
      expect(parser).toHaveBeenCalledOnce()
    }
    finally {
      parser.mockRestore()
    }
  })

  it('在循环内外和不同安全函数配置下分别判定作用域', () => {
    const source = '<view v-for="item in list">{{ item.text }}{{ safe(item) }}</view><text>{{ item.text }}</text>'
    for (const templateSafeCallNames of [['safe'], [], ['safe']]) {
      const options = { templateSafeCallNames }
      expect(compileVueTemplateToWxml(source, 'sample.vue', { ...options, astEngine: 'oxc' }))
        .toEqual(compileVueTemplateToWxml(source, 'sample.vue', { ...options, astEngine: 'babel' }))
    }
  })
})
