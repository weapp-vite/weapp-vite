import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, it } from 'vitest'

const exec = promisify(execFile)
const cli = fileURLToPath(new URL('./run-miniprogram-ci.ts', import.meta.url))
const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href
const project = 'apps/wevu-graphics-games/dist/dungeon'
let root: string
let projectRoot: string
let runner: string

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'miniprogram-ci-')))
  projectRoot = path.join(root, project)
  runner = path.join(root, 'tools/miniprogram-ci-runner')
  await mkdir(projectRoot, { recursive: true })
  await mkdir(path.join(runner, 'node_modules/miniprogram-ci'), { recursive: true })
  await writeFile(path.join(root, 'unused.key'), '')
  await writeFile(path.join(runner, 'run.mjs'), `
    import { writeFileSync } from 'node:fs'
    writeFileSync('received.json', JSON.stringify(process.argv.slice(2)))
  `)
})

afterEach(() => rm(root, { recursive: true, force: true }))

function preview(...flags: string[]) {
  const argv = ['--import', tsx, cli, 'preview', '--', '--project', project, '--private-key', 'unused.key', ...flags]
  return exec(process.execPath, argv, { cwd: root, env: { PATH: '' } })
}

function writeConfig(compileType: string) {
  return writeFile(path.join(projectRoot, 'project.config.json'), JSON.stringify({ appid: 'test-appid', compileType }))
}

it.each([
  { compileType: 'game', projectType: 'miniGame', packaged: false, flags: ['--version', '1.2.3'], version: '1.2.3' },
  { compileType: 'game', projectType: 'miniGame', packaged: false, flags: [], version: expect.stringMatching(/^0\.0\.0-\d{14}$/) },
  ...[['minigame', 'miniGame'], ['miniprogram', 'miniProgram'], ['plugin', 'plugin']].map(([compileType, projectType]) => ({
    compileType,
    projectType,
    packaged: true,
    flags: [],
    version: '2.0.0',
  })),
])('previews $compileType at the supplied root with flags $flags', async ({ compileType, projectType, packaged, flags, version }) => {
  await writeConfig(compileType)
  if (packaged) {
    await writeFile(path.join(projectRoot, 'package.json'), JSON.stringify({ version: '2.0.0' }))
  }
  await preview('--skip-build', ...flags)

  const argv: string[] = JSON.parse(await readFile(path.join(runner, 'received.json'), 'utf8'))
  expect(argv[0]).toBe('preview')
  expect(argv[argv.indexOf('--project-root') + 1]).toBe(projectRoot)
  expect(argv[argv.indexOf('--project-type') + 1]).toBe(projectType)
  expect(argv[argv.indexOf('--ci-version') + 1]).toEqual(version)
})

it('requires the package manifest for the default build', async () => {
  await writeConfig('game')
  await expect(preview()).rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(/ENOENT.*package\.json/) })
})

it('rejects malformed package metadata even with --skip-build and an explicit version', async () => {
  await writeConfig('game')
  await writeFile(path.join(projectRoot, 'package.json'), '{')
  await expect(preview('--skip-build', '--version', '1.2.3')).rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(/JSON/) })
})

it('still requires project.config.json for a built artifact', async () => {
  await expect(preview('--skip-build')).rejects.toMatchObject({ code: 1, stderr: expect.stringMatching(/ENOENT.*project\.config\.json/) })
})
