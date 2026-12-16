import type { EChartsModuleName } from '../modules'
import { echartsModuleGroupByName, optionKeyToModules, seriesTypeToModule } from '../modules'

interface AstNode {
  type?: string
  name?: string
  value?: string | number | boolean | null
  source?: AstNode
  imported?: AstNode
  local?: AstNode
  specifiers?: AstNode[]
  body?: AstNode[] | AstNode
  callee?: AstNode
  arguments?: AstNode[]
  argument?: AstNode
  consequent?: AstNode
  alternate?: AstNode
  right?: AstNode
  properties?: AstNode[]
  key?: AstNode
  computed?: boolean
  elements?: AstNode[]
  expression?: AstNode
  object?: AstNode
  property?: AstNode
  declaration?: AstNode
  declarations?: AstNode[]
  init?: AstNode
  id?: AstNode
  [key: string]: unknown
}

function propertyName(node: AstNode | undefined): string | undefined {
  if (!node) {
    return undefined
  }
  if (node.type === 'Identifier') {
    return node.name
  }
  if (node.type === 'Literal' || node.type === 'StringLiteral') {
    return String(node.value)
  }
  return undefined
}

function objectProperties(node: AstNode): AstNode[] {
  return node.type === 'ObjectExpression' ? node.properties ?? [] : []
}

function propertyValue(node: AstNode, name: string): AstNode | undefined {
  return objectProperties(node).find(property => propertyName(property.key) === name)?.value as AstNode | undefined
}

function unwrapExpression(node: AstNode | undefined): AstNode | undefined {
  while (node?.type === 'ParenthesizedExpression' || node?.type === 'TSAsExpression' || node?.type === 'TSSatisfiesExpression') {
    node = node.expression
  }
  return node
}

/** 从后向前读取对象展开，只有所有分支都覆盖该字段时才停止查找。 */
function visitField(expression: AstNode | undefined, name: string, visit: (value: AstNode | undefined) => void): boolean {
  const node = unwrapExpression(expression)
  if (node?.type === 'ConditionalExpression') {
    const yes = visitField(node.consequent, name, visit)
    const no = visitField(node.alternate, name, visit)
    return yes && no
  }
  if (node?.type === 'LogicalExpression' && node.operator === '&&') {
    visitField(node.right, name, visit)
    return false
  }
  if (node?.type !== 'ObjectExpression') {
    return false
  }
  const fields = objectProperties(node)
  for (let i = fields.length - 1; i >= 0; i--) {
    const field = fields[i]!
    if (field.type === 'SpreadElement') {
      if (visitField(field.argument, name, visit)) {
        return true
      }
    }
    else if (propertyName(field.key) === name) {
      visit(field.value as AstNode | undefined)
      return true
    }
  }
  return false
}

function readStaticString(node: AstNode | undefined): string | undefined {
  if (node?.type === 'Literal' || node?.type === 'StringLiteral') {
    return typeof node.value === 'string' ? node.value : undefined
  }
  return undefined
}

function walk(node: unknown, visit: (value: AstNode) => void | false): void {
  if (!node || typeof node !== 'object') {
    return
  }
  const value = node as AstNode
  if (typeof value.type === 'string' && visit(value) === false) {
    return
  }
  for (const [key, child] of Object.entries(value)) {
    if (key === 'loc' || key === 'span' || key === 'leadingComments' || key === 'trailingComments') {
      continue
    }
    if (Array.isArray(child)) {
      for (const item of child) {
        walk(item, visit)
      }
    }
    else if (child && typeof child === 'object') {
      walk(child, visit)
    }
  }
}

function usesDatasetTransform(expression: AstNode | undefined): boolean {
  const node = unwrapExpression(expression)
  switch (node?.type) {
    case 'ConditionalExpression':
      return usesDatasetTransform(node.consequent) || usesDatasetTransform(node.alternate)
    case 'ArrayExpression':
      return node.elements?.some(usesDatasetTransform) ?? false
    case 'SpreadElement':
      return usesDatasetTransform(node.argument)
    case 'ObjectExpression':
      return objectProperties(node).some(property => propertyName(property.key) === 'transform'
        || (property.type === 'SpreadElement' && usesDatasetTransform(property.argument)))
    default:
      return false
  }
}

