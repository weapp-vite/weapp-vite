import type { CaseInventory } from './inventoryAnalyzer'
import type { InventorySourceReader } from './inventorySourceReader'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { assertDomInventoryUntracked, DOM_INVENTORY_FILES } from '../../../scripts/dom-inventory-policy.mjs'
import { resolveVerificationTopology } from '../../../scripts/verification/topology.ts'
import { chunkExtraCases, chunkMatrixCases, runtimeBaseRoutes, selectIdeRuntimeChunkExtraCases, selectIdeRuntimeChunkMatrixCases } from '../../chunk-modes.matrix'
import { CAPABILITY_FALLBACK_HOSTS, capabilityFallbackScenarios } from '../../ide/statefulHmrDom/capabilityFallbackCases'
import { getIdeExhaustiveTasks, getIdeHeadlessTasks } from '../e2e-suite-manifest'
import { ACCEPTANCE_ROOT } from './helpers'
import { analyzeCaseSource, importedSuiteInvocations, readCaseInventory, readFactoryTitle } from './inventoryAnalyzer'
import { formatDomAcceptanceInventory } from './inventoryFormatting'
import { createInventorySourceReader } from './inventorySourceReader'
import { collectInventorySources } from './inventorySources'
import { readSelectedAcceptanceCases } from './selectedCases'

export { formatDomAcceptanceInventory } from './inventoryFormatting'

function readTaskCaseSources(root: string, label: string, templates: string[] | undefined, readSource: InventorySourceReader) {
  const file = `e2e/${label}`
  const source = readSource(file)
  const capabilityHost = readFactoryTitle(source, file, 'createHmrCapabilityFallbackSuite')
  if (typeof capabilityHost === 'string') {
    const host = CAPABILITY_FALLBACK_HOSTS.find(host => host === capabilityHost)
    if (!host) {
      throw new Error(`Unknown capability fallback host: ${capabilityHost}`)
    }
    const factory = 'e2e/ide/statefulHmrDom/capabilityFallback.ts'
    return analyzeCaseSource(readSource(factory), factory, [], {
      host,
      scenarios: capabilityFallbackScenarios(host),
    })
  }
  const cases = readCaseInventory(root, file, templates, new Set(), readSource)
  const importedSuites = importedSuiteInvocations(source, file).flatMap(({ file: helperFile, call }) => {
    const helperSource = readSource(helperFile)
    return analyzeCaseSource(`${helperSource.getFullText()}\n${call}`, helperFile)
  })
  cases.push(...importedSuites)
  const title = readFactoryTitle(source, file, 'createChunkModesRuntimeSuite')
  if (typeof title !== 'string') {
    return cases
  }
  const runtimeCases = label.includes('.extras.')
    ? selectIdeRuntimeChunkExtraCases(chunkExtraCases)
    : selectIdeRuntimeChunkMatrixCases(chunkMatrixCases).filter(item => item.strategy === (label.includes('.duplicate.') ? 'duplicate' : 'hoist'))
  const runtimeCasesWithRoutes = runtimeCases.map(item => ({ ...item, routes: runtimeBaseRoutes }))
  // hoist suite 还包含主包动态 relay 的专项回归，必须与测试实际注册的 case 保持一致。
  if (label === 'ide/chunk-modes.runtime.hoist.test.ts' && !runtimeCasesWithRoutes.some(item => item.id === 'hoist-common-none-preserve')) {
    runtimeCasesWithRoutes.push({
      id: 'hoist-common-none-preserve',
      env: {},
      routes: runtimeBaseRoutes,
    })
  }
  const factory = 'e2e/ide/chunk-modes.runtime.shared.ts'
  return analyzeCaseSource(readSource(factory), factory, [], {
    suiteName: title,
    runtimeCases: runtimeCasesWithRoutes,
  })
    .map(item => ({
      ...item,
      notes: [...item.notes, 'Each chunk topology reLaunches every runtimeBaseRoutes page through withBaseRoutes'],
    }))
}

