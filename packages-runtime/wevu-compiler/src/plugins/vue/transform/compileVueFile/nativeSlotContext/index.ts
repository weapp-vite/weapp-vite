import type { SFCDescriptor } from 'vue/compiler-sfc'
import type { ComponentSourceInfo } from '../componentSources'
import type { SourceFacts } from '../sourceReader'
import type { CompileVueFileOptions } from '../types'
import type { ScriptFacts } from './script'
import { LRUCache } from 'lru-cache'
import { prepareSfcScriptCompile } from '../../../../../pageDeclaration'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse } from '../../../../../utils/babel'
import { resolveSfcBlockSrc } from '../../../../utils/vueSfc'
import { collectComponentSourceInfo } from '../componentSources'
import { analyzeScript, mayContainDynamicImport } from './script'
import { createSourceReader, normalizeSourceId } from './source'
import { analyzeTemplate } from './template'

export type { NativeSlotContextAnalysisCache } from './source'

type Descriptor = Pick<SFCDescriptor, 'script' | 'scriptSetup' | 'template'>

interface ParticipationNode {
  required: boolean
  edges: Set<string>
}

interface ModuleTracker {
  complete: boolean
  children: Map<string, CachedModuleAnalysis>
}

interface CachedModuleAnalysis {
  id: string
  task: Promise<SourceFacts | undefined>
  result: ScriptFacts
  // 仅记录直接边，兄弟模块复用同一份子图，不逐层复制传递依赖集合。
  children: ReadonlyMap<string, CachedModuleAnalysis>
}

interface InFlightModuleAnalysis {
  promise: Promise<CachedModuleAnalysis | undefined>
  runId: symbol
}

// 只记早停时从源码提取的静态请求，不保存路径、解析结果、AST 或上下文需求。
// 新一轮仍要逐条加载当前依赖，只有当前依赖证明 required 时才可以跳过解析。
const staticRequests = new LRUCache<string, readonly string[]>({
  max: 256,
  maxSize: 4 * 1024 * 1024,
  sizeCalculation: (requests, source) => 2 * source.length + requests.length * 16,
})

// 模块级静态分析结果按单文件 SourceFacts 弱引用缓存，随宿主 nativeSlotContextCache 删键或清空自动回收。
const dynamicImportCache = new WeakMap<SourceFacts, boolean>()
const moduleAnalysisCache = new WeakMap<SourceFacts, CachedModuleAnalysis>()
const moduleInFlightCache = new WeakMap<SourceFacts, InFlightModuleAnalysis>()
const activeRunWaitGraph = new Map<symbol, Set<symbol>>()

function hasWaitPath(from: symbol, target: symbol): boolean {
  const visited = new Set<symbol>([from])
  const queue: symbol[] = [from]
  for (let index = 0; index < queue.length; index++) {
    const waitingOn = activeRunWaitGraph.get(queue[index]!)
    if (!waitingOn) {
      continue
    }
    for (const next of waitingOn) {
      if (next === target) {
        return true
      }
      if (!visited.has(next)) {
        visited.add(next)
        queue.push(next)
      }
    }
  }
  return false
}

async function awaitInFlightModule(runId: symbol, inFlight: InFlightModuleAnalysis): Promise<CachedModuleAnalysis | undefined> {
  if (inFlight.runId === runId || hasWaitPath(inFlight.runId, runId)) {
    return undefined
  }
  let waitingOn = activeRunWaitGraph.get(runId)
  if (!waitingOn) {
    waitingOn = new Set()
    activeRunWaitGraph.set(runId, waitingOn)
  }
  waitingOn.add(inFlight.runId)
  try {
    return await inFlight.promise
  }
  finally {
    waitingOn.delete(inFlight.runId)
    if (waitingOn.size === 0) {
      activeRunWaitGraph.delete(runId)
    }
  }
}

