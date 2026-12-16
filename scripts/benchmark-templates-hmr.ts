/* eslint-disable ts/no-use-before-define */
import type { HmrProfileJsonSample } from '../packages/weapp-vite/src/analyze/hmr'
import type { BenchmarkHmrRuntime } from './benchmarkTemplatesHmr/profile'
import type { SequenceErrorEvidence } from './editSequence/errorEvidence'
import type { StatefulHmrAuditEvent } from './workspace-hmr/statefulAuditUpdate'
import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { access, cp, mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE } from '@weapp-core/constants'
/* eslint-disable-next-line e18e/ban-dependencies -- CI 性能脚本需要跨平台运行一次性 CLI prepare。 */
import { execa } from 'execa'
import { sampleHeapAfterGc, waitForInspectorUrl } from '../e2e/utils/dev-memory'
import { createDevBuildCompletion } from '../e2e/utils/devBuildCompletion'
import { readEmittedStylesheet } from '../e2e/utils/emittedStylesheet'
import { replaceFileByRename } from '../e2e/utils/hmr-helpers'
import { runWithCleanup } from '../e2e/utils/runWithCleanup'
import { attributeHmrProfile } from '../packages/weapp-vite/src/analyze/hmr/attribution'
import { readHmrProfileLines } from '../packages/weapp-vite/src/analyze/hmr/reader'
import { readDeclaredScenarios } from './benchmarkTemplatesHmr/declaredScenarios'
import { sanitizeBenchmarkDevLog } from './benchmarkTemplatesHmr/diagnostics'
import { createBenchmarkEditSchedule } from './benchmarkTemplatesHmr/editSchedule'
import { createEmittedScriptReader, waitForBenchmarkOutput } from './benchmarkTemplatesHmr/emittedOutput'
import { createBenchmarkDevEnv } from './benchmarkTemplatesHmr/environment'
import { captureBenchmarkFailureEvidence, serializeBenchmarkError, writeBenchmarkCleanupFailureEvidence } from './benchmarkTemplatesHmr/failureEvidence'
import { waitForBenchmarkInitialOutputs } from './benchmarkTemplatesHmr/initialOutput'
import { mutateJsonMarker } from './benchmarkTemplatesHmr/jsonMutation'
import { isNativeBenchmarkScriptEntry } from './benchmarkTemplatesHmr/nativeEntry'
import { createBenchmarkOutputChanges } from './benchmarkTemplatesHmr/outputChanges'
import { compareBenchmarkOutputs, snapshotBenchmarkOutputs } from './benchmarkTemplatesHmr/outputScope'
import { collectBenchmarkHmrPhaseProfile, findBenchmarkHmrProfileSample } from './benchmarkTemplatesHmr/profile'
import { restoreBenchmarkSource } from './benchmarkTemplatesHmr/sourceRestore'
import { normalizeBenchmarkStylesheet } from './benchmarkTemplatesHmr/styleOutput'
import { startBenchmarkDevProcess } from './performanceGate/devShutdown'
import { injectVueStyleRule, parseStatefulHmrControlSource } from './workspace-hmr/scenarios'
import { measureStatefulTemplateArtifact } from './workspace-hmr/statefulArtifactMeasurement'
import { StatefulHmrAuditClient } from './workspace-hmr/statefulAuditClient'
import { waitForStatefulHmrAuditUpdate } from './workspace-hmr/statefulAuditUpdate'

type ScenarioGroup
  = | 'app-json'
    | 'app-style'
    | 'json'
    | 'native-script'
    | 'native-style'
    | 'native-template'
    | 'vue-json'
    | 'vue-script'
    | 'vue-style'
    | 'vue-template'

type SamplePhase = 'edit' | 'restore'

export interface TemplateCase {
  id: string
  sourceRoot: string
  templateRoot: string
  workspaceRoot: string
}

export interface ScenarioCase {
  id: string
  group: ScenarioGroup
  label: string
  outputFile: string
  outputMarker?: (marker: string) => string
  sourceFile: string
  mutate: (source: string, marker: string) => string
  readOutput?: () => Promise<string>
}

interface ScenarioSample extends HmrProfileJsonSample {
  attribution: ReturnType<typeof attributeHmrProfile>
  outputChanges?: ReturnType<typeof compareBenchmarkOutputs>
  inputSha256?: string
  profileStatus: Awaited<ReturnType<typeof collectBenchmarkHmrPhaseProfile>>['status']
  runtimeBefore: BenchmarkHmrRuntime
  runtimeAfter: BenchmarkHmrRuntime
  timingSource: 'compiler-profile' | 'output-observation'
  phase?: SamplePhase
  phaseOffsetMs?: number
  phaseWaitMs?: number
  measurementStartedAtEpochMs?: number
  heapUsedBytes?: number
  rssBytes?: number
  wallMs: number
}

interface ScenarioResult {
  averageMs?: number
  averageWallMs?: number
  error?: string
  group: ScenarioGroup
  id: string
  label: string
  maxMs?: number
  maxWallMs?: number
  outputFile: string
  overBudget: boolean
  samples: ScenarioSample[]
  cycles?: Array<{ edit: ScenarioSample, restore: ScenarioSample }>
  sourceFile: string
  diagnostics?: {
    phase: string
    classicCompletionFailed?: boolean
    transport: Array<StatefulHmrAuditEvent & { phase: string }>
    source?: { bytes: number, sha256: string, containsMarker: boolean }
    sourceError?: string
    output?: { bytes: number, sha256: string, containsMarker: boolean }
    outputError?: string
    artifact?: string
    artifactError?: string
    error?: SequenceErrorEvidence
    cleanupError?: SequenceErrorEvidence
  }
}

interface TemplateResult {
  devLog?: string
  error?: string
  errorEvidence?: SequenceErrorEvidence
  id: string
  project: {
    source: string
    workspace: string
  }
  scenarioCount: number
  scenarios: ScenarioResult[]
  startupMs?: number
}

