import { Buffer } from 'node:buffer'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

function domain(type, aliases) {
  if (type.kind === ts.SyntaxKind.BooleanKeyword) {
    return [false, true]
  }
  if (ts.isTypeReferenceNode(type)) {
    type = aliases.get(type.typeName.getText())
  }
  if (!type || !ts.isUnionTypeNode(type) || type.types.some(item => !ts.isLiteralTypeNode(item)
    || !(ts.isStringLiteral(item.literal) || ts.isNumericLiteral(item.literal)))) {
    throw new Error('回放只支持布尔值或字符串、数字字面量联合参数')
  }
  return type.types.map(({ literal }) => ts.isNumericLiteral(literal) ? Number(literal.text) : literal.text)
}

function returnsValue(node) {
  return ts.isReturnStatement(node) ? Boolean(node.expression) : ts.forEachChild(node, returnsValue)
}

/** 只加载仓库登记的独立模型。轨迹里的动作和参数只作数据，不拼接进模块源码。 */
export async function loadMachine(model) {
  const source = readFileSync(model, 'utf8')
  const file = ts.createSourceFile(model, source, ts.ScriptTarget.Latest, true)
  const aliases = new Map()
  const fields = []
  const actions = new Map()
  const properties = []
  const targets = new Set()
  for (const node of file.statements) {
    if (ts.isTypeAliasDeclaration(node)) {
      aliases.set(node.name.text, node.type)
    }
    else if (ts.isVariableStatement(node)) {
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !(node.declarationList.flags & ts.NodeFlags.Let)) {
          throw new Error(`${model}: 状态必须是顶层 let 标量`)
        }
        fields.push(decl.name.text)
      }
    }
    else if (ts.isFunctionDeclaration(node)) {
      if (!node.modifiers?.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword)) {
        continue
      }
      const name = node.name.text
      const tags = ts.getJSDocTags(node).map(tag => tag.getText().trim())
      if (returnsValue(node.body)) {
        properties.push([name, tags])
        for (const tag of tags) {
          if (tag.startsWith('@leadsTo ')) {
            targets.add(tag.slice('@leadsTo '.length).trim())
          }
        }
      }
      else {
        const params = node.parameters.map(param => ({ name: param.name.getText(), values: domain(param.type, aliases) }))
        actions.set(name, { params, tags })
      }
    }
    else {
      throw new Error(`${model}: 不支持独立模型以外的顶层语句`)
    }
  }
  if (!fields.length || !actions.size || !properties.length) {
    throw new Error(`${model}: 模型必须包含状态、动作和性质`)
  }
  const names = fields.join(',')
  const functions = new Set(file.statements.filter(ts.isFunctionDeclaration).map(node => node.name.text))
  for (const target of targets) {
    if (!functions.has(target)) {
      throw new Error(`${model}: 未知活性目标 ${target}`)
    }
  }
  const instrumented = `${source}
export function snapshot(){return {${names}}}
export function restore(input){({${names}}=input)}
export const initial=snapshot()
export const goals=[${[...targets].join(',')}]`
  const { outputText } = ts.transpileModule(instrumented, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
  const module = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
  return {
    actions,
    properties,
    module,
    initial: module.initial,
    step(before, name, args) {
      const action = actions.get(name)
      if (!action || args.length !== action.params.length || action.params.some(({ values }, i) => !values.includes(args[i]))) {
        throw new Error(`${model}: 未知动作或参数越界 ${name}(${JSON.stringify(args)})`)
      }
      module.restore(before)
      module[name](...args)
      return module.snapshot()
    },
  }
}

/** 固定声明顺序枚举实际可达边；只记录可观察转移，不把无状态变化的 guard 当成新边。 */
export function behavior(machine) {
  const { initial, actions, properties, module } = machine
  const hash = createHash('sha256')
  const calls = []
  for (const [name, { params, tags }] of actions) {
    hash.update(JSON.stringify([name, params, tags]))
    const inputs = params.reduce((rows, { values }) => rows.flatMap(row => values.map(value => [...row, value])), [[]])
    for (const args of inputs) {
      calls.push([name, args])
    }
  }
  hash.update(JSON.stringify(properties))
  const states = new Map([[JSON.stringify(initial), initial]])
  let edges = 0
  for (const [key, before] of states) {
    module.restore(before)
    hash.update(key)
    hash.update(JSON.stringify([...properties.map(([name]) => module[name](before)), ...module.goals.map(goal => goal())]))
    for (const [name, args] of calls) {
      const after = machine.step(before, name, args)
      const next = JSON.stringify(after)
      if (next === key) {
        continue
      }
      // 时序性质的公平性和循环仍由 TLC 验证；这里记录谓词在每条边上的结果。
      hash.update(JSON.stringify([name, args, next, properties.map(([property]) => module[property](before))]))
      edges++
      if (!states.has(next)) {
        if (states.size >= 10000) {
          throw new Error('单模型超过 10000 个状态，拒绝截断语义检查')
        }
        states.set(next, after)
      }
    }
  }
  return { states: states.size, edges, digest: hash.digest('hex') }
}
