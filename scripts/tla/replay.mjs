import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { loadMachine } from './machine.mjs'
import { indexModels } from './models.mjs'

// tla 0.0.22 的活性反例有时导出整个解释器堆；只保留全局声明环境里的模型标量。
function project([id, state]) {
  if (!state.heap) {
    return [id, state]
  }
  const { envs, globalEnv } = state.heap
  const records = envs.pages.flat()
  const bindings = records[records[globalEnv - 1].declRec - 1].b
  const values = {}
  for (const [encoded, { value: { type, value } }] of Object.entries(bindings)) {
    const key = String.fromCharCode(...JSON.parse(`[${encoded.slice(2, -2)}]`))
    if (type === 'boolean') {
      values[key] = value
    }
    else if (type === 'string') {
      values[key] = String.fromCharCode(...value)
    }
    else if (type === 'number' && value.k === 'int') {
      values[key] = value.i
    }
    else {
      throw new Error(`无法回放非标量状态：${key}`)
    }
  }
  return [id, values]
}

export function projectTrace({ counterexample }) {
  return {
    counterexample: {
      state: counterexample.state.map(project),
      action: counterexample.action.map(([from, call, to]) => [project(from), call, project(to)]),
    },
  }
}

/** TLC JSON 用编号引用状态，参数名可能经转译器重命名，须按 parameters 的顺序取 context。 */
export function replay(machine, trace, report = () => {}) {
  const { state, action } = trace.counterexample
  assert(Array.isArray(state) && state.length > 0 && Array.isArray(action), '无效的 TLC 状态或动作')
  assert(action.length === state.length - 1 || action.length === state.length, '轨迹缺边或多边')
  let current = machine.initial
  assert.deepEqual(state[0], [1, current], '初始状态不一致')
  for (const [i, [from, call, to]] of action.entries()) {
    const loop = i === state.length - 1
    const target = loop ? to[0] : i + 2
    assert(Number.isInteger(target) && target >= 1 && target <= state.length, '非法循环目标')
    assert.deepEqual(from, [i + 1, current], `第 ${i + 1} 步起点不连续`)
    assert.deepEqual(to, [target, state[target - 1][1]], `第 ${i + 1} 步终点不一致`)
    assert.equal(state[target - 1][0], target, '状态编号不连续')
    if (loop && target === i + 1) {
      report(`${target} → ${target} Stuttering`)
      continue
    }
    const args = (call.parameters ?? []).map((key) => {
      assert(Object.hasOwn(call.context, key), `缺少动作参数 ${key}`)
      return call.context[key]
    })
    const label = `${i + 1} → ${target} ${call.name}(${args.map(arg => JSON.stringify(arg)).join(', ')})`
    report(label)
    current = machine.step(current, call.name, args)
    assert.deepEqual(current, to[1], `轨迹分歧：${label}`)
    for (const [name, tags] of machine.properties) {
      if (!tags.some(tag => tag.startsWith('@leadsTo ')) && machine.module[name](from[1]) === false) {
        report(`违反性质：${name}`)
      }
    }
  }
  return current
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [model, trace] = process.argv.slice(2)
  if (process.argv.length !== 4 || !indexModels().some(item => item.model === model)) {
    throw new Error('用法：pnpm tla:replay <已登记的模型路径> <TLC JSON 文件>')
  }
  replay(await loadMachine(model), projectTrace(JSON.parse(readFileSync(trace, 'utf8'))), console.log)
  console.log('[tla] 反例状态路径已重现；性质是否违反以原始 TLC 报告为准。')
}
