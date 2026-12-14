import { mkdtemp } from 'node:fs/promises'
import path from 'node:path'
import { fs } from '@weapp-core/shared/node'
import { afterEach, describe, expect, it } from 'vitest'
import { formatMemoryGuardReport, formatMemoryMiB, sampleHeapAfterGc, sampleSettledHeapAfterGc, waitForInspectorUrl } from '../utils/dev-memory'
import { startDevProcess } from '../utils/dev-process'
import { cleanupResidualDevProcesses } from '../utils/dev-process-cleanup'
import { createDevProcessEnv } from '../utils/dev-process-env'
import { disableProjectCompileHotReload, replaceFileByRename, waitForFileContains } from '../utils/hmr-helpers'

const REPO_ROOT = path.resolve(import.meta.dirname, '../..')
const CLI_PATH = path.resolve(REPO_ROOT, 'packages/weapp-vite/bin/weapp-vite.js')
const TMP_ROOT = path.resolve(REPO_ROOT, '.tmp')
const INITIAL_CLASS = 'bg-[#111111]'
const UPDATED_CLASS = 'bg-[#222222]'
const INITIAL_ESCAPED_CLASS = 'bg-_b_h111111_B'
const UPDATED_ESCAPED_CLASS = 'bg-_b_h222222_B'
const INITIAL_CSS = 'background-color: #111111'
const UPDATED_CSS = 'background-color: #222222'
const MEMORY_GUARD_NODE_OPTIONS = '--expose-gc --inspect=127.0.0.1:0'
const MAX_RETAINED_HEAP_GROWTH_BYTES = 160 * 1024 * 1024
const DEFAULT_INITIAL_OUTPUT_TIMEOUT_MS = 90_000
const RETAIL_INITIAL_OUTPUT_TIMEOUT_MS = 150_000
const DEFAULT_TEST_TIMEOUT_MS = 180_000
const RETAIL_TEST_TIMEOUT_MS = 240_000

interface TemplateTailwindHmrCase {
  initialOutputTimeoutMs?: number
  name: string
  sourcePath: string
  testTimeoutMs?: number
  templateRoot: string
  outputPath: string
  replaceInitial: (source: string) => string
  replaceUpdated: (source: string) => string
}

const hmrCases: TemplateTailwindHmrCase[] = [
  {
    name: 'weapp-vite-tailwindcss-template',
    templateRoot: path.resolve(REPO_ROOT, 'templates/weapp-vite-tailwindcss-template'),
    sourcePath: 'src/pages/index/index.wxml',
    outputPath: 'dist/pages/index/index.wxml',
    replaceInitial: source => source.replace(/mode === 'light'\?'[^']+'/, `mode === 'light'?'${INITIAL_CLASS} text-slate-800'`),
    replaceUpdated: source => source.replace(INITIAL_CLASS, UPDATED_CLASS),
  },
  {
    name: 'weapp-vite-tailwindcss-tdesign-template',
    templateRoot: path.resolve(REPO_ROOT, 'templates/weapp-vite-tailwindcss-tdesign-template'),
    sourcePath: 'src/pages/index/index.wxml',
    outputPath: 'dist/pages/index/index.wxml',
    replaceInitial: source => source.replace(/mode === 'light'\?'[^']+'/, `mode === 'light'?'${INITIAL_CLASS} text-slate-800'`),
    replaceUpdated: source => source.replace(INITIAL_CLASS, UPDATED_CLASS),
  },
  {
    name: 'weapp-vite-tailwindcss-vant-template',
    templateRoot: path.resolve(REPO_ROOT, 'templates/weapp-vite-tailwindcss-vant-template'),
    sourcePath: 'src/pages/index/index.wxml',
    outputPath: 'dist/pages/index/index.wxml',
    replaceInitial: source => source.replace(/mode === 'light'\?'[^']+'/, `mode === 'light'?'${INITIAL_CLASS} text-slate-800'`),
    replaceUpdated: source => source.replace(INITIAL_CLASS, UPDATED_CLASS),
  },
  {
    name: 'weapp-vite-wevu-tailwindcss-tdesign-template',
    templateRoot: path.resolve(REPO_ROOT, 'templates/weapp-vite-wevu-tailwindcss-tdesign-template'),
    sourcePath: 'src/pages/index/index.vue',
    outputPath: 'dist/pages/index/index.wxml',
    replaceInitial: source => source.replace('bg-[#f6f7fb]', INITIAL_CLASS),
    replaceUpdated: source => source.replace(INITIAL_CLASS, UPDATED_CLASS),
  },
  {
    initialOutputTimeoutMs: RETAIL_INITIAL_OUTPUT_TIMEOUT_MS,
    name: 'weapp-vite-wevu-tailwindcss-tdesign-retail-template',
    templateRoot: path.resolve(REPO_ROOT, 'templates/weapp-vite-wevu-tailwindcss-tdesign-retail-template'),
    sourcePath: 'src/pages/home/home.vue',
    testTimeoutMs: RETAIL_TEST_TIMEOUT_MS,
    outputPath: 'dist/pages/home/home.wxml',
    replaceInitial: source => source.replace('[background:linear-gradient(#fff,#f5f5f5)]', INITIAL_CLASS),
    replaceUpdated: source => source.replace(INITIAL_CLASS, UPDATED_CLASS),
  },
]

