import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as t from '@babel/types'
import { describe, expect, it } from 'vitest'
import * as babelModule from './babel'
import * as engineModule from './engine'
import {
  analyzeScript,
  BABEL_TS_MODULE_PARSER_OPTIONS,
  collectComponentPropsWithBabel,
  collectComponentPropsWithOxc,
  collectFeatureFlagsWithBabel,
  collectFeatureFlagsWithOxc,
  collectIdentifiersFromExpression,
  collectIdentifiersFromExpressionWithOxc,
  collectJsxAutoComponentsWithBabel,
  collectJsxAutoComponentsWithOxc,
  collectJsxImportedComponentsAndDefaultExportFromBabelAst,
  collectJsxTemplateTagsFromBabelExpression,
  collectJsxTemplateTagsFromOxc,
  collectLoopScopeAliases,
  collectOnPageScrollWarningsWithBabel,
  collectOnPageScrollWarningsWithOxc,
  collectPageScrollInspection,
  collectPageScrollInspectionWithOxc,
  collectPatternBindingNames,
  collectRequireTokens,
  collectScriptSetupImportsWithBabel,
  collectScriptSetupImportsWithOxc,
  collectSetDataPickKeysWithBabel,
  collectSetDataPickKeysWithOxc,
  consumeNamedFeatureFlag,
  consumeNamespaceFeatureFlag,
  createJsxImportedComponent,
  createLineStartOffsets,
  createScriptSetupImport,
  createWarningPrefix,
  defaultIsDefineComponentSource,
  defaultResolveBabelComponentExpression,
  defaultResolveBabelRenderExpression,
  extractComponentProperties,
  extractPropertiesObject,
  extractTemplateExpressions,
  getCallExpressionCalleeName,
  getJsxImportedName,
  getJsxImportLocalName,
  getJsxOxcStaticPropertyName,
  getLocationFromOffset,
  getMemberExpressionPropertyName,
  getObjectPropertyByKey,
  getOnPageScrollCallbackArgument,
  getOxcCallExpressionCalleeName,
  getOxcMemberExpressionPropertyName,
  getOxcStaticPropertyName,
  getRenderPropertyFromComponentOptions,
  getRequireAsyncLiteralToken,
  getRequireCallbackLiteralToken,
  getScriptSetupImportedName,
  getStaticPropertyName,
  getStaticRequireLiteralValue,
  hasBindingInScopes,
  hasPlatformApiMemberExpression,
  hasStaticRequireCall,
  isJsxDefineComponentImportSpecifier,
  isOnPageScrollCallee,
  isOxcFunctionLike,
  isOxcOnPageScrollCallee,
  isPlatformApiIdentifier,
  isPlatformApiMemberExpression,
  isStaticPropertyName,
  isStaticRequireCall,
  mapConstructorName,
  mayContainComponentPropsShape,
  mayContainFeatureFlagHints,
  mayContainJsxAutoComponentEntry,
  mayContainPlatformApiAccess,
  mayContainPlatformApiIdentifierByText,
  mayContainRelevantScriptSetupImports,
  mayContainRequireCallByText,
  mayContainStaticRequireLiteral,
  mergeComponentPropTypes,
  parse,
  parseJsLikeWithEngine,
  platformApiIdentifierList,
  registerNamedFeatureFlagLocal,
  registerNamespaceFeatureFlagLocal,
  resolveOptionsObjectExpression,
  resolveOptionsObjectExpressionWithBabel,
  resolveOxcComponentExpression,
  resolveOxcRenderExpression,
  resolveRenderableExpression,
  resolveRenderExpressionFromComponentOptions,
  resolveTypeFromNode,
  toStaticObjectKey,
  unwrapOxcExpression,
  unwrapTypeScriptExpression,
} from './index'
import { collectComponentPropsFromCode } from './operations/componentProps'
import { collectFeatureFlagsFromCode } from './operations/featureFlags'
import { collectJsxAutoComponentsFromCode } from './operations/jsxAutoComponents'
import { collectOnPageScrollPerformanceWarnings } from './operations/onPageScroll'
import { collectScriptSetupImportsFromCode } from './operations/scriptSetupImports'
import { collectSetDataPickKeysFromTemplateCode } from './operations/setDataPick'