interface BenchmarkReport {
  budgetMs: number
  budgetMetric: 'wallMs'
  generatedAt: string
  requestedRuntime: string | null
  iterations: number
  summary: {
    maxMs?: number
    maxWallMs?: number
    measuredScenarioCount: number
    overBudgetCount: number
    failedTemplateCount: number
    failedScenarioCount: number
    templateCount: number
    scenarioCount: number
  }
  templates: TemplateResult[]
  profileTimeoutMs: number
  profileEnabled: boolean
  outputScopeEnabled: boolean
  markerSeed: string
  sampleMode: 'best-of-cycle' | 'edit-only'
  timingSchedule?: { seed: string, spanMs: number, placement: 'before-edit-outside-wall', algorithm: 'sha256-xorshift32-stratified-centers-v1' }
  timeoutMs: number
}

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(process.env.TEMPLATES_HMR_REPO_ROOT ?? path.resolve(__dirname, '..'))
const templatesRoot = path.join(repoRoot, 'templates')
const workspaceRoot = path.resolve(process.env.TEMPLATES_HMR_WORKSPACE_ROOT ?? path.join(repoRoot, '.tmp/templates-hmr-workspaces'))
const reportRoot = path.resolve(process.env.TEMPLATES_HMR_REPORT_DIR ?? path.join(repoRoot, '.tmp/templates-hmr-report'))
const reportJsonPath = path.join(reportRoot, 'report.json')
const reportMdPath = path.join(reportRoot, 'report.md')
const cliPath = path.resolve(process.env.TEMPLATES_HMR_CLI_PATH ?? path.join(repoRoot, 'packages/weapp-vite/bin/weapp-vite.js'))
const iterations = readPositiveIntegerEnv('TEMPLATES_HMR_ITERATIONS', 1)
const budgetMs = readPositiveIntegerEnv('TEMPLATES_HMR_BUDGET_MS', 500)
const timeoutMs = readPositiveIntegerEnv('TEMPLATES_HMR_TIMEOUT_MS', 30_000)
const profileTimeoutMs = readPositiveIntegerEnv('TEMPLATES_HMR_PROFILE_TIMEOUT_MS', 15_000)
const profileEnabled = process.env.TEMPLATES_HMR_PROFILE !== '0'
const observeOutputScope = process.env.TEMPLATES_HMR_OUTPUT_SCOPE === '1'
const markerSeed = process.env.TEMPLATES_HMR_MARKER_SEED ?? Date.now().toString(36)
if (!/^[\w-]+$/.test(markerSeed)) {
  throw new Error('TEMPLATES_HMR_MARKER_SEED must contain only letters, digits, underscores or hyphens')
}
const startupTimeoutMs = readPositiveIntegerEnv('TEMPLATES_HMR_STARTUP_TIMEOUT_MS', 120_000)
const settleMs = readPositiveIntegerEnv('TEMPLATES_HMR_SETTLE_MS', 300)
const timingSeed = process.env.TEMPLATES_HMR_TIMING_SEED
const timingSpanMs = Number(createBenchmarkDevEnv().CHOKIDAR_INTERVAL)
const sampleMode = process.env.TEMPLATES_HMR_SAMPLE_MODE === 'edit-only' ? 'edit-only' : 'best-of-cycle'
const maxScenariosPerTemplate = readOptionalPositiveIntegerEnv('TEMPLATES_HMR_MAX_SCENARIOS_PER_TEMPLATE')
const keepWorkspace = process.env.TEMPLATES_HMR_KEEP_WORKSPACE === '1'
const failOnError = process.env.TEMPLATES_HMR_FAIL_ON_ERROR === '1'
const filter = parseFilterEnv(process.env.TEMPLATES_HMR_FILTER)
const scenarioFilter = parseFilterEnv(process.env.TEMPLATES_HMR_SCENARIO_FILTER)
const memoryNodeOptions = '--expose-gc --inspect=127.0.0.1:0'
const scenarioGroupPriority: ScenarioGroup[] = [
  'app-json',
  'vue-script',
  'native-script',
  'vue-style',
  'native-template',
  'vue-template',
  'native-style',
  'json',
  'vue-json',
  'app-style',
]