async function createTemplateFixture(testCase: TemplateTailwindHmrCase) {
  await fs.ensureDir(TMP_ROOT)
  const fixtureRoot = await mkdtemp(path.join(TMP_ROOT, `${testCase.name}-hmr-`))
  await fs.copy(testCase.templateRoot, fixtureRoot, {
    filter: (source) => {
      const relativePath = path.relative(testCase.templateRoot, source)
      return relativePath !== 'dist' && !relativePath.startsWith(`dist${path.sep}`)
    },
  })
  await disableProjectCompileHotReload(fixtureRoot)

  const sourceFile = path.join(fixtureRoot, testCase.sourcePath)
  const source = await fs.readFile(sourceFile, 'utf8')
  const initialSource = testCase.replaceInitial(source)
  if (initialSource === source) {
    throw new Error(`[${testCase.name}] Failed to inject initial Tailwind HMR class.`)
  }
  await fs.writeFile(sourceFile, initialSource, 'utf8')

  return {
    fixtureRoot,
    sourceFile,
    outputFile: path.join(fixtureRoot, testCase.outputPath),
    appWxssFile: path.join(fixtureRoot, 'dist/app.wxss'),
    initialSource,
  }
}

async function waitForTailwindHmrAfterWrite(options: {
  dev: ReturnType<typeof startDevProcess>
  expectedTemplateClass: string
  outputFile: string
  source: string
  sourceFile: string
  testName: string
}) {
  await replaceFileByRename(options.sourceFile, options.source)

  try {
    return await options.dev.waitFor(
      waitForFileContains(options.outputFile, options.expectedTemplateClass, 20_000),
      `${options.testName} updated template class`,
    )
  }
  catch {
    await replaceFileByRename(options.sourceFile, `${options.source}\n`)
    return await options.dev.waitFor(
      waitForFileContains(options.outputFile, options.expectedTemplateClass),
      `${options.testName} updated template class retry`,
    )
  }
}

async function expectRetainedHeapWithinGuard(options: {
  after: Awaited<ReturnType<typeof sampleHeapAfterGc>>
  before: Awaited<ReturnType<typeof sampleHeapAfterGc>>
  testName: string
}) {
  const retainedGrowth = options.after.heapUsed - options.before.heapUsed
  process.stdout.write(`${formatMemoryGuardReport({
    after: options.after,
    before: options.before,
    label: `template:${options.testName}`,
    limitBytes: MAX_RETAINED_HEAP_GROWTH_BYTES,
  })}\n`)
  expect(
    retainedGrowth,
    [
      `[${options.testName}] Tailwind HMR retained heap grew too much after GC.`,
      `before=${formatMemoryMiB(options.before.heapUsed)}`,
      `after=${formatMemoryMiB(options.after.heapUsed)}`,
      `growth=${formatMemoryMiB(retainedGrowth)}`,
      `limit=${formatMemoryMiB(MAX_RETAINED_HEAP_GROWTH_BYTES)}`,
    ].join(' '),
  ).toBeLessThanOrEqual(MAX_RETAINED_HEAP_GROWTH_BYTES)
}