const componentFallbacks = {
  dataZoom: 'DataZoomComponent',
  legend: 'LegendComponent',
  visualMap: 'VisualMapComponent',
} as const

function visualMapModule(node: AstNode, typeNode: AstNode | undefined): EChartsModuleName {
  const continuous = 'VisualMapContinuousComponent'
  const piecewise = 'VisualMapPiecewiseComponent'
  const fallback = componentFallbacks.visualMap
  if (typeNode) {
    const type = readStaticString(unwrapExpression(typeNode))
    if (type === 'continuous') {
      return continuous
    }
    return type === 'piecewise' ? piecewise : fallback
  }

  // 与 ECharts 的子类型选择保持一致；无法静态判断时保留两种实现。
  const categories = unwrapExpression(propertyValue(node, 'categories'))
  if (categories) {
    return categories.type === 'ArrayExpression' ? piecewise : fallback
  }
  const calculable = unwrapExpression(propertyValue(node, 'calculable'))
  if (calculable?.value === true) {
    return continuous
  }
  const pieces = unwrapExpression(propertyValue(node, 'pieces') ?? propertyValue(node, 'splitList'))
  const split = unwrapExpression(propertyValue(node, 'splitNumber'))
  if (pieces) {
    if (pieces.type !== 'ArrayExpression') {
      return fallback
    }
    if (!pieces.elements?.length) {
      return continuous
    }
    if (pieces.elements.every(item => item?.type === 'SpreadElement')) {
      return fallback
    }
  }
  else if (!split || split.value === 0) {
    return continuous
  }
  else if (typeof split.value !== 'number' || split.value < 0) {
    return fallback
  }
  return !calculable || calculable.value === false ? piecewise : fallback
}

function componentModule(key: keyof typeof componentFallbacks, value: AstNode | undefined): EChartsModuleName | undefined {
  const fallback = componentFallbacks[key]
  const node = unwrapExpression(value)
  if (node?.type === 'ConditionalExpression') {
    const yes = componentModule(key, node.consequent)
    const no = componentModule(key, node.alternate)
    return yes && no && yes !== no ? fallback : yes ?? no
  }
  if (node?.type === 'SpreadElement') {
    return componentModule(key, node.argument)
  }
  if (node?.type === 'ArrayExpression') {
    let selected: EChartsModuleName | undefined
    for (const element of node.elements ?? []) {
      const next = componentModule(key, element)
      if (!next) {
        continue
      }
      if (selected && selected !== next) {
        return fallback
      }
      selected = next
    }
    return selected
  }
  if (node?.type === 'ObjectExpression' && !objectProperties(node).some(item => item.computed || item.type === 'SpreadElement')) {
    const typeNode = propertyValue(node, 'type')
    if (key === 'visualMap') {
      return visualMapModule(node, typeNode)
    }
    const type = readStaticString(unwrapExpression(typeNode))
    if (key === 'legend') {
      if (!typeNode || type === 'plain') {
        return 'LegendPlainComponent'
      }
      return type === 'scroll' ? 'LegendScrollComponent' : fallback
    }
    if (type === 'inside') {
      return 'DataZoomInsideComponent'
    }
    if (!typeNode || type === 'slider') {
      return 'DataZoomSliderComponent'
    }
  }
  return fallback
}

function featureEnabled(expression: AstNode | undefined, checkEnabledField = true): boolean {
  const node = unwrapExpression(expression)
  if (!node) {
    return false
  }
  if (node.type === 'ConditionalExpression') {
    return featureEnabled(node.consequent, checkEnabledField) || featureEnabled(node.alternate, checkEnabledField)
  }
  if (checkEnabledField && node.type === 'ObjectExpression') {
    if (objectProperties(node).some(property => property.computed || property.type === 'SpreadElement')) {
      return true
    }
    return featureEnabled(propertyValue(node, 'enabled'))
  }
  // 运行时开关可能在任意一次更新时开启，只有确定关闭时才裁剪。
  return node.value !== false && node.value !== null
}