export async function main() {
  await mkdir(reportRoot, { recursive: true })
  await rm(workspaceRoot, { recursive: true, force: true })
  await mkdir(workspaceRoot, { recursive: true })

  const templates = await discoverTemplates()
  const selectedTemplates = templates.filter((template) => {
    return matchesFilter(template.id, filter)
  })
  if (process.env.TEMPLATES_HMR_PLAN_ONLY === '1') {
    const manifest = []
    for (const template of selectedTemplates) {
      const discovered = await discoverScenarios(template)
      const scenarios = selectScenarios(scenarioFilter.length ? discovered.filter(scenario => scenarioFilter.includes(scenario.id)) : discovered, maxScenariosPerTemplate)
      manifest.push({ id: template.id, scenarios: scenarios.map(scenario => scenario.id) })
    }
    await writeFile(path.join(reportRoot, 'manifest.json'), JSON.stringify(manifest, null, 2))
    return
  }
  const results: TemplateResult[] = []

  for (const template of selectedTemplates) {
    process.stdout.write(`\n[templates-hmr] benchmarking ${template.id}\n`)
    const result = await benchmarkTemplate(template)
    results.push(result)
    await writeFile(reportJsonPath, JSON.stringify(createReport(results)))
    if (process.env.TEMPLATES_HMR_STOP_ON_ERROR === '1' && (result.error || result.scenarios.some(scenario => scenario.error))) {
      break
    }
  }

  const report = createReport(results)
  await writeFile(reportJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  await writeFile(reportMdPath, renderMarkdown(report), 'utf8')

  process.stdout.write(`\n[templates-hmr] report.json -> ${formatReportPath(reportJsonPath)}\n`)
  process.stdout.write(`[templates-hmr] report.md -> ${formatReportPath(reportMdPath)}\n`)

  if (!keepWorkspace) {
    await rm(workspaceRoot, { recursive: true, force: true }).catch(() => {})
  }

  if (failOnError && (report.summary.failedTemplateCount > 0 || report.summary.failedScenarioCount > 0 || report.summary.overBudgetCount > 0)) {
    process.exitCode = 1
  }
}

async function discoverTemplates(): Promise<TemplateCase[]> {
  if (process.env.TEMPLATES_HMR_PROJECT_ROOT) {
    const templateRoot = path.resolve(process.env.TEMPLATES_HMR_PROJECT_ROOT)
    for (const file of ['package.json', 'weapp-vite.config.ts']) {
      await access(path.join(templateRoot, file))
    }
    const sourceRoot = await resolveSourceRoot(templateRoot)
    if (!sourceRoot) {
      throw new Error('Explicit benchmark project must contain src/')
    }
    const id = path.basename(templateRoot)
    return [{ id, templateRoot, sourceRoot, workspaceRoot: path.join(workspaceRoot, id) }]
  }
  const names = await readdir(templatesRoot)
  const templates: TemplateCase[] = []
  for (const name of names.sort()) {
    const templateRoot = path.join(templatesRoot, name)
    const packageJsonPath = path.join(templateRoot, 'package.json')
    const configPath = path.join(templateRoot, 'weapp-vite.config.ts')
    if (!(await pathExists(packageJsonPath)) || !(await pathExists(configPath))) {
      continue
    }
    const sourceRoot = await resolveSourceRoot(templateRoot)
    if (!sourceRoot) {
      continue
    }
    templates.push({
      id: name,
      sourceRoot,
      templateRoot,
      workspaceRoot: path.join(workspaceRoot, name),
    })
  }
  return templates
}

async function resolveSourceRoot(templateRoot: string) {
  const sourceRoot = path.join(templateRoot, 'src')
  if (await pathExists(sourceRoot)) {
    return sourceRoot
  }
}

async function benchmarkTemplate(template: TemplateCase): Promise<TemplateResult> {
  const workspace = {
    ...template,
    sourceRoot: path.join(template.workspaceRoot, path.relative(template.templateRoot, template.sourceRoot)),
  }
  const result: TemplateResult = {
    id: template.id,
    project: {
      source: formatReportPath(template.templateRoot),
      workspace: formatReportPath(template.workspaceRoot),
    },
    scenarioCount: 0,
    scenarios: [],
  }

  await prepareWorkspace(template)
  await prepareWorkspaceSupportFiles(template)

  const profilePath = path.join(template.workspaceRoot, '.weapp-vite/hmr-profile.jsonl')
  await rm(profilePath, { force: true }).catch(() => {})

  const discovered = await discoverScenarios(workspace)
  const scenarios = selectScenarios(scenarioFilter.length ? discovered.filter(scenario => scenarioFilter.includes(scenario.id)) : discovered, maxScenariosPerTemplate)
  result.scenarioCount = scenarios.length
  result.scenarios = scenarios.map(createPendingScenarioResult)

  if (!scenarios.length) {
    result.error = 'No HMR scenarios discovered.'
    return result
  }

  const cpuProfileDir = process.env.TEMPLATES_HMR_CPU_PROFILE_DIR
  if (cpuProfileDir) {
    await mkdir(cpuProfileDir, { recursive: true })
  }
  const dev = startBenchmarkDevProcess([
    ...(cpuProfileDir ? ['--cpu-prof', `--cpu-prof-dir=${cpuProfileDir}`] : []),
    cliPath,
    'dev',
    normalizePath(path.relative(repoRoot, template.workspaceRoot)),
    '--platform',
    'weapp',
  ], {
    cwd: repoRoot,
    env: {
      ...createBenchmarkDevEnv(memoryNodeOptions),
      WEAPP_VITE_HMR_PROFILE_JSON: profileEnabled ? '1' : '0',
    },
    stdout: 'pipe',
    stderr: 'pipe',
    all: true,
  })

  let cleanupComplete = false
  try {
    await runWithCleanup(async () => {
      const startupStartedAt = performance.now()
      // 入口文件可能先于原生 npm 依赖写出，完整 CLI 构建结束后才能开始采样。
      await dev.waitFor(Promise.all([
        dev.waitForInitialBuild(startupTimeoutMs),
        waitForBenchmarkInitialOutputs([
          { filename: path.join(template.workspaceRoot, 'dist/app.json'), label: 'app.json' },
          ...scenarios.map(scenario => ({ filename: scenario.outputFile, label: scenario.id })),
        ], { timeoutMs: startupTimeoutMs }),
      ]), `${template.id} initial outputs generated`)
      for (const scenario of scenarios) {
        if (scenario.group === 'native-script' || scenario.group === 'vue-script') {
          await createEmittedScriptReader(scenario.outputFile, path.join(template.workspaceRoot, 'dist'))()
        }
      }
      result.startupMs = performance.now() - startupStartedAt
      const inspectorUrl = await waitForInspectorUrl(dev.getOutput, `${template.id} dev inspector`)

      const scenarioResults: ScenarioResult[] = []
      result.scenarios = scenarioResults
      const statefulClient = new StatefulHmrAuditClient(undefined, undefined, path.join(workspace.workspaceRoot, 'dist'))
      for (const scenario of scenarios) {
        const sample = await benchmarkScenario(workspace, profilePath, scenario, inspectorUrl, statefulClient, dev)
        scenarioResults.push(sample)
        if (sample.diagnostics?.classicCompletionFailed) {
          // 完成状态未知时先退出开发进程，不能继续恢复源码或启动下一场景。
          throw new Error(sample.error)
        }
        if (sample.error && process.env.TEMPLATES_HMR_STOP_ON_ERROR === '1') {
          break
        }
      }
    }, async () => {
      let stopped = false
      await runWithCleanup(async () => {
        await dev.stop(5_000)
        stopped = true
      }, async () => {
        await runWithCleanup(async () => {
          const devLog = path.join('logs', `${template.id}.dev.log`)
          await mkdir(path.join(reportRoot, 'logs'), { recursive: true })
          await writeFile(path.join(reportRoot, devLog), sanitizeBenchmarkDevLog(dev.getOutput(), repoRoot), 'utf8')
          result.devLog = normalizePath(devLog)
        }, async () => {
          if (stopped && !keepWorkspace) {
            await rm(template.workspaceRoot, { recursive: true, force: true })
          }
        })
      })
      cleanupComplete = true
    })
  }
  catch (error) {
    // 未完成收尾必须终止整轮，避免继续启动模板或删除活 watcher 的输入目录。
    if (!cleanupComplete) {
      return runWithCleanup(() => {
        throw error
      }, () => writeBenchmarkCleanupFailureEvidence({
        artifactFile: path.join(reportRoot, 'failures', template.id, 'cleanup', 'report.json'),
        repoRoot,
        template: result,
        error,
      }))
    }
    result.error = formatError(error)
    result.errorEvidence = serializeBenchmarkError(error, repoRoot)
  }

  return result
}

async function prepareWorkspaceSupportFiles(template: TemplateCase) {
  await runCli([
    'prepare',
    normalizePath(path.relative(repoRoot, template.workspaceRoot)),
  ])
}

async function prepareWorkspace(template: TemplateCase) {
  await rm(template.workspaceRoot, { recursive: true, force: true })
  await mkdir(template.workspaceRoot, { recursive: true })
  await cp(template.templateRoot, template.workspaceRoot, {
    recursive: true,
    filter: source => !isIgnoredCopyPath(template.templateRoot, source),
  })

  const runtime = process.env.TEMPLATES_HMR_RUNTIME
  if (runtime) {
    if (runtime !== 'classic' && runtime !== 'stateful-experimental') {
      throw new Error(`Unknown benchmark runtime: ${runtime}`)
    }
    const filename = path.join(template.workspaceRoot, 'weapp-vite.config.ts')
    await writeFile(path.join(template.workspaceRoot, 'benchmark-original.config.ts'), await readFile(filename, 'utf8'))
    await writeFile(filename, `import original from './benchmark-original.config.ts'\nexport default async (env) => {\n const config = await (typeof original === 'function' ? original(env) : original)\n return { ...config, weapp: { ...config.weapp, hmr: { ...config.weapp?.hmr, runtime: '${runtime}' } } }\n}\n`)
  }

  const originalNodeModules = path.join(template.templateRoot, 'node_modules')
  if (await pathExists(originalNodeModules)) {
    const workspaceNodeModules = path.join(template.workspaceRoot, 'node_modules')
    if (!(await pathExists(workspaceNodeModules))) {
      await symlink(originalNodeModules, workspaceNodeModules, 'dir')
    }
  }
}

function isIgnoredCopyPath(root: string, source: string) {
  const ignoredDirs = ['dist', 'dist-lib', 'dist-plugin', '.turbo', '.tmp', '.weapp-vite', 'node_modules']
  const relative = normalizePath(path.relative(root, source))
  return relative.split('/').some(segment => ignoredDirs.includes(segment))
}

async function discoverScenarios(template: TemplateCase): Promise<ScenarioCase[]> {
  const declared = await readDeclaredScenarios(template)
  if (declared) {
    return declared
  }
  const files = await listFiles(template.sourceRoot)
  const scenarios: ScenarioCase[] = []
  const deferredScenarios: ScenarioCase[] = []

  const vueScenariosByGroup = new Map<ScenarioGroup, ScenarioCase>()
  for (const pageVue of findPreferredSources(files, template.sourceRoot, isVueSource)) {
    const pageVueSource = await readFile(pageVue, 'utf8')
    for (const scenario of createVueScenarios(template, pageVue, pageVueSource)) {
      if (!vueScenariosByGroup.has(scenario.group)) {
        vueScenariosByGroup.set(scenario.group, scenario)
      }
    }
  }
  scenarios.push(...vueScenariosByGroup.values())

  pushIfPresent(scenarios, await createJsonScenario(template, 'app-json', 'app-json', 'app.json', 'app.json'))
  pushIfPresent(scenarios, await createFirstExistingStyleScenario(template, 'app-style', 'app-style', ['app.css', 'app.scss', 'app.less'], 'app.wxss'))

  pushIfPresent(scenarios, createNativeTemplateScenario(template, findPreferredSource(files, template.sourceRoot, isNativeTemplate)))
  const sourceFiles = new Set(files.map(normalizePath))
  pushIfPresent(scenarios, createNativeScriptScenario(template, findPreferredSource(files, template.sourceRoot, file => isNativeBenchmarkScriptEntry(file, sourceFiles))))
  pushIfPresent(scenarios, createNativeStyleScenario(template, findPreferredSource(files, template.sourceRoot, isNativePageStyle)))

  pushIfPresent(deferredScenarios, await createJsonScenario(template, 'json-sitemap', 'json', 'sitemap.json', 'sitemap.json'))
  pushIfPresent(deferredScenarios, await createJsonScenario(template, 'json-theme', 'json', 'theme.json', 'theme.json'))

  return dedupeScenarios([...scenarios, ...deferredScenarios])
}

async function createJsonScenario(
  template: TemplateCase,
  id: string,
  group: ScenarioGroup,
  sourceRelativePath: string,
  outputRelativePath: string,
): Promise<ScenarioCase | undefined> {
  const sourceFile = path.join(template.sourceRoot, sourceRelativePath)
  if (!(await pathExists(sourceFile))) {
    return undefined
  }
  return {
    id,
    group,
    label: sourceRelativePath,
    sourceFile,
    outputFile: path.join(template.workspaceRoot, 'dist', outputRelativePath),
    mutate: mutateJsonMarker,
  }
}

async function createStyleScenario(
  template: TemplateCase,
  id: string,
  group: ScenarioGroup,
  sourceRelativePath: string,
  outputRelativePath: string,
): Promise<ScenarioCase | undefined> {
  const sourceFile = path.join(template.sourceRoot, sourceRelativePath)
  if (!(await pathExists(sourceFile))) {
    return undefined
  }
  return {
    id,
    group,
    label: sourceRelativePath,
    sourceFile,
    outputFile: path.join(template.workspaceRoot, 'dist', outputRelativePath),
    outputMarker: marker => toCssIdent(marker),
    mutate: (source, marker) => `${source.trimEnd()}\n.hmr-bench-${toCssIdent(marker)} { color: #0f766e; }\n`,
  }
}

async function createFirstExistingStyleScenario(
  template: TemplateCase,
  id: string,
  group: ScenarioGroup,
  sourceRelativePaths: string[],
  outputRelativePath: string,
): Promise<ScenarioCase | undefined> {
  for (const sourceRelativePath of sourceRelativePaths) {
    const scenario = await createStyleScenario(template, id, group, sourceRelativePath, outputRelativePath)
    if (scenario) {
      return scenario
    }
  }
}

function createNativeTemplateScenario(template: TemplateCase, sourceFile: string | undefined): ScenarioCase | undefined {
  if (!sourceFile) {
    return undefined
  }
  return {
    id: 'native-page-template',
    group: 'native-template',
    label: formatSourceLabel(template, sourceFile),
    sourceFile,
    outputFile: resolveOutputPath(template, sourceFile, 'wxml'),
    mutate: (source, marker) => `${source.trimEnd()}\n<view hidden>${marker}</view>\n`,
  }
}

function createNativeScriptScenario(template: TemplateCase, sourceFile: string | undefined): ScenarioCase | undefined {
  if (!sourceFile) {
    return undefined
  }
  return {
    id: 'native-page-script',
    group: 'native-script',
    label: formatSourceLabel(template, sourceFile),
    sourceFile,
    outputFile: resolveOutputPath(template, sourceFile, 'js'),
    mutate: (source, marker) => `${source.trimEnd()}\nconsole.log('${marker}')\n`,
  }
}

function createNativeStyleScenario(template: TemplateCase, sourceFile: string | undefined): ScenarioCase | undefined {
  if (!sourceFile) {
    return undefined
  }
  return {
    id: 'native-page-style',
    group: 'native-style',
    label: formatSourceLabel(template, sourceFile),
    sourceFile,
    outputFile: resolveOutputPath(template, sourceFile, 'wxss'),
    outputMarker: marker => toCssIdent(marker),
    mutate: (source, marker) => `${source.trimEnd()}\n.hmr-bench-${toCssIdent(marker)} { color: #0f766e; }\n`,
  }
}

function createVueScenarios(template: TemplateCase, sourceFile: string, source: string): ScenarioCase[] {
  const scenarios: ScenarioCase[] = []
  const sourceLabel = formatSourceLabel(template, sourceFile)
  const outputBase = resolveOutputPath(template, sourceFile, '')

  if (source.includes('navigationBarTitleText')) {
    scenarios.push({
      id: 'vue-page-json-macro',
      group: 'vue-json',
      label: `${sourceLabel} definePageJson`,
      sourceFile,
      outputFile: `${outputBase}.json`,
      mutate: mutateNavigationBarTitleText,
    })
  }
  if (source.includes('</template>')) {
    scenarios.push({
      id: 'vue-page-template',
      group: 'vue-template',
      label: `${sourceLabel} template`,
      sourceFile,
      outputFile: `${outputBase}.wxml`,
      mutate: (content, marker) => content.replace('</template>', `<view hidden>${marker}</view>\n</template>`),
    })
  }
  if (source.includes('</script>')) {
    scenarios.push({
      id: 'vue-page-script',
      group: 'vue-script',
      label: `${sourceLabel} script`,
      sourceFile,
      outputFile: `${outputBase}.js`,
      mutate: (content, marker) => insertBeforeClosingTag(content, 'script', `\nconsole.log('${marker}')\n`),
    })
  }
  if (source.includes('</style>')) {
    scenarios.push({
      id: 'vue-page-style',
      group: 'vue-style',
      label: `${sourceLabel} style`,
      sourceFile,
      outputFile: `${outputBase}.wxss`,
      outputMarker: marker => toCssIdent(marker),
      mutate: (content, marker) => injectVueStyleRule(content, `.hmr-bench-${toCssIdent(marker)} { color: #0f766e; }`),
    })
  }

  return scenarios
}

function mutateNavigationBarTitleText(source: string, marker: string) {
  return source.replace(/navigationBarTitleText:\s*(['"`])[^'"`]*\1/, `navigationBarTitleText: '${marker}'`)
}

async function benchmarkScenario(
  template: TemplateCase,
  profilePath: string,
  scenario: ScenarioCase,
  inspectorUrl: string,
  statefulClient: StatefulHmrAuditClient,
  dev: Pick<ReturnType<typeof startBenchmarkDevProcess>, 'getOutput' | 'waitFor'>,
): Promise<ScenarioResult> {
  if (!(await pathExists(scenario.sourceFile))) {
    return {
      ...createPendingScenarioResult(scenario),
      error: 'Source file does not exist.',
    }
  }

  const original = await readFile(scenario.sourceFile, 'utf8')
  const samples: ScenarioSample[] = []
  const cycles: Array<{ edit: ScenarioSample, restore: ScenarioSample }> = []
  const transport: Array<StatefulHmrAuditEvent & { phase: string }> = []
  let phase = 'prepare'
  let expectedMarker = ''
  let failure: ScenarioResult | undefined
  let classicCompletionFailed = false
  const isScript = scenario.group === 'native-script' || scenario.group === 'vue-script'
  const isStyle = scenario.group.endsWith('style')
  const readOutputSource = scenario.readOutput ?? (isScript
    ? createEmittedScriptReader(scenario.outputFile, path.join(template.workspaceRoot, 'dist'))
    : isStyle
      ? () => readEmittedStylesheet(scenario.outputFile)
      : () => readFile(scenario.outputFile, 'utf8'))
  const readOutput = isStyle
    ? async () => normalizeBenchmarkStylesheet(await readOutputSource())
    : readOutputSource
  const controlPath = path.join(template.workspaceRoot, 'dist', WEAPP_VITE_STATEFUL_HMR_CONTROL_FILE)
  const readRuntime = async (): Promise<BenchmarkHmrRuntime> => await pathExists(controlPath) ? 'stateful' : 'standard'
  let runtime = await readRuntime()
  // 单 app 的串行测量以新成功日志约束后续 GC/写入；wall 仍只计到目标 marker 可见。
  const captureClassicCompletion = () => runtime === 'standard'
    ? createDevBuildCompletion(dev, { completed: '小程序已重新构建（' })
    : undefined
  const waitClassicCompletion = async (completion: ReturnType<typeof captureClassicCompletion>, samplePhase: string) => {
    if (!completion) {
      return
    }
    phase = `${samplePhase}-completion`
    try {
      await completion.wait(timeoutMs)
    }
    catch (error) {
      classicCompletionFailed = true
      throw error
    }
  }
  const usesStatefulScript = () => isScript && runtime === 'stateful'
  // 脚本含随 HMR 变化的版本/载荷；模板和 JSON 逐字恢复，样式比较保留完整语义及顺序，
  // 仅排除历史受管 nonce 与格式差异，
  // 不能把 bundler 截断文件后暂时没有标记的空窗口当作更新完成。
  const originalOutput = isScript ? undefined : await readOutput()
  const readControl = async (signal?: AbortSignal) => parseStatefulHmrControlSource(await readFile(controlPath, { encoding: 'utf8', signal }))
  const waitForOutput = async (marker: string, absent = false, signal?: AbortSignal) => {
    if (usesStatefulScript()) {
      // 与真实宿主相同地注册和消费更新；服务端只有在 poll 后才发布载荷。
      await waitForStatefulHmrAuditUpdate({
        client: statefulClient,
        readControl,
        isCurrentUpdate: async () => (await readOutput()).includes(marker) !== absent,
        timeoutMs,
        onEvent(event) {
          transport.push({ ...event, phase })
          if (transport.length > 32) {
            transport.shift()
          }
        },
      })
    }
    await waitForBenchmarkOutput(readOutput, marker, { absent, timeoutMs, expectedContent: absent ? originalOutput : undefined, signal, changes: outputChanges })
  }

  const acknowledgeArtifact = async () => {
    if (usesStatefulScript()) {
      await statefulClient.acknowledgePublished(timeoutMs)
    }
  }
  const measureArtifact = (marker: string, absent: boolean, update: () => Promise<unknown>, startedAt = performance.now()) => measureStatefulTemplateArtifact({
    client: runtime === 'stateful' && scenario.group === 'vue-template' ? statefulClient : undefined,
    readControl,
    isCurrentUpdate: async () => {
      const output = await readOutput()
      return absent ? output === originalOutput : output.includes(marker)
    },
    timeoutMs,
    onEvent(event) {
      transport.push({ ...event, phase })
      if (transport.length > 32) {
        transport.shift()
      }
    },
    measure: async (signal) => {
      await update()
      await waitForOutput(marker, absent, signal)
      return performance.now() - startedAt
    },
  })

  // 注册在写入之前；事件只缩短观察延迟，不改变完整产物/marker 的验收条件。
  const phaseOffsets = createBenchmarkEditSchedule(iterations, timingSpanMs, timingSeed === undefined ? undefined : `${timingSeed}:${template.id}:${scenario.id}`)
  const outputChanges = createBenchmarkOutputChanges(path.dirname(scenario.outputFile))
  try {
    for (let index = 0; index < iterations; index += 1) {
      runtime = await readRuntime()
      const marker = createMarker(template.id, scenario.id, index)
      expectedMarker = scenario.outputMarker?.(marker) ?? marker
      const updated = scenario.mutate(original, marker)
      if (updated === original) {
        throw new Error(`Scenario ${scenario.id} did not mutate source.`)
      }
      if ((await readOutput()).includes(expectedMarker)) {
        throw new Error(`Scenario ${scenario.id} already contains the new output marker.`)
      }
      if (usesStatefulScript() || (runtime === 'stateful' && scenario.group === 'vue-template')) {
        await statefulClient.ensureRegistered(await readControl(), timeoutMs)
      }

      const beforeOutputs = observeOutputScope ? await snapshotBenchmarkOutputs(path.join(template.workspaceRoot, 'dist')) : undefined
      const lineCount = await countJsonlLines(profilePath)
      const waitingStartedAt = performance.now()
      if (phaseOffsets[index] > 0) {
        await sleep(phaseOffsets[index])
      }
      const phaseWaitMs = performance.now() - waitingStartedAt
      phase = 'edit'
      const editCompletion = captureClassicCompletion()
      const startedAt = performance.now()
      const wallMs = await measureArtifact(expectedMarker, false, () => replaceFileByRename(scenario.sourceFile, updated), startedAt)
      await acknowledgeArtifact()
      await waitClassicCompletion(editCompletion, 'edit')
      const profileSample = await collectBenchmarkHmrPhaseProfile(runtime, readRuntime, actualRuntime => waitForHmrProfileSample(template, profilePath, scenario.sourceFile, lineCount, profileTimeoutMs, actualRuntime), profileEnabled)
      runtime = profileSample.runtimeAfter
      const editMemorySample = await sampleHeapAfterGc(inspectorUrl).catch(() => undefined)
      const editSample = createScenarioSample(scenario, profileSample, wallMs, 'edit', editMemorySample, performance.timeOrigin + startedAt)
      if (timingSeed !== undefined) {
        editSample.phaseOffsetMs = phaseOffsets[index]
        editSample.phaseWaitMs = phaseWaitMs
        editSample.measurementStartedAtEpochMs = performance.timeOrigin + startedAt
      }
      editSample.inputSha256 = createHash('sha256').update(updated).digest('hex')
      const editedOutputs = observeOutputScope ? await snapshotBenchmarkOutputs(path.join(template.workspaceRoot, 'dist')) : undefined
      if (beforeOutputs && editedOutputs) {
        editSample.outputChanges = compareBenchmarkOutputs(beforeOutputs, editedOutputs)
      }

      const restoreLineCount = await countJsonlLines(profilePath)
      runtime = await readRuntime()
      phase = 'restore'
      const restoreCompletion = captureClassicCompletion()
      const restoreStartedAt = performance.now()
      const restoreWallMs = await measureArtifact(expectedMarker, true, () => replaceFileByRename(scenario.sourceFile, original), restoreStartedAt)
      await acknowledgeArtifact()
      await waitClassicCompletion(restoreCompletion, 'restore')
      const restoreProfileSample = await collectBenchmarkHmrPhaseProfile(runtime, readRuntime, actualRuntime => waitForHmrProfileSample(template, profilePath, scenario.sourceFile, restoreLineCount, profileTimeoutMs, actualRuntime), profileEnabled)
      runtime = restoreProfileSample.runtimeAfter
      const restoreMemorySample = await sampleHeapAfterGc(inspectorUrl).catch(() => undefined)
      const restoreSample = createScenarioSample(scenario, restoreProfileSample, restoreWallMs, 'restore', restoreMemorySample, performance.timeOrigin + restoreStartedAt)
      restoreSample.inputSha256 = createHash('sha256').update(original).digest('hex')
      if (editedOutputs) {
        restoreSample.outputChanges = compareBenchmarkOutputs(editedOutputs, await snapshotBenchmarkOutputs(path.join(template.workspaceRoot, 'dist')))
      }
      cycles.push({ edit: editSample, restore: restoreSample })
      const sample = sampleMode === 'edit-only' ? editSample : selectBestScenarioSample(editSample, restoreSample)
      samples.push(sample)
      process.stdout.write(`[templates-hmr] ${template.id} ${scenario.id} ${index + 1}/${iterations} ${sample.phase ?? 'edit'} wall=${sample.wallMs.toFixed(2)}ms total=${formatMs(sample.totalMs)}\n`)

      await sleep(settleMs)
    }
  }
  catch (error) {
    const diagnostics: NonNullable<ScenarioResult['diagnostics']> = { phase, transport: [...transport], error: serializeBenchmarkError(error, repoRoot) }
    try {
      const artifact = `failures/${template.id}/${scenario.id}.json`
      const evidence = await captureBenchmarkFailureEvidence({
        readSource: () => readFile(scenario.sourceFile, 'utf8'),
        readOutput: readOutputSource,
        marker: expectedMarker,
        repoRoot,
        artifactFile: path.join(reportRoot, artifact),
        error,
      })
      Object.assign(diagnostics, evidence, evidence.artifactError ? {} : { artifact })
    }
    catch (error) {
      diagnostics.artifactError = sanitizeBenchmarkDevLog(formatError(error), repoRoot)
    }
    failure = {
      ...createPendingScenarioResult(scenario),
      error: formatError(error),
      samples,
      cycles,
      diagnostics,
    }
  }
  finally {
    try {
      phase = 'cleanup'
      const cleanupCompletion = classicCompletionFailed ? undefined : captureClassicCompletion()
      if (!classicCompletionFailed && await restoreBenchmarkSource(scenario.sourceFile, original) && expectedMarker) {
        await measureArtifact(expectedMarker, true, async () => {})
        await acknowledgeArtifact()
        await waitClassicCompletion(cleanupCompletion, 'cleanup')
      }
    }
    catch (error) {
      const message = `Failed to restore benchmark source/output: ${formatError(error)}`
      if (!failure) {
        failure = { ...createPendingScenarioResult(scenario), error: message, samples }
      }
      else {
        failure.error = `${failure.error}\n${message}`
      }
      failure.diagnostics ??= { phase, transport: [...transport] }
      failure.diagnostics.cleanupError = serializeBenchmarkError(error, repoRoot)
    }
    finally {
      outputChanges.close()
    }
  }

  if (failure) {
    if (classicCompletionFailed) {
      failure.diagnostics ??= { phase, transport: [...transport] }
      failure.diagnostics.classicCompletionFailed = true
    }
    return failure
  }
  const maxMs = maxOptional(samples.map(sample => sample.totalMs))
  const maxWallMs = maxOptional(samples.map(sample => sample.wallMs))
  return {
    averageMs: averageOptional(samples.map(sample => sample.totalMs)),
    averageWallMs: averageOptional(samples.map(sample => sample.wallMs)),
    group: scenario.group,
    id: scenario.id,
    label: scenario.label,
    maxMs,
    maxWallMs,
    outputFile: formatReportPath(scenario.outputFile),
    overBudget: typeof maxWallMs === 'number' && maxWallMs > budgetMs,
    samples,
    cycles,
    sourceFile: formatReportPath(scenario.sourceFile),
  }
}

function createScenarioSample(
  scenario: ScenarioCase,
  profileResult: { profile: HmrProfileJsonSample, status: ScenarioSample['profileStatus'], runtimeBefore: BenchmarkHmrRuntime, runtimeAfter: BenchmarkHmrRuntime },
  wallMs: number,
  phase: SamplePhase,
  memorySample?: { heapUsed: number, rss: number },
  writtenAtEpochMs?: number,
): ScenarioSample {
  const profileSample = profileResult.profile
  return {
    ...profileSample,
    attribution: attributeHmrProfile(profileSample, writtenAtEpochMs === undefined ? undefined : { sourceFile: scenario.sourceFile, writtenAtEpochMs, visibleAtEpochMs: writtenAtEpochMs + wallMs }),
    sourceEvents: profileSample.sourceEvents?.map(event => ({ ...event, file: event.file ? formatReportPath(event.file) : undefined })),
    file: formatReportPath(profileSample.file ?? scenario.sourceFile),
    heapUsedBytes: memorySample?.heapUsed,
    relativeFile: profileSample.relativeFile,
    rssBytes: memorySample?.rss,
    sourceRootFile: profileSample.sourceRootFile,
    phase,
    profileStatus: profileResult.status,
    runtimeBefore: profileResult.runtimeBefore,
    runtimeAfter: profileResult.runtimeAfter,
    timingSource: typeof profileSample.totalMs === 'number' ? 'compiler-profile' : 'output-observation',
    wallMs,
  }
}

function selectBestScenarioSample(editSample: ScenarioSample, restoreSample: ScenarioSample) {
  return restoreSample.wallMs < editSample.wallMs ? restoreSample : editSample
}

function createReport(templates: TemplateResult[]): BenchmarkReport {
  const scenarioResults = templates.flatMap(template => template.scenarios)
  const measuredScenarios = scenarioResults.filter(scenario => scenario.samples.length > 0)
  const maxMs = maxOptional(measuredScenarios.map(scenario => scenario.maxMs))
  const maxWallMs = maxOptional(measuredScenarios.map(scenario => scenario.maxWallMs))
  return {
    budgetMs,
    budgetMetric: 'wallMs',
    generatedAt: new Date().toISOString(),
    requestedRuntime: process.env.TEMPLATES_HMR_RUNTIME ?? null,
    iterations,
    profileTimeoutMs,
    profileEnabled,
    outputScopeEnabled: observeOutputScope,
    markerSeed,
    sampleMode,
    timingSchedule: timingSeed === undefined ? undefined : { seed: timingSeed, spanMs: timingSpanMs, placement: 'before-edit-outside-wall', algorithm: 'sha256-xorshift32-stratified-centers-v1' },
    summary: {
      maxMs,
      maxWallMs,
      measuredScenarioCount: measuredScenarios.length,
      overBudgetCount: scenarioResults.filter(scenario => scenario.overBudget).length,
      failedTemplateCount: templates.filter(template => template.error).length,
      failedScenarioCount: scenarioResults.filter(scenario => scenario.error).length,
      templateCount: templates.length,
      scenarioCount: scenarioResults.length,
    },
    templates,
    timeoutMs,
  }
}

function createPendingScenarioResult(scenario: ScenarioCase): ScenarioResult {
  return {
    group: scenario.group,
    id: scenario.id,
    label: scenario.label,
    outputFile: formatReportPath(scenario.outputFile),
    overBudget: false,
    samples: [],
    sourceFile: formatReportPath(scenario.sourceFile),
  }
}

async function waitForHmrProfileSample(
  template: TemplateCase,
  profilePath: string,
  sourceFile: string,
  startLineCount: number,
  waitMs: number,
  runtime: 'standard' | 'stateful',
) {
  const expectedPaths = [
    normalizePath(sourceFile),
    formatReportPath(sourceFile),
    normalizePath(path.relative(template.workspaceRoot, sourceFile)),
    normalizePath(path.relative(template.sourceRoot, sourceFile)),
  ]
  const startedAt = Date.now()
  while (Date.now() - startedAt < waitMs) {
    const samples = await readJsonlSamplesSince(profilePath, startLineCount)
    const matched = findBenchmarkHmrProfileSample(samples, runtime, expectedPaths)
    if (matched) {
      return matched
    }
    await sleep(100)
  }
  return {} satisfies HmrProfileJsonSample
}

async function countJsonlLines(filePath: string) {
  if (!(await pathExists(filePath))) {
    return 0
  }
  return (await readFile(filePath, 'utf8'))
    .split(/\r?\n/)
    .filter(line => line.trim().length > 0)
    .length
}

async function readJsonlSamplesSince(filePath: string, startLineCount: number) {
  if (!(await pathExists(filePath))) {
    return []
  }
  const content = (await readFile(filePath, 'utf8'))
    .split(/\r?\n/)
    .filter(line => line.trim().length > 0)
    .slice(Math.max(0, startLineCount))
    .join('\n')
  return readHmrProfileLines(content).samples
}

async function listFiles(root: string) {
  if (!(await pathExists(root))) {
    return []
  }
  const result: string[] = []
  const entries = await readdir(root, { withFileTypes: true })
  for (const entry of entries) {
    const filePath = path.join(root, entry.name)
    if (entry.isDirectory()) {
      if (shouldSkipDir(entry.name)) {
        continue
      }
      result.push(...await listFiles(filePath))
    }
    else if (entry.isFile()) {
      result.push(filePath)
    }
  }
  return result.sort((left, right) => left.localeCompare(right))
}

function shouldSkipDir(name: string) {
  return name === 'node_modules'
    || name === 'dist'
    || name === '.weapp-vite'
    || name === '.turbo'
    || name === '.tmp'
}

async function pathExists(filePath: string) {
  try {
    await access(filePath)
    return true
  }
  catch {
    return false
  }
}

function findPreferredSource(
  files: string[],
  sourceRoot: string,
  predicate: (filePath: string) => boolean,
) {
  return findPreferredSources(files, sourceRoot, predicate)[0]
}

function findPreferredSources(
  files: string[],
  sourceRoot: string,
  predicate: (filePath: string) => boolean,
) {
  return files
    .filter(filePath => predicate(filePath) && isPageLikeSource(sourceRoot, filePath))
    .sort((left, right) => scoreSourceFile(sourceRoot, left) - scoreSourceFile(sourceRoot, right)
      || statSize(left) - statSize(right)
      || left.localeCompare(right))
}

function isVueSource(filePath: string) {
  return filePath.endsWith('.vue')
}

function scoreSourceFile(sourceRoot: string, filePath: string) {
  const relative = normalizePath(path.relative(sourceRoot, filePath))
  if (relative.startsWith('pages/index/')) {
    return 0
  }
  if (relative.startsWith('pages/home/')) {
    return 1
  }
  if (relative.startsWith('pages/')) {
    return 2
  }
  if (relative.startsWith('components/')) {
    return 3
  }
  return 4
}

function statSize(filePath: string) {
  try {
    return existsSync(filePath) ? statSync(filePath).size : Number.MAX_SAFE_INTEGER
  }
  catch {
    return Number.MAX_SAFE_INTEGER
  }
}

function isPageLikeSource(sourceRoot: string, filePath: string) {
  const relative = normalizePath(path.relative(sourceRoot, filePath))
  return relative.startsWith('pages/') || relative.startsWith('components/')
}

function isNativeTemplate(filePath: string) {
  return filePath.endsWith('.wxml') || filePath.endsWith('.html')
}

function isNativePageStyle(filePath: string) {
  return filePath.endsWith('.wxss') || filePath.endsWith('.scss') || filePath.endsWith('.css') || filePath.endsWith('.less')
}

function resolveOutputPath(template: TemplateCase, sourceFile: string, outputExt: string) {
  const relative = path.relative(template.sourceRoot, sourceFile)
  const parsed = path.parse(relative)
  const suffix = outputExt ? `.${outputExt}` : ''
  return path.join(template.workspaceRoot, 'dist', parsed.dir, `${parsed.name}${suffix}`)
}

function pushIfPresent<T>(items: T[], item: T | undefined) {
  if (item) {
    items.push(item)
  }
}

function dedupeScenarios(scenarios: ScenarioCase[]) {
  const used = new Set<string>()
  const result: ScenarioCase[] = []
  for (const scenario of scenarios) {
    const key = `${scenario.id}:${scenario.sourceFile}`
    if (used.has(key)) {
      continue
    }
    used.add(key)
    result.push(scenario)
  }
  return result
}

function selectScenarios(scenarios: ScenarioCase[], limit: number | undefined) {
  if (!limit || scenarios.length <= limit) {
    return scenarios
  }

  const selected: ScenarioCase[] = []
  const remaining = new Set(scenarios)
  for (const group of scenarioGroupPriority) {
    const scenario = scenarios.find(item => remaining.has(item) && item.group === group)
    if (!scenario) {
      continue
    }
    selected.push(scenario)
    remaining.delete(scenario)
    if (selected.length >= limit) {
      return selected
    }
  }

  for (const scenario of scenarios) {
    if (!remaining.has(scenario)) {
      continue
    }
    selected.push(scenario)
    if (selected.length >= limit) {
      break
    }
  }
  return selected
}

function insertBeforeClosingTag(source: string, tagName: string, insertion: string) {
  const closeTag = `</${tagName}>`
  if (!source.includes(closeTag)) {
    return source
  }
  return source.replace(closeTag, `${insertion}${closeTag}`)
}

function createMarker(templateId: string, scenarioId: string, index: number) {
  return `HMR_BENCH_${toIdentifier(templateId)}_${toIdentifier(scenarioId)}_${index + 1}_${markerSeed}`
}

async function runCli(args: string[]) {
  await execa(process.execPath, [cliPath, ...args], {
    cwd: repoRoot,
    env: createBenchmarkDevEnv(),
    stdio: 'inherit',
  })
}

function toIdentifier(value: string) {
  return value.replaceAll(/[^a-z0-9]+/gi, '_').replaceAll(/^_+|_+$/g, '').toUpperCase()
}

function toCssIdent(value: string) {
  return value.replaceAll('_', '-').toLowerCase()
}

function normalizePath(value: string | undefined) {
  return (value ?? '').replaceAll('\\', '/')
}

function formatSourceLabel(template: TemplateCase, sourceFile: string) {
  return normalizePath(path.relative(template.sourceRoot, sourceFile))
}

function formatReportPath(value: string | undefined) {
  const normalized = normalizePath(value)
  if (!normalized) {
    return normalized
  }
  const relative = normalizePath(path.relative(repoRoot, normalized))
  return relative && !relative.startsWith('..') && !path.isAbsolute(relative)
    ? relative
    : normalized
}

function average(values: number[]) {
  return values.length === 0
    ? undefined
    : values.reduce((sum, value) => sum + value, 0) / values.length
}

function averageOptional(values: Array<number | undefined>) {
  return average(values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value)))
}

function maxOptional(values: Array<number | undefined>) {
  const present = values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  return present.length ? Math.max(...present) : undefined
}

function parseFilterEnv(raw: string | undefined) {
  return raw
    ?.split(',')
    .map(item => item.trim())
    .filter(Boolean) ?? []
}

function matchesFilter(value: string, filters: string[]) {
  return filters.length === 0 || filters.some(filter => value.includes(filter))
}

function formatFilter(value: string[]) {
  return value.length === 0 ? 'all' : value.join(', ')
}

function formatMs(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return '-'
  }
  return `${value.toFixed(2)} ms`
}

function formatMetric(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return '-'
  }
  return value.toFixed(2)
}