/** 同一操作共享静态分析，所有直接与导入源码仍按字节重新确认。 */
export function createTaskCaseReader(root: string, readSource: InventorySourceReader = createInventorySourceReader(root)) {
  const tasks = new Map<string, { cases: CaseInventory[], sources: Map<string, ReturnType<InventorySourceReader>> }>()
  return (label: string, templates?: string[]): CaseInventory[] => {
    const key = JSON.stringify([label, templates ?? []])
    const previous = tasks.get(key)
    if (previous && [...previous.sources].every(([file, source]) => readSource(file) === source)) {
      return structuredClone(previous.cases)
    }
    const sources = new Map<string, ReturnType<InventorySourceReader>>()
    const cases = readTaskCaseSources(root, label, templates, (file) => {
      const source = readSource(file)
      sources.set(file, source)
      return source
    })
    tasks.set(key, { cases, sources })
    return structuredClone(cases)
  }
}

export function readTaskCases(root: string, label: string, templates?: string[]) {
  return createTaskCaseReader(root)(label, templates)
}

export function createDomAcceptanceInventory(root = ACCEPTANCE_ROOT) {
  const executionTopology = resolveVerificationTopology()
  const headlessLabels = new Set(getIdeHeadlessTasks().map(task => task.label))
  const readCases = createTaskCaseReader(root)
  const tasks = getIdeExhaustiveTasks().map((task) => {
    const acceptanceSource = task.acceptanceSource ?? task.label
    const cases = readCases(acceptanceSource, task.acceptanceTemplates)
    const selected = readSelectedAcceptanceCases({ ...process.env, ...task.env })
    const plannedCases = selected
      ? selected.map((item) => {
          if (item.file !== `e2e/${acceptanceSource}`) {
            throw new Error(`Selected DOM case source does not match ${task.label}`)
          }
          const match = cases.find(candidate => candidate.name === item.name)
          if (!match) {
            throw new Error(`Selected DOM case is not declared in ${acceptanceSource}: ${item.name}`)
          }
          return match
        })
      : cases
    return {
      task: task.label,
      acceptanceSource: task.acceptanceSource,
      scope: task.outOfScopeReason ? 'out-of-scope' : 'wechat',
      reason: task.outOfScopeReason ?? null,
      providers: task.outOfScopeReason ? ['swan'] : headlessLabels.has(task.label) ? ['devtools', 'headless'] : ['devtools'],
      templates: task.acceptanceTemplates ?? [],
      cases: plannedCases,
    }
  })
  const wechat = tasks.filter(task => task.scope === 'wechat')
  const cases = wechat.flatMap(task => task.cases)
  return {
    schemaVersion: 1,
    kind: 'static-plan-inventory',
    executionTopology,
    summary: {
      taskCount: tasks.length,
      wechatTaskCount: wechat.length,
      outOfScopeTaskCount: tasks.length - wechat.length,
      expandedCaseDeclarations: cases.length,
      casesWithPlan: cases.filter(item => item.plans.length).length,
      casesMissingPlan: cases.filter(item => !item.plans.length).length,
      unresolvedParameterizations: cases.filter(item => item.notes.some(note => note.startsWith('Dynamic'))).length,
      tasksWithoutCaseDeclarations: wechat.filter(task => !task.cases.length).length,
    },
    tasks,
    sources: collectInventorySources(root, [
      ...tasks.map(task => `e2e/${task.acceptanceSource ?? task.task}`),
      'e2e/scripts/e2e-suite-manifest.ts',
      'e2e/scripts/domAcceptanceReport/inventory.ts',
    ]),
  }
}

function cell(value: string) {
  return value.replaceAll('|', '\\|').replaceAll('\n', ' ').replaceAll('`', '\\`')
}

export function assertDomAcceptanceInventoryComplete(inventory: Pick<ReturnType<typeof createDomAcceptanceInventory>, 'summary'>) {
  const { casesMissingPlan, unresolvedParameterizations, tasksWithoutCaseDeclarations } = inventory.summary
  if (casesMissingPlan || unresolvedParameterizations || tasksWithoutCaseDeclarations) {
    throw new Error(`DOM inventory incomplete: ${casesMissingPlan} cases missing plans, ${unresolvedParameterizations} unresolved parameterizations, ${tasksWithoutCaseDeclarations} tasks without cases`)
  }
}