export function resolveOptionModules(option: AstNode): { modules: EChartsModuleName[], unknownSeries: string[], dynamicSeries: boolean } {
  const modules = new Set<EChartsModuleName>(['CanvasRenderer'])
  const unknownSeries = new Set<string>()
  let dynamicSeries = false
  const readType = (expression: AstNode | undefined): void => {
    const node = unwrapExpression(expression)
    if (node?.type === 'ConditionalExpression') {
      readType(node.consequent)
      readType(node.alternate)
      return
    }
    const type = readStaticString(node)
    if (type === undefined) {
      dynamicSeries = true
      return
    }
    if (Object.hasOwn(seriesTypeToModule, type)) {
      modules.add(seriesTypeToModule[type as keyof typeof seriesTypeToModule])
    }
    else {
      unknownSeries.add(type)
    }
  }

  type Section = 'base' | 'media' | 'override' | 'series' | 'seriesOverride' | 'axis' | 'grid'
  const readSection = (expression: AstNode | undefined, section: Section): void => {
    const node = unwrapExpression(expression)
    if (node?.type === 'ConditionalExpression') {
      readSection(node.consequent, section)
      readSection(node.alternate, section)
    }
    else if (node?.type === 'CallExpression' && node.callee?.type === 'MemberExpression' && !node.callee.computed) {
      const method = propertyName(node.callee.property)
      const fromArray = method === 'from' && node.callee.object?.type === 'Identifier' && node.callee.object.name === 'Array'
      const callback = unwrapExpression(fromArray ? node.arguments?.[1] : method === 'map' ? node.arguments?.[0] : undefined)
      const body = callback?.body
      let returned = false
      if ((callback?.type === 'ArrowFunctionExpression' || callback?.type === 'FunctionExpression')
        && !callback.async && !callback.generator && body && !Array.isArray(body)) {
        if (body.type === 'BlockStatement') {
          walk(body, (statement) => {
            // 嵌套函数的返回值是数据或格式化结果，不是当前回调生成的系列。
            if (statement.type === 'ArrowFunctionExpression' || statement.type === 'FunctionExpression' || statement.type === 'FunctionDeclaration') {
              return false
            }
            if (statement.type === 'ReturnStatement') {
              returned = true
              readSection(statement.argument ?? statement, section)
              return false
            }
          })
        }
        else {
          returned = true
          readSection(body, section)
        }
      }
      if (!returned && section !== 'axis' && section !== 'grid') {
        dynamicSeries = true
      }
    }
    else if (node?.type === 'SpreadElement') {
      readSection(node.argument, section)
    }
    else if (node?.type === 'ArrayExpression') {
      for (const element of node.elements ?? []) {
        readSection(element, section)
      }
    }
    else if (node?.type === 'ObjectExpression') {
      if (section === 'media') {
        readSection(propertyValue(node, 'option'), 'override')
      }
      else if (section === 'base' || section === 'override') {
        visitField(node, 'series', value => readSection(value, section === 'base' ? 'series' : 'seriesOverride'))
        for (const property of objectProperties(node)) {
          const key = propertyName(property.key)
          if (key === 'grid') {
            readSection(property.value as AstNode | undefined, 'grid')
          }
          else if (key === 'xAxis' || key === 'yAxis' || key === 'singleAxis') {
            readSection(property.value as AstNode | undefined, 'axis')
          }
        }
      }
      else if (section === 'grid') {
        for (const property of objectProperties(node)) {
          if (property.type === 'SpreadElement') {
            readSection(property.argument, 'grid')
          }
          else if (propertyName(property.key) === 'containLabel' && featureEnabled(property.value as AstNode | undefined)) {
            modules.add('LegacyGridContainLabel')
          }
        }
      }
      else if (section === 'axis') {
        const breaks = unwrapExpression(propertyValue(node, 'breaks'))
        if (breaks && (breaks.type !== 'ArrayExpression' || breaks.elements?.length)) {
          modules.add('AxisBreak')
        }
        const jitter = unwrapExpression(propertyValue(node, 'jitter'))
        if (jitter && jitter.value !== 0) {
          modules.add('ScatterJitter')
        }
      }
      else {
        visitField(node, 'labelLayout', () => modules.add('LabelLayout'))
        visitField(node, 'universalTransition', (value) => {
          if (featureEnabled(value)) {
            modules.add('UniversalTransition')
          }
        })
        // media 和时间轴可仅覆盖样式或数据，沿用基础系列类型。
        if (!visitField(node, 'type', readType) && section === 'series') {
          dynamicSeries = true
        }
      }
    }
    else if (node && section !== 'axis' && section !== 'grid') {
      dynamicSeries = true
    }
  }

  readSection(propertyValue(option, 'baseOption') ?? option, 'base')
  readSection(propertyValue(option, 'media'), 'media')
  readSection(propertyValue(option, 'options'), 'override')
  walk(option, (node) => {
    // encode.tooltip 是数据维度映射，不是提示框配置。
    if (node.type === 'Property' && propertyName(node.key) === 'encode') {
      return false
    }
    if (node.type === 'Property' && propertyName(node.key) === 'dataset') {
      if (usesDatasetTransform(node.value as AstNode | undefined)) {
        modules.add('TransformComponent')
      }
      // 数据列名可能与 title、legend 等配置重名，不能作为组件继续分析。
      return false
    }
    if (node.type !== 'ObjectExpression') {
      return
    }
    for (const property of objectProperties(node)) {
      const name = propertyName(property.key)
      if ((name === 'markArea' || name === 'markPoint' || name === 'markLine') && !featureEnabled(property.value as AstNode | undefined, false)) {
        continue
      }
      if (name === 'dataZoom' || name === 'legend' || name === 'visualMap') {
        const module = componentModule(name, property.value as AstNode | undefined)
        if (module) {
          modules.add(module)
        }
      }
      else if (name && Object.hasOwn(optionKeyToModules, name)) {
        for (const module of optionKeyToModules[name as keyof typeof optionKeyToModules]) {
          modules.add(module)
        }
      }
    }
  })

  return { modules: [...modules].sort(), unknownSeries: [...unknownSeries].sort(), dynamicSeries }
}