function getSourceHasDynamicImport(input: SourceFacts): boolean {
  const cached = dynamicImportCache.get(input)
  if (cached !== undefined) {
    return cached
  }
  const detected = mayContainDynamicImport(input.source)
  dynamicImportCache.set(input, detected)
  return detected
}

/** 从当前输入重建依赖图，再将上下文需求沿组件拥有关系向上传播。 */
export async function analyzeNativeSlotContext({ descriptor, filename, options, components }: {
  descriptor: Descriptor
  filename: string
  options: CompileVueFileOptions | undefined
  components: ComponentSourceInfo
}): Promise<{ required: boolean, tags: Set<string>, dependencies: string[] }> {
  const runId = Symbol('native-slot-context-run')
  const rootId = normalizeSourceId(filename)
  const rootTemplate = analyzeTemplate(descriptor.template?.content ?? '', options?.template)
  const dependencies = new Set<string>()
  const sharedCache = options?.nativeSlotContextCache
  const sources = createSourceReader(options, dependencies)
  const runResolveCache = new Map<string, Promise<string | undefined>>()
  const resolveSource = (source: string, importer: string): Promise<string | undefined> => {
    const key = `${importer}\0${source}`
    let task = runResolveCache.get(key)
    if (!task) {
      task = sources.resolve(source, importer)
      runResolveCache.set(key, task)
    }
    return task
  }
  const graph = new Map<string, ParticipationNode>()
  const modules = new Map<string, ScriptFacts>()
  const moduleSnapshots = new Map<string, CachedModuleAnalysis>()
  const analyzingModules = new Set<string>()

  // 命中时仍按本轮 resolver 核对每条边。新增高优先级文件、别名或快照切换
  // 都可能在旧文件仍存在时改变解析结果。完整验证前不向本轮模块表提交任何节点。
  const reuseModule = async (cached: CachedModuleAnalysis) => {
    if (!sharedCache) {
      return false
    }
    const pending = new Set([cached])
    for (const entry of pending) {
      if (sharedCache.get(entry.id) !== entry.task || analyzingModules.has(entry.id)) {
        return false
      }
      if (modules.has(entry.id)) {
        if (moduleSnapshots.get(entry.id) !== entry) {
          return false
        }
        continue
      }
      for (const [source, child] of entry.children) {
        if (await resolveSource(source, entry.id) !== child.id) {
          return false
        }
        pending.add(child)
      }
    }
    // resolve 可能让出执行权；必须重新检查实际读取的 Promise，不能补采新版本。
    for (const entry of pending) {
      if (sharedCache.get(entry.id) !== entry.task) {
        return false
      }
    }
    for (const entry of pending) {
      dependencies.add(entry.id)
      modules.set(entry.id, entry.result)
      moduleSnapshots.set(entry.id, entry)
    }
    return true
  }

  const loadModule = async (
    source: string,
    importer: string,
    parentTracker?: ModuleTracker,
  ): Promise<ScriptFacts | undefined> => {
    const id = await resolveSource(source, importer)
    if (!id || id.endsWith('.vue')) {
      // 无扩展名的请求可在 SFC 与脚本之间换向，不能将未分析的边视为稳定。
      if (parentTracker) {
        parentTracker.complete = false
      }
      return undefined
    }
    const cachedInRun = modules.get(id)
    if (cachedInRun) {
      if (parentTracker) {
        const snapshot = moduleSnapshots.get(id)
        if (snapshot) {
          parentTracker.children.set(source, snapshot)
        }
        else {
          parentTracker.complete = false
        }
      }
      return cachedInRun
    }
    if (analyzingModules.has(id)) {
      if (parentTracker) {
        parentTracker.complete = false
      }
      return { required: true, imports: new Set(), exports: new Map() }
    }
    const task = sources.load(id)
    const input = await task
    if (!input) {
      if (parentTracker) {
        parentTracker.complete = false
      }
      return undefined
    }
    const current = () => sharedCache?.get(id) === task
    if (current()) {
      const cached = moduleAnalysisCache.get(input)
      if (cached && cached.id === id && await reuseModule(cached)) {
        parentTracker?.children.set(source, cached)
        return cached.result
      }
      const inFlight = moduleInFlightCache.get(input)
      if (inFlight) {
        const awaited = await awaitInFlightModule(runId, inFlight)
        if (awaited && awaited.id === id && await reuseModule(awaited)) {
          parentTracker?.children.set(source, awaited)
          return awaited.result
        }
      }
    }
    const tracker: ModuleTracker = { complete: current(), children: new Map() }
    const flight = tracker.complete && !moduleInFlightCache.has(input)
      ? Promise.withResolvers<CachedModuleAnalysis | undefined>()
      : undefined
    if (flight) {
      moduleInFlightCache.set(input, { promise: flight.promise, runId })
    }
    analyzingModules.add(id)
    let completedEntry: CachedModuleAnalysis | undefined
    try {
      const loadChild = (request: string) => loadModule(request, id, tracker)
      const requests = sharedCache && staticRequests.get(input.source)
      let result: ScriptFacts | undefined
      if (requests) {
        let required = false
        for (const request of requests) {
          const child = await loadChild(request)
          required ||= Boolean(child?.required)
        }
        if (required) {
          result = { required, imports: new Set(requests), exports: new Map() }
        }
      }
      if (!result) {
        try {
          input.ast ??= parse(input.source, BABEL_TS_MODULE_PARSER_OPTIONS)
        }
        catch {
          tracker.complete = false
        }
        if (input.ast) {
          result = await analyzeScript(input.ast, false, undefined, undefined, loadChild, getSourceHasDynamicImport(input))
          if (!requests && tracker.complete && result.staticOnly && tracker.children.size === result.imports.size) {
            const { imports } = result
            const specifiers = [...tracker.children.keys()]
            if (specifiers.every(request => imports.has(request))) {
              staticRequests.set(input.source, specifiers)
            }
          }
        }
        else {
          result = { required: true, imports: new Set(), exports: new Map() }
        }
      }
      modules.set(id, result)
      if (tracker.complete && current()) {
        completedEntry = { id, task, result, children: tracker.children }
        moduleSnapshots.set(id, completedEntry)
        moduleAnalysisCache.set(input, completedEntry)
        parentTracker?.children.set(source, completedEntry)
      }
      else if (parentTracker) {
        parentTracker.complete = false
      }
      return result
    }
    finally {
      analyzingModules.delete(id)
      if (flight) {
        if (moduleInFlightCache.get(input)?.runId === runId) {
          moduleInFlightCache.delete(input)
        }
        flight.resolve(completedEntry)
      }
    }
  }
  const pending: string[] = []
  const enqueue = (input: string) => {
    const id = normalizeSourceId(input)
    dependencies.add(id)
    if (!graph.has(id)) {
      graph.set(id, { required: false, edges: new Set() })
      pending.push(id)
    }
    return id
  }
  const addImports = async (node: ParticipationNode, imports: Set<string>, importer: string) => {
    for (const source of imports) {
      const id = await resolveSource(source, importer)
      if (id) {
        node.edges.add(enqueue(id))
      }
      else {
        node.required = true
      }
    }
  }
  const addComponent = async (node: ParticipationNode, current: Descriptor, id: string, info: ComponentSourceInfo) => {
    const template = id === rootId ? rootTemplate : analyzeTemplate(current.template?.content ?? '', options?.template)
    node.required ||= template.required || Boolean(current.template?.lang && current.template.lang !== 'html')
    for (const tag of template.tags) {
      if (!info.wevuComponentTags.has(tag)) {
        node.required = true
      }
      const source = info.resolvedComponentIds.get(tag)
      if (source) {
        node.edges.add(enqueue(source))
      }
      else {
        node.required = true
      }
    }
    const script = await analyzeScript(current.script?.content ?? '', true, current.scriptSetup?.content, template.expressions, source => loadModule(source, id))
    node.required ||= script.required
    await addImports(node, script.imports, id)
  }

  enqueue(rootId)
  for (const id of pending) {
    const node = graph.get(id)!
    if (id === rootId) {
      node.required ||= Boolean(options?.pageLayout || options?.appShell)
      // 当前 descriptor 是调用者的权威输入，不能被磁盘或旧缓存覆盖。
      for (const block of [descriptor.template, descriptor.script, descriptor.scriptSetup]) {
        if (!block?.src) {
          continue
        }
        const sourceId = await resolveSource(block.src, id)
        if (sourceId) {
          dependencies.add(sourceId)
        }
        else {
          node.required = true
        }
        if (!options?.sfcSrc) {
          node.required = true
        }
      }
      await addComponent(node, descriptor, id, components)
      continue
    }
    // 已分析脚本的直接边仍要参与分类，但不必再读取、归一化同一份源码。
    const analyzed = modules.get(id)
    if (analyzed) {
      node.required ||= analyzed.required
      await addImports(node, analyzed.imports, id)
      continue
    }
    const facts = await sources.load(id)
    if (!facts || facts.invalid) {
      node.required = true
      continue
    }
    if (!facts.descriptor) {
      const script = await loadModule(id, id)
      node.required ||= !script || script.required
      if (script) {
        await addImports(node, script.imports, id)
      }
      continue
    }
    let current = facts.descriptor
    try {
      const resolved = await resolveSfcBlockSrc({ ...current, styles: [] }, id, {
        ...options?.sfcSrc,
        resolveId: (source, importer) => resolveSource(source, importer ?? id),
        readFile: async (sourceId) => {
          const source = await sources.load(sourceId)
          if (!source) {
            throw new Error(`Unavailable source: ${sourceId}`)
          }
          return source.source
        },
      })
      current = resolved.descriptor
      for (const dependency of resolved.deps) {
        dependencies.add(normalizeSourceId(dependency))
      }
      if (resolved.scriptResolvedId || resolved.scriptSetupResolvedId) {
        current = prepareSfcScriptCompile(facts.source, id, current, false, resolved, false)?.descriptor ?? current
      }
    }
    catch {
      node.required = true
      for (const block of [current.template, current.script, current.scriptSetup]) {
        if (block?.src) {
          await resolveSource(block.src, id)
        }
      }
    }
    try {
      const info = await collectComponentSourceInfo({
        descriptor: current,
        descriptorForCompile: current,
        filename: id,
        compileOptions: options,
        autoUsingComponents: options?.autoUsingComponents,
        autoImportTags: options?.autoImportTags,
      })
      await addComponent(node, current, id, info)
    }
    catch {
      node.required = true
    }
  }

  const classifications = new Map<string, boolean>()
  const visiting = new Set<string>()
  const required = (id: string): boolean => {
    if (visiting.has(id)) {
      return true
    }
    const cached = classifications.get(id)
    if (cached !== undefined) {
      return cached
    }
    const node = graph.get(id)
    if (!node) {
      return true
    }
    visiting.add(id)
    let result = node.required
    for (const dependency of node.edges) {
      // 不短路：同一轮仍须分类其余分支和循环，且不把闭包写入共享缓存。
      result = required(dependency) || result
    }
    visiting.delete(id)
    classifications.set(id, result)
    return result
  }
  const rootRequired = required(rootId)
  const tags = new Set<string>()
  for (const tag of rootTemplate.tags) {
    if (!components.wevuComponentTags.has(tag)) {
      continue
    }
    const source = components.resolvedComponentIds.get(tag)
    if (!source || required(normalizeSourceId(source))) {
      tags.add(tag)
    }
  }
  dependencies.delete(rootId)
  return { required: rootRequired, tags, dependencies: [...dependencies] }
}