async function waitForOutputAfter(
  dev: ReturnType<typeof startDevProcess>,
  matcher: string,
  outputOffset: number,
  timeoutMs = 90_000,
) {
  const startedAt = Date.now()
  while (Date.now() - startedAt < timeoutMs) {
    const output = dev.getOutput().slice(outputOffset)
    if (output.includes(matcher)) {
      return output
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`Timed out waiting for dev output after a file update: ${matcher}`)
}

afterEach(async () => {
  await cleanupResidualDevProcesses()
})

describe('template Tailwind CSS HMR (dev watch)', { concurrent: false }, () => {
  it.each(['config', 'plugin'] as const)('reloads a captured @%s module introduced after the initial build', async (kind) => {
    const fixture = await createTemplateFixture(hmrCases[0]!)
    const cssFile = path.join(fixture.fixtureRoot, 'src/app.css')
    const dependency = path.join(fixture.fixtureRoot, `src/tailwind-${kind}.ts`)
    const moduleSource = (width: number) => kind === 'config'
      ? `export default { theme: { extend: { spacing: { probe: '${width}px' } } } }; export const utility = 'w-[${width}px]'`
      : `export default ({ addUtilities }) => addUtilities({ '.plugin-probe': { width: '${width}px' } }); export const utility = 'w-[${width}px]'`
    const dev = startDevProcess('node', [CLI_PATH, 'dev', fixture.fixtureRoot, '--platform', 'weapp'], {
      cwd: fixture.fixtureRoot,
      env: createDevProcessEnv(),
      all: true,
    })
    try {
      await dev.waitFor(waitForFileContains(fixture.appWxssFile, INITIAL_CSS), `${kind} baseline CSS`)
      await dev.waitForInitialBuild()
      await fs.writeFile(dependency, moduleSource(137))
      const templateOutputOffset = dev.getOutput().length
      await replaceFileByRename(fixture.sourceFile, fixture.initialSource.replace(INITIAL_CLASS, kind === 'config' ? 'w-probe' : 'plugin-probe'))
      await dev.waitFor(
        waitForFileContains(fixture.outputFile, kind === 'config' ? 'w-probe' : 'plugin-probe'),
        `${kind} updated template candidate`,
      )
      await dev.waitFor(
        waitForOutputAfter(dev, '小程序已重新构建', templateOutputOffset),
        `${kind} template update build completed`,
      )

      const css = await fs.readFile(cssFile, 'utf8')
      const moduleOutputOffset = dev.getOutput().length
      await replaceFileByRename(cssFile, `${css}\n@${kind} "./tailwind-${kind}.ts";\n`)
      await dev.waitFor(waitForFileContains(fixture.appWxssFile, 'width: 137px'), `${kind} introduced module CSS`)
      await dev.waitFor(
        waitForOutputAfter(dev, '小程序已重新构建', moduleOutputOffset),
        `${kind} introduced module build completed`,
      )

      const refreshOutputOffset = dev.getOutput().length
      await replaceFileByRename(dependency, moduleSource(149))
      await dev.waitFor(waitForFileContains(fixture.appWxssFile, 'width: 149px'), `${kind} refreshed module CSS`)
      await dev.waitFor(waitForOutputAfter(dev, '小程序已重新构建', refreshOutputOffset), `${kind} refreshed module build completed`)
      const refreshed = await fs.readFile(fixture.appWxssFile, 'utf8')
      expect(refreshed).not.toContain('width: 137px')
      expect(await fs.pathExists(path.join(fixture.fixtureRoot, 'dist/pages/index/index.js'))).toBe(true)
    }
    catch (error) {
      process.stdout.write(dev.getOutput())
      throw error
    }
    finally {
      await dev.stop(3_000)
      await fs.remove(fixture.fixtureRoot)
    }
  }, DEFAULT_TEST_TIMEOUT_MS)

  for (const testCase of hmrCases) {
    it(`updates generated CSS after class changes in ${testCase.name}`, async () => {
      const fixture = await createTemplateFixture(testCase)

      const dev = startDevProcess('node', [CLI_PATH, 'dev', fixture.fixtureRoot, '--platform', 'weapp'], {
        cwd: fixture.fixtureRoot,
        env: createDevProcessEnv({ nodeOptions: MEMORY_GUARD_NODE_OPTIONS }),
        all: true,
      })

      try {
        const inspectorUrl = await waitForInspectorUrl(dev.getOutput, `${testCase.name} dev inspector`)
        const initialOutputTimeoutMs = testCase.initialOutputTimeoutMs ?? DEFAULT_INITIAL_OUTPUT_TIMEOUT_MS
        await dev.waitFor(
          waitForFileContains(fixture.outputFile, INITIAL_ESCAPED_CLASS, initialOutputTimeoutMs),
          `${testCase.name} initial template class`,
        )
        await dev.waitFor(
          waitForFileContains(fixture.appWxssFile, INITIAL_CSS, initialOutputTimeoutMs),
          `${testCase.name} initial app wxss class`,
        )
        const beforeHeap = await sampleHeapAfterGc(inspectorUrl)

        const updatedSource = testCase.replaceUpdated(fixture.initialSource)
        if (updatedSource === fixture.initialSource) {
          throw new Error(`[${testCase.name}] Failed to inject updated Tailwind HMR class.`)
        }
        await waitForTailwindHmrAfterWrite({
          dev,
          expectedTemplateClass: UPDATED_ESCAPED_CLASS,
          outputFile: fixture.outputFile,
          source: updatedSource,
          sourceFile: fixture.sourceFile,
          testName: testCase.name,
        })
        const appWxss = await dev.waitFor(waitForFileContains(fixture.appWxssFile, UPDATED_CSS), `${testCase.name} updated app wxss class`)
        const afterHeap = await sampleSettledHeapAfterGc(inspectorUrl)

        expect(appWxss).not.toContain(INITIAL_CSS)
        await expectRetainedHeapWithinGuard({
          after: afterHeap,
          before: beforeHeap,
          testName: testCase.name,
        })
      }
      finally {
        await dev.stop(3_000)
        await fs.remove(fixture.fixtureRoot)
      }
    }, testCase.testTimeoutMs ?? DEFAULT_TEST_TIMEOUT_MS)
  }
})