function formatMemoryMiB(value: number | undefined) {
  if (value === undefined || !Number.isFinite(value)) {
    return '-'
  }
  return `${(value / 1024 / 1024).toFixed(1)} MiB`
}

function summarizeReasons(samples: ScenarioSample[], key: 'dirtyReasonSummary' | 'pendingReasonSummary') {
  const reasons = samples.flatMap(sample => sample[key] ?? [])
  if (!reasons.length) {
    return '-'
  }
  return [...new Set(reasons)]
    .map(reason => `${reason} x${reasons.filter(item => item === reason).length}`)
    .join('<br>')
}

function renderMarkdown(report: BenchmarkReport) {
  const lines = [
    '# Templates HMR Benchmark',
    '',
    `- generatedAt: ${report.generatedAt}`,
    `- filter: ${formatFilter(filter)}`,
    `- templates: ${report.summary.templateCount}`,
    `- scenarios: ${report.summary.measuredScenarioCount}/${report.summary.scenarioCount}`,
    `- iterations: ${report.iterations}`,
    `- budget: ${report.budgetMs} ms`,
    `- timeout: ${report.timeoutMs} ms`,
    `- max measured total: ${formatMs(report.summary.maxMs)}`,
    '- total timing source: compiler-profile when available; otherwise output-observation. Each sample records timingSource and profileStatus.',
    `- max observed wall: ${formatMs(report.summary.maxWallMs)}`,
    `- over-budget scenarios: ${report.summary.overBudgetCount}/${report.summary.scenarioCount}`,
    `- failed templates: ${report.summary.failedTemplateCount}`,
    `- failed scenarios: ${report.summary.failedScenarioCount}`,
    '',
    '| template | startup | scenarios | max total | max wall | avg heap | avg rss | failures |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
  ]

  for (const template of report.templates) {
    const failures = [
      template.error,
      ...template.scenarios.filter(scenario => scenario.error).map(scenario => `${scenario.id}: ${scenario.error}`),
    ].filter(Boolean)
    lines.push([
      template.id,
      formatMetric(template.startupMs),
      String(template.scenarios.length),
      formatMetric(maxOptional(template.scenarios.map(scenario => scenario.maxMs))),
      formatMetric(maxOptional(template.scenarios.map(scenario => scenario.maxWallMs))),
      formatMemoryMiB(averageOptional(template.scenarios.flatMap(scenario => scenario.samples.map(sample => sample.heapUsedBytes)))),
      formatMemoryMiB(averageOptional(template.scenarios.flatMap(scenario => scenario.samples.map(sample => sample.rssBytes)))),
      failures.length ? failures.join('<br>') : '-',
    ].join(' | ').replace(/^/, '| ').replace(/$/, ' |'))
  }

  for (const template of report.templates) {
    lines.push('', `## ${template.id}`, '')
    if (template.error) {
      lines.push(`- project error: ${template.error}`, '')
    }
    lines.push('| group | scenario | avg total | max total | avg wall | max wall | avg heap | avg rss | pending | emitted | dirty reason | pending reason | status |')
    lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |')
    for (const scenario of template.scenarios) {
      const latestSample = scenario.samples[scenario.samples.length - 1]
      lines.push([
        scenario.group,
        scenario.label,
        formatMs(scenario.averageMs),
        formatMs(scenario.maxMs),
        formatMs(scenario.averageWallMs),
        formatMs(scenario.maxWallMs),
        formatMemoryMiB(averageOptional(scenario.samples.map(sample => sample.heapUsedBytes))),
        formatMemoryMiB(averageOptional(scenario.samples.map(sample => sample.rssBytes))),
        latestSample?.pendingCount == null ? '-' : String(latestSample.pendingCount),
        latestSample?.emittedCount == null ? '-' : String(latestSample.emittedCount),
        summarizeReasons(scenario.samples, 'dirtyReasonSummary'),
        summarizeReasons(scenario.samples, 'pendingReasonSummary'),
        scenario.error ? `failed: ${scenario.error}` : scenario.overBudget ? 'over budget' : 'ok',
      ].join(' | ').replace(/^/, '| ').replace(/$/, ' |'))
    }
  }

  return `${lines.join('\n')}\n`
}

function readPositiveIntegerEnv(name: string, defaultValue: number) {
  const raw = process.env[name]
  if (!raw) {
    return defaultValue
  }
  const value = Number.parseInt(raw, 10)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${name}: ${raw}`)
  }
  return value
}

function readOptionalPositiveIntegerEnv(name: string) {
  const raw = process.env[name]
  if (!raw) {
    return undefined
  }
  const value = Number.parseInt(raw, 10)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${name}: ${raw}`)
  }
  return value
}

function formatError(error: unknown) {
  return sanitizeBenchmarkDevLog(error instanceof Error ? error.message : String(error), repoRoot)
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms))
}

function isDirectRun() {
  return process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href
}

if (isDirectRun()) {
  await main()
}