export function renderDomAcceptanceInventory(inventory: ReturnType<typeof createDomAcceptanceInventory>) {
  const lines = [
    '# 微信 IDE DOM 验收清单',
    '',
    '本文件由 `e2e/scripts/domAcceptanceReport/inventory.ts` 从 exhaustive manifest 和 TypeScript AST 生成。它记录源码中的计划接入情况，不代表运行通过。最终验收以同一提交的严格 IDE JSON 报告为准。',
    '',
    '字面量参数表与模板 runner 子任务已展开；动态表会显式标注。一个 case 内的多路由操作保留在 routes/operations；模板的完整 route/checkpoint 定义见 plan source。GitHub aggregate 的直接测试导入递归展开。',
    '',
    'JSON 中的 sources 保存测试和本地 E2E 依赖的 SHA-256。清单仅供本地查看和 CI artifact 下载，不提交到 Git；check 始终从当前源码验证覆盖。',
    '',
    `- 任务：${inventory.summary.taskCount}；微信：${inventory.summary.wechatTaskCount}；范围外：${inventory.summary.outOfScopeTaskCount}。`,
    `- 展开的 case 声明：${inventory.summary.expandedCaseDeclarations}；已接入计划：${inventory.summary.casesWithPlan}；缺计划：${inventory.summary.casesMissingPlan}。`,
    `- 未解析的动态参数化：${inventory.summary.unresolvedParameterizations}；未发现 case 声明的微信任务：${inventory.summary.tasksWithoutCaseDeclarations}。`,
    '',
    '重新生成：`node --import tsx e2e/scripts/domAcceptanceReport/inventory.ts --write`。',
    '',
    '## 任务覆盖',
    '',
    '| Task | Providers | Cases | Plans | Missing | Scope |',
    '| --- | --- | ---: | ---: | ---: | --- |',
  ]
  for (const task of inventory.tasks) {
    lines.push(`| ${task.task} | ${task.providers.join(', ')} | ${task.cases.length} | ${task.cases.filter(item => item.plans.length).length} | ${task.scope === 'wechat' ? task.cases.filter(item => !item.plans.length).length : '-'} | ${task.scope} |`)
  }
  for (const task of inventory.tasks) {
    lines.push('', `## ${task.task}`, '')
    if (task.reason) {
      lines.push(task.reason, '')
    }
    if (!task.cases.length) {
      lines.push('未静态发现 case；严格 reporter 必须在执行收集后确认非空。', '')
    }
    for (const item of task.cases) {
      lines.push(`### ${cell(item.name)}`, '', `- Source: \`${item.source}\``, `- Plan: ${item.plans.length ? 'registered in source; runtime verification required' : 'MISSING'}`)
      for (const plan of item.plans) {
        lines.push(`- Registration: \`${plan.registration}\`; fixture: \`${cell(plan.fixture)}\`; checkpoints: \`${cell(plan.checkpoints)}\`; source: \`${plan.source}\``)
      }
      if (item.providerApplicability) {
        lines.push(`- Applicable providers: ${item.providerApplicability.providers.join(', ') || 'none'}`)
        for (const condition of item.providerApplicability.conditions) {
          lines.push(`- Provider condition: \`${condition.modifier}(${cell(condition.expression)})\` at \`${condition.source}\``)
        }
      }
      if (item.routes.length) {
        lines.push(`- Routes: ${item.routes.map(route => `\`${cell(route)}\``).join(', ')}`)
      }
      if (item.operations.length) {
        lines.push(`- Operations: ${item.operations.map(operation => `\`${cell(operation)}\``).join(', ')}`)
      }
      for (const note of item.notes) {
        lines.push(`- ${note}`)
      }
      lines.push('')
    }
  }
  return `${lines.join('\n').trimEnd()}\n`
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const inventory = createDomAcceptanceInventory()
  if (process.argv.includes('--write')) {
    const markdown = await formatDomAcceptanceInventory(renderDomAcceptanceInventory(inventory))
    fs.writeFileSync(path.join(ACCEPTANCE_ROOT, DOM_INVENTORY_FILES[0]), `${JSON.stringify(inventory, null, 2)}\n`)
    fs.writeFileSync(path.join(ACCEPTANCE_ROOT, DOM_INVENTORY_FILES[1]), markdown)
  }
  if (process.argv.includes('--check')) {
    assertDomInventoryUntracked(ACCEPTANCE_ROOT)
    assertDomAcceptanceInventoryComplete(inventory)
  }
  console.log(JSON.stringify(inventory.summary, null, 2))
}