export function validateEChartsModules(names: readonly string[]): EChartsModuleName[] {
  const unknown = names.filter(name => !Object.hasOwn(echartsModuleGroupByName, name))
  if (unknown.length) {
    throw new Error(`Unknown ECharts module name(s): ${unknown.join(', ')}.`)
  }
  return [...new Set(names as EChartsModuleName[])].sort()
}

export function getModuleImports(modules: readonly EChartsModuleName[]) {
  const imports = new Map<string, EChartsModuleName[]>()
  for (const name of modules) {
    const group = echartsModuleGroupByName[name]
    const values = imports.get(group) ?? []
    values.push(name)
    imports.set(group, values)
  }
  return imports
}

export function isStaticOption(node: AstNode | undefined): node is AstNode {
  return node?.type === 'ObjectExpression'
}

export function getHelperNames(program: AstNode): Set<string> {
  const names = new Set<string>()
  if (!Array.isArray(program.body)) {
    return names
  }
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') {
      continue
    }
    const source = readStaticString(statement.source)
    if (source !== '@wevu/echarts' && source !== '@wevu/echarts/core') {
      continue
    }
    for (const specifier of statement.specifiers ?? []) {
      if (
        specifier.type === 'ImportSpecifier'
        && propertyName(specifier.imported) === 'defineEChartsOptions'
        && specifier.local?.name
      ) {
        names.add(specifier.local.name)
      }
    }
  }
  return names
}

export function findOptionCalls(program: AstNode, helperNames: ReadonlySet<string>): AstNode[] {
  const calls: AstNode[] = []
  walk(program, (node) => {
    if (
      node.type === 'CallExpression'
      && node.callee?.type === 'Identifier'
      && helperNames.has(node.callee.name ?? '')
      && node.arguments?.[0]
    ) {
      const option = unwrapExpression(node.arguments[0])
      if (option) {
        calls.push(option)
      }
    }
  })
  return calls
}