describe('@weapp-vite/ast', () => {
  it('supports babel and oxc engines', () => {
    expect(parseJsLikeWithEngine('export const value = 1')).toMatchObject({ type: 'File' })
    expect(parseJsLikeWithEngine('export const value = 1', { engine: 'oxc' })).toMatchObject({ type: 'Program' })
  })

  it('exposes reusable babel node helpers', () => {
    const wrapped = t.tsAsExpression(
      t.parenthesizedExpression(t.identifier('foo')),
      t.tsTypeReference(t.identifier('Foo')),
    )
    expect(unwrapTypeScriptExpression(wrapped)).toEqual(t.identifier('foo'))
    expect(toStaticObjectKey(t.identifier('render'))).toBe('render')

    const componentExpr = t.objectExpression([
      t.objectMethod(
        'method',
        t.identifier('render'),
        [],
        t.blockStatement([
          t.returnStatement(t.tsNonNullExpression(t.identifier('view'))),
        ]),
      ),
    ])

    const renderProp = getObjectPropertyByKey(componentExpr, 'render')
    expect(renderProp).not.toBeNull()
    expect(renderProp && resolveRenderableExpression(renderProp)).toEqual(t.identifier('view'))
    expect(getRenderPropertyFromComponentOptions(componentExpr)).toEqual(renderProp)
    expect(resolveRenderExpressionFromComponentOptions(componentExpr)).toEqual(t.identifier('view'))
  })

  it('keeps script setup import analysis aligned', () => {
    const source = `
import type { FooProps } from './types'
import FooCard, { BarButton as RenamedButton, BazText } from './components'
`
    const names = new Set(['FooCard', 'RenamedButton'])

    expect(collectScriptSetupImportsFromCode(source, names, { astEngine: 'babel' })).toEqual(
      collectScriptSetupImportsFromCode(source, names, { astEngine: 'oxc' }),
    )
  })

  it('fast rejects unrelated script setup import analysis before parsing', () => {
    const babelParseSpy = vi.spyOn(babelModule, 'parse')
    const engineParseSpy = vi.spyOn(engineModule, 'parseJsLikeWithEngine')
    const source = `
const count = 1
export function useCounter() {
  return count
}
`

    expect(collectScriptSetupImportsFromCode(source, new Set(['FooCard']), { astEngine: 'babel' })).toEqual([])
    expect(collectScriptSetupImportsFromCode(source, new Set(['FooCard']), { astEngine: 'oxc' })).toEqual([])
    expect(collectScriptSetupImportsFromCode(`import Bar from './Bar'`, new Set(['FooCard']), { astEngine: 'babel' })).toEqual([])
    expect(collectScriptSetupImportsFromCode(`import Bar from './Bar'`, new Set(['FooCard']), { astEngine: 'oxc' })).toEqual([])
    expect(babelParseSpy).not.toHaveBeenCalled()
    expect(engineParseSpy).not.toHaveBeenCalled()

    babelParseSpy.mockRestore()
    engineParseSpy.mockRestore()
  })

  it('exposes script setup import prechecks', () => {
    expect(collectScriptSetupImportsWithBabel(`
import type { FooProps } from './types'
import FooCard, { BarButton as RenamedButton } from './components'
`, new Set(['FooCard', 'RenamedButton']))).toEqual([
      {
        localName: 'FooCard',
        importSource: './components',
        importedName: 'default',
        kind: 'default',
      },
      {
        localName: 'RenamedButton',
        importSource: './components',
        importedName: 'BarButton',
        kind: 'named',
      },
    ])
    expect(collectScriptSetupImportsWithOxc(`
import type { FooProps } from './types'
import FooCard, { BarButton as RenamedButton } from './components'
`, new Set(['FooCard', 'RenamedButton']))).toEqual([
      {
        localName: 'FooCard',
        importSource: './components',
        importedName: 'default',
        kind: 'default',
      },
      {
        localName: 'RenamedButton',
        importSource: './components',
        importedName: 'BarButton',
        kind: 'named',
      },
    ])
    expect(mayContainRelevantScriptSetupImports(`import FooCard from './FooCard'`, new Set(['FooCard']))).toBe(true)
    expect(mayContainRelevantScriptSetupImports(`import BarCard from './BarCard'`, new Set(['FooCard']))).toBe(false)
    expect(mayContainRelevantScriptSetupImports('const count = 1', new Set(['FooCard']))).toBe(false)
    expect(mayContainRelevantScriptSetupImports(`import FooCard from './FooCard'`, new Set())).toBe(false)
    expect(createScriptSetupImport('FooCard', './FooCard', 'default')).toEqual({
      localName: 'FooCard',
      importSource: './FooCard',
      importedName: 'default',
      kind: 'default',
    })
    expect(createScriptSetupImport('RenamedButton', './components', 'named', { type: 'Identifier', name: 'BarButton' })).toEqual({
      localName: 'RenamedButton',
      importSource: './components',
      importedName: 'BarButton',
      kind: 'named',
    })
    expect(getScriptSetupImportedName({ type: 'Identifier', name: 'FooCard' })).toBe('FooCard')
    expect(getScriptSetupImportedName({ type: 'StringLiteral', value: 'van-button' })).toBe('van-button')
    expect(getScriptSetupImportedName({ type: 'Literal', value: 'FooCard' })).toBeUndefined()
    expect(getScriptSetupImportedName(null)).toBeUndefined()
  })

  it('supports oxc fast prechecks', () => {
    expect(platformApiIdentifierList).toEqual(['wx', 'my', 'tt', 'swan', 'jd', 'xhs'])
    expect(isPlatformApiIdentifier('wx')).toBe(true)
    expect(isPlatformApiIdentifier('console')).toBe(false)
    expect(isPlatformApiMemberExpression({
      type: 'MemberExpression',
      object: { type: 'Identifier', name: 'wx' },
    })).toBe(true)
    expect(isPlatformApiMemberExpression({
      type: 'MemberExpression',
      object: { type: 'Identifier', name: 'console' },
    })).toBe(false)
    expect(isPlatformApiMemberExpression({ type: 'Identifier', name: 'wx' })).toBe(false)
    expect(mayContainPlatformApiIdentifierByText('const value = my.request({})')).toBe(true)
    expect(mayContainPlatformApiIdentifierByText('const value = localStorage.getItem("x")')).toBe(false)
    expect(hasPlatformApiMemberExpression({
      type: 'Program',
      body: [{
        type: 'ExpressionStatement',
        expression: {
          type: 'MemberExpression',
          object: { type: 'Identifier', name: 'wx' },
          property: { type: 'Identifier', name: 'request' },
        },
      }],
      sourceType: 'module',
    } as any)).toBe(true)
    expect(hasPlatformApiMemberExpression({
      type: 'Program',
      body: [{
        type: 'ExpressionStatement',
        expression: {
          type: 'MemberExpression',
          object: { type: 'Identifier', name: 'console' },
          property: { type: 'Identifier', name: 'log' },
        },
      }],
      sourceType: 'module',
    } as any)).toBe(false)
    expect(mayContainPlatformApiAccess('const value = wx.getStorageSync("x")', { engine: 'oxc' })).toBe(true)
    expect(mayContainPlatformApiAccess('const value = localStorage.getItem("x")', { engine: 'oxc' })).toBe(false)
    expect(mayContainStaticRequireLiteral('const mod = require("./dep")', { engine: 'oxc' })).toBe(true)
    expect(mayContainStaticRequireLiteral('const mod = require(name)', { engine: 'oxc' })).toBe(false)
  })

  it('fast rejects oxc prechecks before parsing when text hints are absent', () => {
    const engineParseSpy = vi.spyOn(engineModule, 'parseJsLikeWithEngine')
    const source = `
import { ref } from 'vue'

export function useCounter() {
  return ref(1)
}
`

    expect(mayContainPlatformApiAccess(source, { engine: 'oxc' })).toBe(false)
    expect(mayContainStaticRequireLiteral(source, { engine: 'oxc' })).toBe(false)
    expect(engineParseSpy).not.toHaveBeenCalled()

    engineParseSpy.mockRestore()
  })

  it('analyzes script prechecks in one fallback entry', () => {
    const source = `import { onLoad } from 'wevu'
const dep = require('./dep')
wx.getStorageSync('x')
onLoad(() => dep)
`
    expect(analyzeScript(source, {
      engine: 'oxc',
      featureFlags: {
        astEngine: 'oxc',
        moduleId: 'wevu',
        hookToFeature: {
          onLoad: 'enableLoad',
        },
      },
    })).toEqual({
      featureFlags: new Set(['enableLoad']),
      hasPlatformApiAccess: true,
      hasStaticRequireLiteral: true,
    })
  })

  it('keeps hook calls when a module contains typed JSX', () => {
    const code = 'import { onLoad } from "wevu"; onLoad((msg: string) => <view>{msg}</view>)'
    const featureFlags = { astEngine: 'oxc' as const, moduleId: 'wevu', hookToFeature: { onLoad: 'load' } }
    expect([...collectFeatureFlagsFromCode(code, featureFlags)]).toEqual(['load'])
    expect([...analyzeScript(code, { engine: 'oxc', featureFlags }).featureFlags]).toEqual(['load'])
  })

  it('shares the supplied parser for both prechecks and handles failed parses conservatively', () => {
    const code = 'wx.request(); require("./dep")'
    const parse = vi.fn((input: string) => parseJsLikeWithEngine(input, { engine: 'oxc' }))
    const options = { engine: 'oxc' as const, parserLike: { parse } }
    expect(analyzeScript(code, options)).toMatchObject({ hasPlatformApiAccess: true, hasStaticRequireLiteral: true })
    expect(parse).toHaveBeenCalledTimes(1)
    expect(analyzeScript('const s = "wx.request(); require(1)"', options))
      .toMatchObject({ hasPlatformApiAccess: false, hasStaticRequireLiteral: false })
    expect(analyzeScript('wx.request(); require(', options))
      .toMatchObject({ hasPlatformApiAccess: true, hasStaticRequireLiteral: true })
  })

  it('exposes require prechecks', () => {
    expect(isStaticRequireCall({
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'require' },
      arguments: [{ type: 'StringLiteral', value: './dep' }],
    })).toBe(true)
    expect(isStaticRequireCall({
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'require' },
      arguments: [{
        type: 'TemplateLiteral',
        expressions: [],
        quasis: [{ value: { cooked: './tmpl' } }],
      }],
    })).toBe(true)
    expect(isStaticRequireCall({
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'require' },
      arguments: [{ type: 'Identifier', name: 'dep' }],
    })).toBe(false)
    expect(hasStaticRequireCall({
      type: 'Program',
      body: [{
        type: 'ExpressionStatement',
        expression: {
          type: 'CallExpression',
          callee: { type: 'Identifier', name: 'require' },
          arguments: [{ type: 'StringLiteral', value: './dep' }],
        },
      }],
      sourceType: 'module',
    } as any)).toBe(true)
    expect(hasStaticRequireCall({
      type: 'Program',
      body: [{
        type: 'ExpressionStatement',
        expression: {
          type: 'CallExpression',
          callee: { type: 'Identifier', name: 'require' },
          arguments: [{ type: 'Identifier', name: 'dep' }],
        },
      }],
      sourceType: 'module',
    } as any)).toBe(false)
    expect(getRequireAsyncLiteralToken({
      type: 'CallExpression',
      callee: {
        type: 'MemberExpression',
        object: { type: 'Identifier', name: 'require' },
        property: { type: 'Identifier', name: 'async' },
      },
      arguments: [{ type: 'Literal', value: './async', start: 10, end: 19 }],
    })).toEqual({
      start: 10,
      end: 19,
      value: './async',
      async: true,
    })
    expect(getRequireAsyncLiteralToken({
      type: 'CallExpression',
      callee: {
        type: 'MemberExpression',
        object: { type: 'Identifier', name: 'require' },
        property: { type: 'Identifier', name: 'async' },
      },
      arguments: [{ type: 'Identifier', name: 'dep' }],
    })).toBeNull()
    expect(getRequireAsyncLiteralToken({
      type: 'CallExpression',
      callee: {
        type: 'MemberExpression',
        computed: true,
        object: { type: 'Identifier', name: 'require' },
        property: { type: 'Identifier', name: 'async' },
      },
      arguments: [{ type: 'Literal', value: './computed', start: 10, end: 22 }],
    })).toBeNull()
    const computedAst = parseJsLikeWithEngine(`
const async = 'custom'
const computed = require[async]('./computed.ts')
const direct = require.async('./direct.ts')
`, { engine: 'oxc' })
    expect(collectRequireTokens(computedAst).requireTokens.map(token => token.value)).toEqual(['./direct.ts'])
    expect(getRequireAsyncLiteralToken({
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'require' },
      arguments: [{ type: 'Literal', value: './dep', start: 0, end: 7 }],
    })).toBeNull()
    expect(getRequireCallbackLiteralToken({
      type: 'CallExpression',
      start: 0,
      end: 35,
      callee: { type: 'Identifier', name: 'require' },
      arguments: [
        { type: 'Literal', value: './callback', start: 10, end: 22 },
        { type: 'Identifier', name: 'onLoaded', start: 24, end: 32 },
      ],
    })).toEqual({
      start: 10,
      end: 22,
      value: './callback',
      async: true,
      callStart: 0,
      callEnd: 35,
      successCallbackStart: 24,
      successCallbackEnd: 32,
    })
    expect(getRequireCallbackLiteralToken({
      type: 'CallExpression',
      callee: { type: 'Identifier', name: 'require' },
      arguments: [{ type: 'Literal', value: './sync', start: 0, end: 8 }],
    })).toBeNull()
    expect(mayContainRequireCallByText(`const dep = require('./dep')`)).toBe(true)
    expect(mayContainRequireCallByText('const dep = load("./dep")')).toBe(false)
    expect(getStaticRequireLiteralValue({ type: 'StringLiteral', value: './dep' })).toBe('./dep')
    expect(getStaticRequireLiteralValue({
      type: 'TemplateLiteral',
      expressions: [],
      quasis: [{ value: { cooked: './tmpl' } }],
    })).toBe('./tmpl')
    expect(getStaticRequireLiteralValue({ type: 'Identifier', name: 'dep' })).toBeNull()
  })

  it('keeps searching after unrelated object arguments and respects shadowed options', () => {
    const code = `
      function record() { events.push({ value: 1 }) }
      const options = { properties: { text: String } }
      function unrelated(options) { register(options) }
      Component({ properties: { probe: Number } })
    `
    for (const astEngine of ['babel', 'oxc'] as const) {
      expect([...collectComponentPropsFromCode(code, { astEngine })]).toEqual([['probe', 'number']])
    }
  })

  it('keeps native properties after an earlier event recorder call', () => {
    const code = 'function record() { events.push({ value: 1 }) } Component({ properties: { text: String } })'
    expect([...collectComponentPropsFromCode(code, { astEngine: 'oxc' })]).toEqual([['text', 'string']])
  })

  it('collects component props with babel and oxc', () => {
    const source = `
const options = {
  properties: {
    title: String,
    count: { type: Number, optionalTypes: [String] },
  },
}
Component(options)
`

    const expected = new Map([
      ['title', 'string'],
      ['count', 'number | string'],
    ])

    expect(collectComponentPropsFromCode(source, { astEngine: 'babel' })).toEqual(expected)
    expect(collectComponentPropsFromCode(source, { astEngine: 'oxc' })).toEqual(expected)
  })

  it('fast rejects unrelated component prop sources before parsing', () => {
    const babelParseSpy = vi.spyOn(babelModule, 'parse')
    const engineParseSpy = vi.spyOn(engineModule, 'parseJsLikeWithEngine')
    const source = `
import { ref } from 'vue'

export function useCounter() {
  return ref(1)
}
`

    expect(collectComponentPropsFromCode(source, { astEngine: 'babel' })).toEqual(new Map())
    expect(collectComponentPropsFromCode(source, { astEngine: 'oxc' })).toEqual(new Map())
    expect(collectComponentPropsFromCode('export const properties = {}', { astEngine: 'babel' })).toEqual(new Map())
    expect(collectComponentPropsFromCode('export const props = {}', { astEngine: 'oxc' })).toEqual(new Map())
    expect(babelParseSpy).not.toHaveBeenCalled()
    expect(engineParseSpy).not.toHaveBeenCalled()

    babelParseSpy.mockRestore()
    engineParseSpy.mockRestore()
  })

  it('exposes component prop prechecks', () => {
    const propShape = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'ObjectProperty',
          key: { type: 'Identifier', name: 'title' },
          value: { type: 'Identifier', name: 'String' },
        },
        {
          type: 'ObjectProperty',
          key: { type: 'StringLiteral', value: 'count' },
          value: {
            type: 'ObjectExpression',
            properties: [
              {
                type: 'ObjectProperty',
                key: { type: 'Identifier', name: 'type' },
                value: { type: 'Identifier', name: 'Number' },
              },
              {
                type: 'ObjectProperty',
                key: { type: 'Identifier', name: 'optionalTypes' },
                value: {
                  type: 'ArrayExpression',
                  elements: [
                    { type: 'Identifier', name: 'String' },
                    { type: 'Identifier', name: 'String' },
                  ],
                },
              },
            ],
          },
        },
      ],
    }
    const optionsNode = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'ObjectProperty',
          key: { type: 'Identifier', name: 'properties' },
          value: propShape,
        },
      ],
    }
    const propsNode = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'ObjectProperty',
          key: { type: 'Identifier', name: 'props' },
          value: propShape,
        },
      ],
    }
    const invalidOptionsNode = {
      type: 'ObjectExpression',
      properties: [
        {
          type: 'ObjectProperty',
          key: { type: 'Identifier', name: 'props' },
          value: { type: 'Identifier', name: 'propsRef' },
        },
      ],
    }

    expect(mayContainComponentPropsShape('Component({ properties: { title: String } })')).toBe(true)
    expect(mayContainComponentPropsShape('const properties = {}')).toBe(false)
    expect(mayContainComponentPropsShape('const meta = { props: {} }')).toBe(false)
    expect(mayContainComponentPropsShape('const value = ref(1)')).toBe(false)
    expect(mapConstructorName('String')).toBe('string')
    expect(mapConstructorName('BooleanConstructor')).toBe('boolean')
    expect(mapConstructorName('CustomCtor')).toBe('any')
    expect(mergeComponentPropTypes('string', ['number', 'string', '', undefined])).toBe('string | number')
    expect(mergeComponentPropTypes(undefined, ['', undefined])).toBe('any')
    expect(resolveTypeFromNode({ type: 'Identifier', name: 'String' })).toBe('string')
    expect(resolveTypeFromNode({ type: 'StringLiteral', value: 'Number' })).toBe('number')
    expect(resolveTypeFromNode({
      type: 'MemberExpression',
      property: { type: 'Identifier', name: 'Boolean' },
    })).toBe('boolean')
    expect(resolveTypeFromNode({
      type: 'TSAsExpression',
      expression: { type: 'Identifier', name: 'ArrayConstructor' },
    })).toBe('any[]')
    expect(resolveTypeFromNode({
      type: 'ArrayExpression',
      elements: [
        { type: 'Identifier', name: 'String' },
        { type: 'Identifier', name: 'Number' },
      ],
    })).toBe('string | number')
    expect(extractPropertiesObject(propShape)).toEqual(new Map([
      ['title', 'string'],
      ['count', 'number | string'],
    ]))
    expect(extractComponentProperties(optionsNode)).toEqual(new Map([
      ['title', 'string'],
      ['count', 'number | string'],
    ]))
    expect(extractComponentProperties(propsNode)).toEqual(new Map([
      ['title', 'string'],
      ['count', 'number | string'],
    ]))
    expect(extractComponentProperties(invalidOptionsNode)).toEqual(new Map())
    expect(resolveOptionsObjectExpression(
      { type: 'Identifier', name: 'options' },
      new Map([['options', propShape]]),
    )).toBe(propShape)
    expect(resolveOptionsObjectExpression(
      {
        type: 'TSAsExpression',
        expression: { type: 'Identifier', name: 'options' },
      },
      new Map([['options', propShape]]),
    )).toBe(propShape)
    expect(resolveOptionsObjectExpression({ type: 'Identifier', name: 'missing' }, new Map())).toBeUndefined()
    expect(resolveOptionsObjectExpressionWithBabel(
      {
        scope: {
          getBinding() {
            return {
              path: {
                isVariableDeclarator: () => true,
                node: {
                  init: propShape,
                },
              },
            }
          },
        },
      } as any,
      t.identifier('options'),
    )).toBe(propShape)
    expect(resolveOptionsObjectExpressionWithBabel(
      {
        scope: {
          getBinding() {
            return {
              path: {
                isVariableDeclarator: () => true,
                node: {
                  init: propShape,
                },
              },
            }
          },
        },
      } as any,
      t.tsAsExpression(t.identifier('options'), t.tsAnyKeyword()),
    )).toBe(propShape)
    expect(resolveOptionsObjectExpressionWithBabel(
      {
        scope: {
          getBinding() {
            return undefined
          },
        },
      } as any,
      t.identifier('missing'),
    )).toBeUndefined()
    expect(collectComponentPropsWithBabel(`
const options = {
  properties: {
    title: String,
  },
}
Component(options)
`)).toEqual(new Map([['title', 'string']]))
    expect(collectComponentPropsWithBabel('Component(foo)')).toEqual(new Map())
    expect(collectComponentPropsWithOxc(`
const options = {
  properties: {
    title: String,
  },
}
Component(options)
`)).toEqual(new Map([['title', 'string']]))
    expect(collectComponentPropsWithOxc('Component(foo)')).toEqual(new Map())
    expect(getStaticPropertyName({ type: 'Identifier', name: 'title' })).toBe('title')
    expect(getStaticPropertyName({ type: 'StringLiteral', value: 'count' })).toBe('count')
    expect(getStaticPropertyName({ type: 'NumericLiteral', value: 2 })).toBe('2')
    expect(getStaticPropertyName({ type: 'TemplateLiteral' })).toBeUndefined()
  })

  it('collects generic feature flags with babel and oxc', () => {
    const source = `
import { onLoad } from 'wevu'
import * as wevuNs from 'wevu'
onLoad(() => {})
wevuNs.onShow?.(() => {})
`

    const expected = new Set(['enableShare', 'enableShow'])
    const options = {
      moduleId: 'wevu',
      hookToFeature: {
        onLoad: 'enableShare',
        onShow: 'enableShow',
      } as const,
    }

    expect(collectFeatureFlagsFromCode(source, {
      ...options,
      astEngine: 'babel',
    })).toEqual(expected)
    expect(collectFeatureFlagsFromCode(source, {
      ...options,
      astEngine: 'oxc',
    })).toEqual(expected)
    expect(collectFeatureFlagsFromCode(`import { onLoad as useLoad } from 'wevu'\nuseLoad(() => {})`, {
      ...options,
      astEngine: 'babel',
    })).toEqual(new Set(['enableShare']))
    expect(collectFeatureFlagsFromCode(`import { onLoad as useLoad } from 'wevu'\nuseLoad(() => {})`, {
      ...options,
      astEngine: 'oxc',
    })).toEqual(new Set(['enableShare']))
  })

  it('fast rejects unrelated feature flag sources before parsing', () => {
    const babelParseSpy = vi.spyOn(babelModule, 'parseJsLike')
    const engineParseSpy = vi.spyOn(engineModule, 'parseJsLikeWithEngine')
    const source = `
import { ref } from 'vue'

export function useCounter() {
  return ref(1)
}
`
    const options = {
      moduleId: 'wevu',
      hookToFeature: {
        onLoad: 'enableLoad',
        onShow: 'enableShow',
      } as const,
    }

    expect(collectFeatureFlagsFromCode(source, {
      ...options,
      astEngine: 'babel',
    })).toEqual(new Set())
    expect(collectFeatureFlagsFromCode(source, {
      ...options,
      astEngine: 'oxc',
    })).toEqual(new Set())
    expect(collectFeatureFlagsFromCode(`import { onLoad } from 'wevu'\nexport { onLoad }`, {
      ...options,
      astEngine: 'babel',
    })).toEqual(new Set())
    expect(collectFeatureFlagsFromCode(`import { onShow } from 'wevu'\nconst hook = onShow`, {
      ...options,
      astEngine: 'oxc',
    })).toEqual(new Set())
    expect(babelParseSpy).not.toHaveBeenCalled()
    expect(engineParseSpy).not.toHaveBeenCalled()

    babelParseSpy.mockRestore()
    engineParseSpy.mockRestore()
  })

  it('exposes feature flag text hint checks', () => {
    const hookToFeature = {
      onLoad: 'enableLoad',
      onShow: 'enableShow',
    } as const

    expect(collectFeatureFlagsWithBabel(`
import { onLoad } from 'wevu'
import * as wevuNs from 'wevu'
onLoad(() => {})
wevuNs.onShow(() => {})
`, 'wevu', hookToFeature)).toEqual(new Set(['enableLoad', 'enableShow']))
    expect(collectFeatureFlagsWithOxc(`
import { onLoad } from 'wevu'
import * as wevuNs from 'wevu'
onLoad(() => {})
wevuNs.onShow(() => {})
`, 'wevu', hookToFeature)).toEqual(new Set(['enableLoad', 'enableShow']))
    expect(collectFeatureFlagsWithBabel('const value = 1', 'wevu', hookToFeature)).toEqual(new Set())
    expect(collectFeatureFlagsWithOxc('const value = 1', 'wevu', hookToFeature)).toEqual(new Set())
    expect(mayContainFeatureFlagHints(`import { onLoad as useLoad } from 'wevu'\nuseLoad(() => {})`, 'wevu', hookToFeature)).toBe(true)
    expect(mayContainFeatureFlagHints(`import { onLoad } from 'wevu'`, 'wevu', hookToFeature)).toBe(false)
    expect(mayContainFeatureFlagHints(`import { onReady } from 'wevu'`, 'wevu', hookToFeature)).toBe(false)
    expect(mayContainFeatureFlagHints(`import { onLoad } from 'vue'`, 'wevu', hookToFeature)).toBe(false)

    const enabled = new Set<string>()
    consumeNamedFeatureFlag(enabled, new Map([['onLoadAlias', 'enableLoad']]), 'onLoadAlias')
    consumeNamedFeatureFlag(enabled, new Map([['onShowAlias', 'enableShow']]), 'onReadyAlias')
    consumeNamespaceFeatureFlag(enabled, new Set(['wevuNs']), hookToFeature, 'wevuNs', 'onShow')
    consumeNamespaceFeatureFlag(enabled, new Set(['wevuNs']), hookToFeature, 'otherNs', 'onLoad')
    expect(enabled).toEqual(new Set(['enableLoad', 'enableShow']))

    const namedHookLocals = new Map<string, string>()
    registerNamedFeatureFlagLocal(namedHookLocals, hookToFeature, 'onLoad', 'useOnLoad')
    registerNamedFeatureFlagLocal(namedHookLocals, hookToFeature, 'onReady', 'useOnReady')
    expect(namedHookLocals).toEqual(new Map([['useOnLoad', 'enableLoad']]))

    const namespaceLocals = new Set<string>()
    registerNamespaceFeatureFlagLocal(namespaceLocals, 'wevuNs')
    registerNamespaceFeatureFlagLocal(namespaceLocals, undefined)
    expect(namespaceLocals).toEqual(new Set(['wevuNs']))
  })

  it('collects jsx auto components with babel and oxc', () => {
    const source = `
import { defineComponent as defineWevuComponent } from 'wevu'
import TButton from '@/components/TButton'
import { CardItem as TCard } from '@/components/TCard'

const page = defineWevuComponent({
  render() {
    return <view>
      <TButton />
      {ok ? <TCard /> : <text />}
    </view>
  },
})

export default page
`

    const babelResult = collectJsxAutoComponentsFromCode(source, {
      astEngine: 'babel',
      isCollectableTag: tag => !['view', 'text'].includes(tag),
      isDefineComponentSource: source => source === 'wevu' || source === 'vue',
    })
    const oxcResult = collectJsxAutoComponentsFromCode(source, {
      astEngine: 'oxc',
      isCollectableTag: tag => !['view', 'text'].includes(tag),
      isDefineComponentSource: source => source === 'wevu' || source === 'vue',
    })

    expect(babelResult).toEqual(oxcResult)
    expect([...oxcResult.templateTags]).toEqual(['TButton', 'TCard'])
    expect(oxcResult.importedComponents).toEqual([
      {
        localName: 'defineWevuComponent',
        importSource: 'wevu',
        importedName: 'defineComponent',
        kind: 'named',
      },
      {
        localName: 'TButton',
        importSource: '@/components/TButton',
        importedName: 'default',
        kind: 'default',
      },
      {
        localName: 'TCard',
        importSource: '@/components/TCard',
        importedName: 'CardItem',
        kind: 'named',
      },
    ])
  })

  it('exposes jsx auto component prechecks', () => {
    const componentObject = t.objectExpression([
      t.objectMethod(
        'method',
        t.identifier('render'),
        [],
        t.blockStatement([t.returnStatement(t.identifier('view'))]),
      ),
    ])

    expect(defaultIsDefineComponentSource('vue')).toBe(true)
    expect(defaultIsDefineComponentSource('wevu')).toBe(false)
    expect(mayContainJsxAutoComponentEntry(`import Foo from './Foo'`)).toBe(true)
    expect(mayContainJsxAutoComponentEntry('export default page')).toBe(true)
    expect(mayContainJsxAutoComponentEntry('const page = createPage()')).toBe(false)
    expect(defaultResolveBabelComponentExpression(componentObject, new Map(), new Set(['defineComponent']))).toBe(componentObject)
    expect(defaultResolveBabelComponentExpression(
      t.callExpression(t.identifier('defineComponent'), [componentObject]),
      new Map(),
      new Set(['defineComponent']),
    )).toBe(componentObject)
    expect(defaultResolveBabelComponentExpression(
      t.identifier('page'),
      new Map([['page', componentObject]]),
      new Set(['defineComponent']),
    )).toBe(componentObject)
    expect(defaultResolveBabelRenderExpression(componentObject)).toEqual(t.identifier('view'))
    expect(defaultResolveBabelRenderExpression(t.identifier('page'))).toBeNull()
    expect(unwrapOxcExpression({
      type: 'TSAsExpression',
      expression: {
        type: 'ParenthesizedExpression',
        expression: { type: 'Identifier', name: 'page' },
      },
    })).toEqual({ type: 'Identifier', name: 'page' })
    expect(getJsxOxcStaticPropertyName({
      type: 'TSAsExpression',
      expression: { type: 'StringLiteral', value: 'render' },
    })).toBe('render')
    expect(getJsxImportedName({ type: 'Identifier', name: 'TButton' })).toBe('TButton')
    expect(getJsxImportedName({ type: 'StringLiteral', value: 'van-button' })).toBe('van-button')
    expect(getJsxImportedName({ type: 'Literal', value: 'legacy-button' })).toBeUndefined()
    expect(getJsxImportLocalName({ local: t.identifier('TButton') })).toBe('TButton')
    expect(getJsxImportLocalName({ type: 'ImportSpecifier', local: { type: 'Identifier', name: 'TCard' } })).toBe('TCard')
    expect(getJsxImportLocalName({ local: { type: 'StringLiteral', value: 'bad' } })).toBeUndefined()
    expect(createJsxImportedComponent('TButton', './TButton', 'default')).toEqual({
      localName: 'TButton',
      importSource: './TButton',
      importedName: 'default',
      kind: 'default',
    })
    expect(createJsxImportedComponent('TCard', './TCard', 'named', { type: 'Identifier', name: 'CardItem' })).toEqual({
      localName: 'TCard',
      importSource: './TCard',
      importedName: 'CardItem',
      kind: 'named',
    })
    expect(isJsxDefineComponentImportSpecifier(
      t.importSpecifier(t.identifier('defineWevuComponent'), t.identifier('defineComponent')),
    )).toBe(true)
    expect(isJsxDefineComponentImportSpecifier({
      type: 'ImportSpecifier',
      imported: { type: 'Identifier', name: 'defineComponent' },
      local: { type: 'Identifier', name: 'defineWevuComponent' },
    })).toBe(true)
    expect(isJsxDefineComponentImportSpecifier({
      type: 'ImportSpecifier',
      imported: { type: 'Identifier', name: 'ref' },
      local: { type: 'Identifier', name: 'ref' },
    })).toBe(false)
    expect(getJsxOxcStaticPropertyName({ type: 'Literal', value: 'type' })).toBe('type')
    expect(getJsxOxcStaticPropertyName({ type: 'NumericLiteral', value: 1 })).toBeUndefined()
    expect(collectJsxAutoComponentsWithBabel(`
import TButton from './TButton'
const page = {}
export default page
`, {
      astEngine: 'babel',
      isCollectableTag: () => true,
      isDefineComponentSource: () => false,
      resolveBabelComponentExpression: defaultResolveBabelComponentExpression,
      resolveBabelRenderExpression: defaultResolveBabelRenderExpression,
    })).toEqual({
      templateTags: new Set(),
      importedComponents: [{
        localName: 'TButton',
        importSource: './TButton',
        importedName: 'default',
        kind: 'default',
      }],
    })
    expect(collectJsxAutoComponentsWithOxc(`
import TButton from './TButton'
const page = {}
export default page
`, {
      isCollectableTag: () => true,
      isDefineComponentSource: () => false,
    })).toEqual({
      templateTags: new Set(),
      importedComponents: [{
        localName: 'TButton',
        importSource: './TButton',
        importedName: 'default',
        kind: 'default',
      }],
    })
    expect([...collectJsxTemplateTagsFromOxc({
      type: 'JSXElement',
      openingElement: { name: { type: 'JSXIdentifier', name: 'TButton' } },
      children: [
        {
          type: 'JSXElement',
          openingElement: {
            name: {
              type: 'JSXNamespacedName',
              namespace: { name: 'foo' },
              name: { name: 'bar' },
            },
          },
          children: [],
        },
        {
          type: 'JSXElement',
          openingElement: {
            name: {
              type: 'JSXMemberExpression',
            },
          },
          children: [],
        },
      ],
    }, tag => tag !== 'foo:bar')]).toEqual(['TButton'])
    expect(resolveOxcComponentExpression(
      { type: 'ObjectExpression', properties: [] },
      new Map(),
      new Set(['defineComponent']),
    )).toEqual({ type: 'ObjectExpression', properties: [] })
    expect(resolveOxcComponentExpression(
      {
        type: 'CallExpression',
        callee: { type: 'Identifier', name: 'defineComponent' },
        arguments: [{ type: 'Identifier', name: 'page' }],
      },
      new Map([['page', { type: 'ObjectExpression', properties: [] }]]),
      new Set(['defineComponent']),
    )).toEqual({ type: 'ObjectExpression', properties: [] })
    expect(resolveOxcRenderExpression({
      type: 'ObjectExpression',
      properties: [{
        key: { type: 'Identifier', name: 'render' },
        value: {
          type: 'FunctionExpression',
          body: {
            type: 'BlockStatement',
            body: [{ type: 'ReturnStatement', argument: { type: 'Identifier', name: 'view' } }],
          },
        },
      }],
    })).toEqual({ type: 'Identifier', name: 'view' })
    expect(resolveOxcRenderExpression({ type: 'Identifier', name: 'page' })).toBeNull()
  })

  it('fast rejects jsx auto component analysis without imports or default export', () => {
    const babelParseSpy = vi.spyOn(babelModule, 'parse')
    const source = `
const count = 1
export function useCounter() {
  return count + 1
}
`

    const babelResult = collectJsxAutoComponentsFromCode(source, {
      astEngine: 'babel',
      isCollectableTag: () => true,
    })
    const oxcResult = collectJsxAutoComponentsFromCode(source, {
      astEngine: 'oxc',
      isCollectableTag: () => true,
    })

    expect(babelResult).toEqual({
      templateTags: new Set(),
      importedComponents: [],
    })
    expect(oxcResult).toEqual({
      templateTags: new Set(),
      importedComponents: [],
    })
    expect(babelParseSpy).not.toHaveBeenCalled()

    babelParseSpy.mockRestore()
  })

  it('collects imported components and default export from babel ast', () => {
    const ast = parse(`
import { defineComponent as defineWevuComponent } from 'wevu'
import TButton from '@/components/TButton'

const page = defineWevuComponent({
  render() {
    return <TButton />
  },
})

export default page
`, BABEL_TS_MODULE_PARSER_OPTIONS) as t.File

    const result = collectJsxImportedComponentsAndDefaultExportFromBabelAst(ast, {
      isDefineComponentSource: source => source === 'wevu' || source === 'vue',
    })

    expect(result.importedComponents).toEqual([
      {
        localName: 'defineWevuComponent',
        importSource: 'wevu',
        importedName: 'defineComponent',
        kind: 'named',
      },
      {
        localName: 'TButton',
        importSource: '@/components/TButton',
        importedName: 'default',
        kind: 'default',
      },
    ])
    expect(result.exportDefaultExpression).toMatchObject({ type: 'ObjectExpression' })
  })

  it('collects jsx template tags from babel expression', () => {
    const renderExpression = t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      [
        t.jsxElement(
          t.jsxOpeningElement(t.jsxIdentifier('TButton'), [], true),
          null,
          [],
        ),
        t.jsxExpressionContainer(
          t.conditionalExpression(
            t.identifier('ok'),
            t.jsxElement(
              t.jsxOpeningElement(t.jsxIdentifier('FooCell'), [], true),
              null,
              [],
            ),
            t.jsxElement(
              t.jsxOpeningElement(t.jsxIdentifier('view'), [], true),
              null,
              [],
            ),
          ),
        ),
      ],
    )

    const tags = collectJsxTemplateTagsFromBabelExpression(renderExpression, tag => tag !== 'view')
    expect([...tags]).toEqual(['TButton', 'FooCell'])
  })

  it('collects onPageScroll warnings', () => {
    const source = `import { onPageScroll as onScroll } from 'wevu'

onScroll(() => {
  this.setData({ top: 1 })
  wx.getStorageSync('k')
})`

    const warnings = collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts')
    expect(warnings.length).toBe(2)
    expect(warnings[0]).toContain('onPageScroll(...) 内调用 setData')
    expect(warnings[1]).toContain('wx.getStorageSync')
  })

  it('keeps onPageScroll warnings aligned across engines', () => {
    const source = `import * as wevu from 'wevu'

const page = {
  onPageScroll() {
    this.setData({ top: 1 })
    wx.getStorageSync('k')
  },
}

wevu.onPageScroll?.(() => {})`

    const babelWarnings = collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'babel' })
    const oxcWarnings = collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'oxc' })
    const normalize = (warning: string) => warning.replace(/^.*?:\d+:\d+\s/, '')

    expect(oxcWarnings.map(normalize)).toEqual(babelWarnings.map(normalize))
  })

  it('uses optional native AST analysis when configured', async () => {
    const tempDir = await mkdtemp(join(tmpdir(), 'weapp-vite-ast-native-'))
    const modulePath = join(tempDir, 'native.cjs')
    await writeFile(modulePath, `
globalThis.__weappViteNativeAnalysisCalls = 0
globalThis.__weappViteNativeBatchAnalysisCalls = 0
exports.analyzeScriptNative = (code) => {
  globalThis.__weappViteNativeAnalysisCalls += 1
  if (code.includes('throwBatchNative')) {
    throw new Error('native batch failed')
  }
  return {
    featureFlags: ['nativeFeature'],
    hasPlatformApiAccess: code.includes('nativePlatform'),
    hasStaticRequireLiteral: code.includes('nativeRequire'),
  }
}
exports.analyzeScriptsNative = (inputs) => {
  globalThis.__weappViteNativeBatchAnalysisCalls += 1
  return inputs.map(input => ({
    featureFlags: input.code.includes('nativeFeature') ? ['nativeFeature'] : [],
    hasPlatformApiAccess: input.code.includes('nativePlatform'),
    hasStaticRequireLiteral: input.code.includes('nativeRequire'),
  }))
}
exports.collectFeatureFlagsNative = (code) => {
  if (code.includes('throwNative')) {
    throw new Error('native failed')
  }
  return ['nativeFeature']
}
exports.collectOnPageScrollDiagnosticsNative = () => [
  { kind: 'setData', line: 2, column: 3, sourceLabel: 'onPageScroll(...)' },
  { kind: 'syncApi', line: 3, column: 3, sourceLabel: 'onPageScroll(...)', syncApi: 'wx.getStorageSync' },
]
exports.mayContainPlatformApiAccessNative = code => code.includes('nativePlatform')
exports.mayContainStaticRequireLiteralNative = code => code.includes('nativeRequire')
`)

    try {
      vi.stubEnv('WEAPP_VITE_NATIVE', '1')
      vi.stubEnv('WEAPP_VITE_NATIVE_AST_PATH', modulePath)
      vi.resetModules()
      const nativeModule = await import('./index')

      expect(nativeModule.collectOnPageScrollWarningsWithNative('onPageScroll(() => {})', '/src/pages/index.ts')).toEqual([
        '[weapp-vite][onPageScroll] /src/pages/index.ts:2:3 检测到 onPageScroll(...) 内调用 setData，建议改用节流、IntersectionObserver 或合并更新。',
        '[weapp-vite][onPageScroll] /src/pages/index.ts:3:3 检测到 onPageScroll(...) 内调用同步 API（wx.getStorageSync），可能阻塞渲染线程。',
      ])
      expect(nativeModule.collectOnPageScrollPerformanceWarnings('onPageScroll(() => {})', '/src/pages/index.ts')).toHaveLength(2)
      expect(nativeModule.mayContainPlatformApiAccess('nativePlatform.wx.request()', { engine: 'oxc' })).toBe(true)
      expect(nativeModule.mayContainStaticRequireLiteral('nativeRequire(); require(name)', { engine: 'oxc' })).toBe(true)
      expect(nativeModule.collectFeatureFlagsWithNativeBatch('import { onLoad } from "wevu"; onLoad(() => {})', 'wevu', {
        onLoad: 'nativeFeature',
      })).toEqual(new Set(['nativeFeature']))
      expect(nativeModule.collectFeatureFlagsWithNative('import { onLoad } from "wevu"; onLoad(() => {})', 'wevu', {
        onLoad: 'nativeFeature',
      })).toEqual(new Set(['nativeFeature']))
      expect(nativeModule.collectFeatureFlagsFromCode('import { onLoad } from "wevu"; onLoad(() => {})', {
        moduleId: 'wevu',
        hookToFeature: {
          onLoad: 'nativeFeature',
        },
      })).toEqual(new Set(['nativeFeature']))
      expect(nativeModule.collectFeatureFlagsFromCode('import { onLoad } from "wevu"; throwBatchNative(); onLoad(() => {})', {
        astEngine: 'oxc',
        moduleId: 'wevu',
        hookToFeature: {
          onLoad: 'fallbackFeature',
        },
      })).toEqual(new Set(['fallbackFeature']))
      expect(nativeModule.analyzeScripts([
        { code: 'nativePlatform.wx.request()' },
        { code: 'nativeRequire(); nativeFeature(); import { onLoad } from "wevu"; onLoad(() => {})', featureFlags: {
          moduleId: 'wevu',
          hookToFeature: {
            onLoad: 'nativeFeature',
          },
        } },
      ], { engine: 'oxc' })).toEqual([
        {
          featureFlags: new Set(),
          hasPlatformApiAccess: true,
          hasStaticRequireLiteral: false,
        },
        {
          featureFlags: new Set(['nativeFeature']),
          hasPlatformApiAccess: false,
          hasStaticRequireLiteral: true,
        },
      ])
      expect((globalThis as any).__weappViteNativeAnalysisCalls).toBe(4)
      expect((globalThis as any).__weappViteNativeBatchAnalysisCalls).toBe(1)
    }
    finally {
      delete (globalThis as any).__weappViteNativeAnalysisCalls
      delete (globalThis as any).__weappViteNativeBatchAnalysisCalls
      vi.unstubAllEnvs()
      vi.resetModules()
      await rm(tempDir, { force: true, recursive: true })
    }
  })

  it('falls back to JS analysis when optional native AST binding is missing', async () => {
    try {
      vi.stubEnv('WEAPP_VITE_NATIVE', '1')
      vi.stubEnv('WEAPP_VITE_NATIVE_AST_PATH', join(tmpdir(), 'missing-weapp-vite-ast-native.cjs'))
      vi.resetModules()
      const nativeModule = await import('./index')

      expect(nativeModule.mayContainPlatformApiAccess('wx.request()', { engine: 'oxc' })).toBe(true)
      expect(nativeModule.mayContainStaticRequireLiteral('require("pkg")', { engine: 'oxc' })).toBe(true)
      expect(nativeModule.collectFeatureFlagsFromCode('import { onLoad } from "wevu"; onLoad(() => {})', {
        astEngine: 'oxc',
        moduleId: 'wevu',
        hookToFeature: {
          onLoad: 'pageLoad',
        },
      })).toEqual(new Set(['pageLoad']))
      expect(nativeModule.analyzeScripts([
        {
          code: 'wx.request(); require("pkg"); import { onLoad } from "wevu"; onLoad(() => {})',
          featureFlags: {
            moduleId: 'wevu',
            hookToFeature: {
              onLoad: 'pageLoad',
            },
          },
        },
      ], { engine: 'oxc' })).toEqual([
        {
          featureFlags: new Set(['pageLoad']),
          hasPlatformApiAccess: true,
          hasStaticRequireLiteral: true,
        },
      ])
    }
    finally {
      vi.unstubAllEnvs()
      vi.resetModules()
    }
  })

  it('ignores nested function body calls in onPageScroll inspection across engines', () => {
    const source = `import { onPageScroll } from 'wevu'

onPageScroll(() => {
  const run = () => {
    this.setData({ top: 1 })
    wx.getStorageSync('k')
  }

  return run
})`

    expect(collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'babel' })).toEqual([])
    expect(collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'oxc' })).toEqual([])
  })

  it('keeps oxc onPageScroll inspection bounded to the current callback body', () => {
    const source = `import * as wevu from 'wevu'

wevu.onPageScroll?.(() => {
  function run() {
    this.setData({ nested: true })
    wx.getStorageSync('nested')
  }

  wx.getSystemInfoSync()
})`

    const warnings = collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'oxc' })

    expect(warnings).toHaveLength(1)
    expect(warnings[0]).toContain('wx.getSystemInfoSync')
    expect(warnings[0]).not.toContain('wx.getStorageSync')
  })

  it('fast rejects onPageScroll diagnostics when source text is absent', () => {
    const parseSpy = vi.spyOn(babelModule, 'parseJsLike')
    const source = `
import { ref } from 'vue'

export function useCounter() {
  return ref(1)
}
`

    expect(collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'babel' })).toEqual([])
    expect(collectOnPageScrollPerformanceWarnings(source, '/src/pages/index.ts', { engine: 'oxc' })).toEqual([])
    expect(parseSpy).not.toHaveBeenCalled()

    parseSpy.mockRestore()
  })

  it('exposes onPageScroll location helpers', () => {
    const lineStarts = createLineStartOffsets('first\nsecond\nthird')
    const babelInspectionState = {
      skipped: false,
    }
    const babelFunctionPath = {
      traverse(visitors: Record<string, (path: any) => void>) {
        visitors.CallExpression?.({
          node: {
            callee: t.identifier('setData'),
          },
        })
        visitors.OptionalCallExpression?.({
          node: {
            callee: t.optionalMemberExpression(
              t.identifier('wx'),
              t.identifier('getStorageSync'),
              false,
              true,
            ),
          },
        })
        visitors.Function?.({
          skip() {
            babelInspectionState.skipped = true
          },
        })
      },
    }

    expect(lineStarts).toEqual([0, 6, 13])
    expect(getLocationFromOffset(0, lineStarts)).toEqual({ line: 1, column: 1 })
    expect(getLocationFromOffset(8, lineStarts)).toEqual({ line: 2, column: 3 })
    expect(getLocationFromOffset(undefined, lineStarts)).toBeUndefined()
    expect(isStaticPropertyName(t.identifier('onPageScroll'))).toBe('onPageScroll')
    expect(isStaticPropertyName(t.stringLiteral('render'))).toBe('render')
    expect(isStaticPropertyName(t.privateName(t.identifier('secret')))).toBeUndefined()
    expect(getCallExpressionCalleeName(t.identifier('setData'))).toBe('setData')
    expect(getOnPageScrollCallbackArgument({
      arguments: [t.arrowFunctionExpression([], t.identifier('view'))],
    } as any)).toEqual(t.arrowFunctionExpression([], t.identifier('view')))
    expect(getOnPageScrollCallbackArgument({
      arguments: [{ type: 'SpreadElement', argument: t.identifier('handler') }],
    } as any)).toBeUndefined()
    expect(getOnPageScrollCallbackArgument({
      arguments: [t.identifier('handler')],
    } as any)).toBeUndefined()
    expect(getMemberExpressionPropertyName(t.memberExpression(t.identifier('wx'), t.identifier('setData')))).toBe('setData')
    expect(getMemberExpressionPropertyName(t.memberExpression(t.identifier('wx'), t.stringLiteral('getStorageSync'), true))).toBe('getStorageSync')
    expect(isOnPageScrollCallee(t.identifier('onScroll'), new Set(['onScroll']), new Set())).toBe(true)
    expect(isOnPageScrollCallee(
      t.memberExpression(t.identifier('wevu'), t.identifier('onPageScroll')),
      new Set(['onScroll']),
      new Set(['wevu']),
    )).toBe(true)
    expect(isOnPageScrollCallee(t.identifier('onLoad'), new Set(['onScroll']), new Set())).toBe(false)
    expect(isOxcFunctionLike({ type: 'FunctionExpression' })).toBe(true)
    expect(isOxcFunctionLike({ type: 'ObjectExpression' })).toBe(false)
    expect(getOxcStaticPropertyName({ type: 'Identifier', name: 'onPageScroll' })).toBe('onPageScroll')
    expect(getOxcStaticPropertyName({ type: 'StringLiteral', value: 'render' })).toBe('render')
    expect(getOxcStaticPropertyName({ type: 'Literal', value: 'type' })).toBe('type')
    expect(getOxcStaticPropertyName({ type: 'NumericLiteral', value: 1 })).toBeUndefined()
    expect(getOxcCallExpressionCalleeName({ type: 'Identifier', name: 'setData' })).toBe('setData')
    expect(isOxcOnPageScrollCallee(
      { type: 'Identifier', name: 'onScroll' },
      new Set(['onScroll']),
      new Set(),
    )).toBe(true)
    expect(isOxcOnPageScrollCallee(
      {
        type: 'MemberExpression',
        object: { type: 'Identifier', name: 'wevu' },
        property: { type: 'Identifier', name: 'onPageScroll' },
        computed: false,
      },
      new Set(['onScroll']),
      new Set(['wevu']),
    )).toBe(true)
    expect(isOxcOnPageScrollCallee(
      { type: 'Identifier', name: 'onLoad' },
      new Set(['onScroll']),
      new Set(),
    )).toBe(false)
    expect(getOxcMemberExpressionPropertyName({
      type: 'MemberExpression',
      computed: false,
      property: { type: 'Identifier', name: 'setData' },
    })).toBe('setData')
    expect(getOxcMemberExpressionPropertyName({
      type: 'MemberExpression',
      computed: true,
      property: { type: 'StringLiteral', value: 'getStorageSync' },
    })).toBe('getStorageSync')
    expect(getOxcMemberExpressionPropertyName({
      type: 'MemberExpression',
      computed: true,
      property: { type: 'NumericLiteral', value: 1 },
    })).toBeUndefined()
    expect(collectPageScrollInspection(
      babelFunctionPath,
      t.arrowFunctionExpression(
        [],
        t.blockStatement([]),
      ),
    )).toEqual({
      empty: true,
      hasSetDataCall: true,
      syncApis: new Set(['wx.getStorageSync']),
    })
    expect(babelInspectionState.skipped).toBe(true)
    expect(collectOnPageScrollWarningsWithBabel(`
const page = {
  onPageScroll() {
    this.setData({ top: 1 })
  },
}
`, '/src/pages/index.ts')[0]).toContain('onPageScroll 内调用 setData')
    expect(collectOnPageScrollWarningsWithBabel('const page = {}', '/src/pages/index.ts')).toEqual([])
    expect(collectOnPageScrollWarningsWithOxc(`
const page = {
  onPageScroll() {
    this.setData({ top: 1 })
  },
}
`, '/src/pages/index.ts')[0]).toContain('onPageScroll 内调用 setData')
    expect(collectOnPageScrollWarningsWithOxc('const page = {}', '/src/pages/index.ts')).toEqual([])
    expect(collectPageScrollInspectionWithOxc({
      type: 'ArrowFunctionExpression',
      body: {
        type: 'BlockStatement',
        body: [
          {
            type: 'CallExpression',
            callee: { type: 'Identifier', name: 'setData' },
          },
          {
            type: 'CallExpression',
            callee: {
              type: 'MemberExpression',
              object: { type: 'Identifier', name: 'wx' },
              property: { type: 'Identifier', name: 'getStorageSync' },
              computed: false,
            },
          },
        ],
      },
    })).toEqual({
      empty: false,
      hasSetDataCall: true,
      syncApis: new Set(['wx.getStorageSync']),
    })
    expect(collectPageScrollInspectionWithOxc({
      type: 'ArrowFunctionExpression',
      body: { type: 'BlockStatement', body: [] },
    })).toEqual({
      empty: true,
      hasSetDataCall: false,
      syncApis: new Set(),
    })
    expect(createWarningPrefix('/src/pages/index.ts')).toBe('[weapp-vite][onPageScroll] /src/pages/index.ts:?:?')
    expect(createWarningPrefix('/src/pages/index.ts', 2, 3)).toBe('[weapp-vite][onPageScroll] /src/pages/index.ts:2:3')
  })

  it('collects setData pick keys across engine options', () => {
    const template = `
<view wx:for="{{ list }}" wx:for-item="row" wx:for-index="i">
  <text>{{ row.name }}</text>
  <text>{{ __wv_bind_0[i] }}</text>
</view>
<text>{{ count > 0 ? count : 0 }}</text>
    `.trim()

    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'babel' })).toEqual(['__wv_bind_0', 'count', 'list'])
    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'oxc' })).toEqual(['__wv_bind_0', 'count', 'list'])
  })

  it('supports cross-platform structural directives in setData pick analysis', () => {
    const alipayTemplate = `
<view a:for="{{ list }}" a:for-item="row" a:for-index="i">
  <text>{{ row.name }}</text>
</view>
<text>{{ count }}</text>
    `.trim()
    const swanTemplate = `
<view s-for="{{ list }}" s-for-item="row" s-for-index="i">
  <text>{{ row.name }}</text>
</view>
<text>{{ count }}</text>
    `.trim()

    expect(collectSetDataPickKeysFromTemplateCode(alipayTemplate, { astEngine: 'babel' })).toEqual(['count', 'list'])
    expect(collectSetDataPickKeysFromTemplateCode(alipayTemplate, { astEngine: 'oxc' })).toEqual(['count', 'list'])
    expect(collectSetDataPickKeysFromTemplateCode(swanTemplate, { astEngine: 'babel' })).toEqual(['count', 'list'])
    expect(collectSetDataPickKeysFromTemplateCode(swanTemplate, { astEngine: 'oxc' })).toEqual(['count', 'list'])
  })

  it('keeps setData pick scope analysis aligned across engines', () => {
    const template = `
<text>{{ list.map((item, index) => item.name + index + count + this.extra) }}</text>
    `.trim()

    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'babel' })).toEqual(['count', 'extra', 'list'])
    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'oxc' })).toEqual(['count', 'extra', 'list'])
  })

  it('fast rejects setData pick analysis without mustache expressions', () => {
    const babelParseSpy = vi.spyOn(babelModule, 'parse')
    const engineParseSpy = vi.spyOn(engineModule, 'parseJsLikeWithEngine')
    const template = `<view class="plain"><text>static</text></view>`

    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'babel' })).toEqual([])
    expect(collectSetDataPickKeysFromTemplateCode(template, { astEngine: 'oxc' })).toEqual([])
    expect(babelParseSpy).not.toHaveBeenCalled()
    expect(engineParseSpy).not.toHaveBeenCalled()

    babelParseSpy.mockRestore()
    engineParseSpy.mockRestore()
  })

  it('exposes setData pick template helpers', () => {
    const bindings = new Set<string>()

    expect(extractTemplateExpressions('<text>{{ count }}</text><view>{{ list.length }}</view>')).toEqual(['count', 'list.length'])
    expect(extractTemplateExpressions('<view>static</view>')).toEqual([])
    expect([...collectIdentifiersFromExpression('count + this.extra + Math.max(total, 1)')]).toEqual(['count', 'extra', 'total'])
    expect([...collectIdentifiersFromExpressionWithOxc('count + this.extra + Math.max(total, 1)')]).toEqual(['count', 'extra', 'total'])
    expect([...collectIdentifiersFromExpression('list.map(item => item.name + index)')]).toEqual(['list', 'index'])
    expect([...collectIdentifiersFromExpressionWithOxc('list.map(item => item.name + index)')]).toEqual(['list', 'index'])
    expect(hasBindingInScopes([new Set(['foo']), new Set(['bar'])], 'bar')).toBe(true)
    expect(hasBindingInScopes([new Set(['foo']), new Set(['bar'])], 'baz')).toBe(false)
    expect([...collectLoopScopeAliases('<view wx:for="{{ list }}"></view>')]).toEqual(['item', 'index'])
    expect([...collectLoopScopeAliases('<view wx:for="{{ list }}" wx:for-item="row" wx:for-index="i"></view>')]).toEqual(['row', 'i'])
    expect([...collectLoopScopeAliases('<view a:for="{{ list }}" a:for-item="row" a:for-index="i"></view>')]).toEqual(['row', 'i'])
    expect([...collectLoopScopeAliases('<view tt:for="{{ list }}" tt:for-item="row" tt:for-index="i"></view>')]).toEqual(['row', 'i'])
    expect([...collectLoopScopeAliases('<view s-for="{{ list }}" s-for-item="row" s-for-index="i"></view>')]).toEqual(['row', 'i'])
    expect(collectSetDataPickKeysWithBabel('<view>static</view>')).toEqual([])
    expect(collectSetDataPickKeysWithOxc('<view>static</view>')).toEqual([])
    expect(collectSetDataPickKeysWithBabel('<text>{{ list.map(item => item.name) + count }}</text>')).toEqual(['count', 'list'])
    expect(collectSetDataPickKeysWithOxc('<text>{{ list.map(item => item.name) + count }}</text>')).toEqual(['count', 'list'])
    collectPatternBindingNames({
      type: 'ObjectPattern',
      properties: [
        {
          type: 'ObjectProperty',
          value: { type: 'Identifier', name: 'foo' },
        },
        {
          type: 'ObjectProperty',
          value: {
            type: 'AssignmentPattern',
            left: { type: 'Identifier', name: 'bar' },
          },
        },
        {
          type: 'RestElement',
          argument: { type: 'Identifier', name: 'rest' },
        },
      ],
    }, bindings)
    collectPatternBindingNames({
      type: 'ArrayPattern',
      elements: [
        { type: 'Identifier', name: 'first' },
        {
          type: 'RestElement',
          argument: { type: 'Identifier', name: 'others' },
        },
      ],
    }, bindings)
    expect([...bindings]).toEqual(['foo', 'bar', 'rest', 'first', 'others'])
  })
})
