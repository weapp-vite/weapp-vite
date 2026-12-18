import type { SFCDescriptor } from 'vue/compiler-sfc'
import type { ComponentSourceInfo } from '../componentSources'
import type { SourceFacts } from '../sourceReader'
import type { CompileVueFileOptions } from '../types'
import type { ScriptFacts } from './script'
import type { NativeSlotContextAnalysisCache } from './source'
import { prepareSfcScriptCompile } from '../../../../../pageDeclaration'
import { BABEL_TS_MODULE_PARSER_OPTIONS, parse } from '../../../../../utils/babel'
import { resolveSfcBlockSrc } from '../../../../utils/vueSfc'
import { collectComponentSourceInfo } from '../componentSources'
import { analyzeScript } from './script'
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
  deps: Set<string>
  loadedDeps: Map<string, Promise<SourceFacts | undefined> | undefined>
}

interface CachedModuleAnalysis {
  result: ScriptFacts
  deps: Set<string>
  loadedDeps: Map<string, Promise<SourceFacts | undefined> | undefined>
}

interface InFlightModuleAnalysis {
  promise: Promise<CachedModuleAnalysis | undefined>
  runId: symbol
}

const DYNAMIC_IMPORT_OR_REQUIRE_RE = /\b(?:import|require)\s*\(/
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
  const detected = DYNAMIC_IMPORT_OR_REQUIRE_RE.test(input.source)
  dynamicImportCache.set(input, detected)
  return detected
}

function isCachedAnalysisValid(
  sharedCache: NativeSlotContextAnalysisCache | undefined,
  loadedDeps: Map<string, Promise<SourceFacts | undefined> | undefined>,
): boolean {
  if (!sharedCache) {
    return false
  }
  for (const [depId, snapshot] of loadedDeps) {
    if (sharedCache.get(depId) !== snapshot) {
      return false
    }
  }
  return true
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

  const mergeTracker = (
    target: ModuleTracker | undefined,
    source: Pick<ModuleTracker, 'deps' | 'loadedDeps'>,
  ) => {
    if (!target) {
      return
    }
    for (const dep of source.deps) {
      target.deps.add(dep)
    }
    for (const [depId, snapshot] of source.loadedDeps) {
      if (!target.loadedDeps.has(depId)) {
        target.loadedDeps.set(depId, snapshot)
      }
    }
  }

  const applyCachedModule = (
    id: string,
    cached: CachedModuleAnalysis,
    parentTracker?: ModuleTracker,
  ) => {
    for (const dep of cached.deps) {
      dependencies.add(dep)
    }
    mergeTracker(parentTracker, cached)
    modules.set(id, cached.result)
    moduleSnapshots.set(id, cached)
    return cached.result
  }

  const loadModule = async (
    source: string,
    importer: string,
    parentTracker?: ModuleTracker,
  ): Promise<ScriptFacts | undefined> => {
    const id = await resolveSource(source, importer)
    if (!id) {
      if (parentTracker) {
        parentTracker.complete = false
      }
      return undefined
    }
    if (id.endsWith('.vue')) {
      return undefined
    }
    if (parentTracker) {
      parentTracker.deps.add(id)
    }
    const cachedInRun = modules.get(id)
    if (cachedInRun) {
      const snapshot = moduleSnapshots.get(id)
      if (snapshot) {
        return applyCachedModule(id, snapshot, parentTracker)
      }
      if (parentTracker) {
        parentTracker.complete = false
      }
      return cachedInRun
    }
    if (analyzingModules.has(id)) {
      if (parentTracker) {
        parentTracker.complete = false
      }
      return { required: true, imports: new Set(), exports: new Map() }
    }
    const input = await sources.load(id)
    if (parentTracker && sharedCache) {
      parentTracker.loadedDeps.set(id, sharedCache.get(id))
    }
    if (!input) {
      if (parentTracker) {
        parentTracker.complete = false
      }
      return undefined
    }
    const cachedAnalysis = sharedCache ? moduleAnalysisCache.get(input) : undefined
    if (cachedAnalysis && isCachedAnalysisValid(sharedCache, cachedAnalysis.loadedDeps)) {
      return applyCachedModule(id, cachedAnalysis, parentTracker)
    }
    const inFlight = sharedCache ? moduleInFlightCache.get(input) : undefined
    if (inFlight) {
      const awaited = await awaitInFlightModule(runId, inFlight)
      if (awaited && isCachedAnalysisValid(sharedCache, awaited.loadedDeps)) {
        return applyCachedModule(id, awaited, parentTracker)
      }
    }
    try {
      input.ast ??= parse(input.source, BABEL_TS_MODULE_PARSER_OPTIONS)
    }
    catch {
      const result: ScriptFacts = { required: true, imports: new Set(), exports: new Map() }
      modules.set(id, result)
      if (parentTracker) {
        parentTracker.complete = false
      }
      return result
    }
    const tracker: ModuleTracker = {
      complete: true,
      deps: new Set([id]),
      loadedDeps: new Map(sharedCache ? [[id, sharedCache.get(id)]] : []),
    }
    let resolveInFlight: ((value: CachedModuleAnalysis | undefined) => void) | undefined
    const ownsInFlight = Boolean(sharedCache && !moduleInFlightCache.has(input))
    if (ownsInFlight) {
      const promise = new Promise<CachedModuleAnalysis | undefined>((resolve) => {
        resolveInFlight = resolve
      })
      moduleInFlightCache.set(input, { promise, runId })
    }
    analyzingModules.add(id)
    let completedEntry: CachedModuleAnalysis | undefined
    try {
      const result = await analyzeScript(
        input.ast,
        false,
        undefined,
        undefined,
        nextSource => loadModule(nextSource, id, tracker),
        getSourceHasDynamicImport(input),
      )
      modules.set(id, result)
      if (tracker.complete) {
        completedEntry = { result, deps: tracker.deps, loadedDeps: tracker.loadedDeps }
        moduleSnapshots.set(id, completedEntry)
        if (sharedCache) {
          moduleAnalysisCache.set(input, completedEntry)
        }
      }
      else if (parentTracker) {
        parentTracker.complete = false
      }
      mergeTracker(parentTracker, tracker)
      return result
    }
    finally {
      analyzingModules.delete(id)
      if (ownsInFlight) {
        if (moduleInFlightCache.get(input)?.runId === runId) {
          moduleInFlightCache.delete(input)
        }
        resolveInFlight?.(completedEntry)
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
    const facts = await sources.load(id)
    if (!facts || facts.invalid) {
      node.required = true
      continue
    }
    if (!facts.descriptor) {
      const script = modules.get(id) ?? await loadModule(id, id)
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
