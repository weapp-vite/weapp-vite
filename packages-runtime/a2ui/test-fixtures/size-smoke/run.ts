import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { relative, resolve, sep } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const root = import.meta.dirname
const repository = resolve(root, '../../../..')
const cli = process.env.A2UI_SIZE_SMOKE_CLI ?? resolve(repository, 'packages/weapp-vite/bin/weapp-vite.js')
const requestedMode = process.argv[2] ?? 'both'
assert(requestedMode === 'both' || requestedMode === 'stock' || requestedMode === 'precompiled', 'Usage: node run.ts [stock|precompiled|both]')
type Mode = 'stock' | 'precompiled'
const modes: Mode[] = requestedMode === 'both' ? ['stock', 'precompiled'] : [requestedMode]

async function files(directory: string): Promise<string[]> {
  const result: string[] = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name)
    if (entry.isDirectory()) {
      result.push(...await files(path))
    }
    else if (entry.isFile()) {
      result.push(path)
    }
  }
  return result
}

type AutomatorModule = typeof import('@weapp-vite/miniprogram-automator')
type AutomatorPage = Awaited<ReturnType<Awaited<ReturnType<InstanceType<AutomatorModule['Launcher']>['launch']>>['reLaunch']>>

async function element(page: AutomatorPage, xpath: string) {
  const nodes = await page.getElementsByXpath(xpath, { fallback: false })
  assert.equal(nodes.length, 1, `Expected one element for ${xpath}`)
  return nodes[0]
}

async function until<T>(check: () => T | Promise<T>): Promise<T> {
  const deadline = Date.now() + 6_000
  while (true) {
    try {
      return await check()
    }
    catch (error) {
      if (Date.now() >= deadline) {
        throw error
      }
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
}

async function loadAutomator(): Promise<AutomatorModule> {
  const modulePath = process.env.A2UI_SIZE_SMOKE_AUTOMATOR
  return modulePath
    ? import(pathToFileURL(modulePath).href) as Promise<AutomatorModule>
    : import('@weapp-vite/miniprogram-automator')
}

async function verifyRuntime(projectPath: string) {
  const { Launcher } = await loadAutomator()
  const program = await new Launcher().launch({ platform: 'wechat', runtimeProvider: 'headless', projectPath })
  try {
    const page = await program.reLaunch('/pages/a2ui/index')
    const input = await until(async () => {
      const node = await element(page, '//input[@id="name"]')
      assert.equal(await node.attr('value'), 'Initial name')
      return node
    })
    assert.equal(await (await element(page, '//text[@id="preview"]')).text(), 'Initial name')
    await input.input('Typed name')
    await until(async () => {
      assert.equal(await (await element(page, '//text[@id="preview"]')).text(), 'Typed name')
    })
    await (await element(page, '//button[@id="save"]')).tap()
    await until(async () => {
      const receipt = JSON.parse(await (await element(page, '//text[@id="action-receipt"]')).text())
      assert.equal(receipt.length, 1)
      assert.equal(receipt[0].action.name, 'saveName')
      assert.deepEqual(receipt[0].action.context, { name: 'Typed name' })
    })
    await (await element(page, '//button[@id="reject-invalid"]')).tap()
    await until(async () => {
      assert.equal(await (await element(page, '//text[@id="invalid-result"]')).text(), 'rejected')
    })
  }
  finally {
    await program.close()
  }
}

interface BuildResult {
  mode: Mode
  totalBytes: number
  mainBytes: number
  subpackageBytes: number
}

async function build(mode: Mode): Promise<BuildResult> {
  const outputRoot = resolve(root, '.tmp', mode)
  const output = resolve(outputRoot, 'dist')
  const result = spawnSync(process.execPath, [cli, 'build', '-p', 'weapp'], {
    cwd: root,
    env: { ...process.env, A2UI_SIZE_MODE: mode },
    encoding: 'utf8',
    stdio: 'pipe',
  })
  assert.equal(result.status, 0, `A2UI ${mode} build failed\n${result.stdout}\n${result.stderr}`)
  await mkdir(outputRoot, { recursive: true })
  await writeFile(resolve(outputRoot, 'project.config.json'), `${JSON.stringify({
    appid: 'wxb3d842a4a7e3440d',
    compileType: 'miniprogram',
    miniprogramRoot: 'dist/',
    projectname: `wevu-a2ui-size-${mode}`,
    setting: { es6: true, minified: true, minifyWXML: true, minifyWXSS: true, urlCheck: false },
  }, null, 2)}\n`)
  const outputFiles = await files(output)
  let mainBytes = 0
  let subpackageBytes = 0
  const modules: string[] = []
  for (const path of outputFiles) {
    const name = relative(output, path).split(sep).join('/')
    const bytes = (await stat(path)).size
    if (name.startsWith('pages/a2ui/')) {
      subpackageBytes += bytes
    }
    else {
      mainBytes += bytes
    }
    if (path.endsWith('.js')) {
      modules.push(await readFile(path, 'utf8'))
    }
  }
  const source = modules.join('\n')
  if (mode === 'stock') {
    assert(source.includes('zodToJsonSchema'), 'Stock bundle did not include the catalog compiler workload')
  }
  else {
    assert(!source.includes('zod-to-json-schema'), 'Precompiled bundle retained zod-to-json-schema')
    assert(!/ZodObject\.create|setErrorMap.*getErrorMap/s.test(source), 'Precompiled bundle retained the Zod validation engine')
    assert((await stat(resolve(output, 'pages/a2ui/a2ui-runtime.js'))).isFile(), 'Missing precompiled A2UI subpackage runtime')
    for (const path of outputFiles.filter(path => path.endsWith('.js'))) {
      const name = relative(output, path).split(sep).join('/')
      if (!name.startsWith('pages/a2ui/')) {
        assert(!(await readFile(path, 'utf8')).includes('pages/a2ui/'), `Main package imports the A2UI subpackage from ${name}`)
      }
    }
  }
  await verifyRuntime(outputRoot)
  return { mode, totalBytes: mainBytes + subpackageBytes, mainBytes, subpackageBytes }
}

async function main() {
  const results: BuildResult[] = []
  for (const mode of modes) {
    results.push(await build(mode))
  }
  if (results.length === 2) {
    assert(results[1].totalBytes < results[0].totalBytes, 'Precompiled A2UI app did not shrink')
  }
  process.stdout.write(`${JSON.stringify({ status: 'passed', results }, null, 2)}\n`)
}

void main()
