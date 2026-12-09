import type { ConfigService } from '../config/types'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { cleanOutputs } from './outputs'

async function fixture() {
  const sandbox = await mkdtemp(path.join(tmpdir(), 'weapp-output-cleanup-'))
  onTestFinished(() => rm(sandbox, { recursive: true, force: true }))
  const workspace = path.join(sandbox, 'workspace')
  const project = path.join(workspace, 'project')
  const cwd = path.join(sandbox, 'active-project')
  const main = path.join(project, 'dist')
  await mkdir(main, { recursive: true })
  await symlink(project, cwd, 'junction')
  const source = path.join(project, 'app.json')
  const previous = path.join(main, 'app.js')
  await writeFile(source, 'project source')
  await writeFile(previous, 'previous output')

  const clean = (outDir: string, absolutePluginOutputRoot?: string) => cleanOutputs({
    cwd,
    outDir,
    mpDistRoot: outDir,
    absolutePluginOutputRoot,
    isDev: true,
    platform: 'weapp',
    weappViteConfig: {},
    relativeCwd: file => path.relative(cwd, file),
  } as ConfigService)
  return { sandbox, workspace, main, source, previous, clean }
}

it.each(['main', 'plugin'])('refuses an unsafe physical %s output before deleting any entries', async (target) => {
  const { sandbox, workspace, main, source, previous, clean } = await fixture()
  const view = path.join(sandbox, 'output-view')
  await symlink(workspace, view, 'junction')

  const cleanup = target === 'main' ? clean(path.join(view, 'project')) : clean(main, view)
  await expect(cleanup).rejects.toThrow('输出目录不能与项目根目录相同或包含项目根目录')
  expect(await readFile(source, 'utf8')).toBe('project source')
  expect(await readFile(previous, 'utf8')).toBe('previous output')
})

it('keeps the main output intact when the external plugin path is not a directory', async () => {
  const { main, source, previous, clean } = await fixture()
  await expect(clean(main, source)).rejects.toMatchObject({ code: 'ENOTDIR' })
  expect(await readFile(previous, 'utf8')).toBe('previous output')
})

it.each(['missing', 'same physical directory'])('cleans a linked sibling output and preserves npm when the plugin root is %s', async (plugin) => {
  const { sandbox, workspace, source, clean } = await fixture()
  const sibling = path.join(workspace, 'project-output')
  const npm = path.join(sibling, 'miniprogram_npm')
  await mkdir(npm, { recursive: true })
  await writeFile(path.join(npm, 'index.js'), 'npm output')
  await writeFile(path.join(sibling, 'app.js'), 'stale output')
  const link = path.join(sandbox, 'output')
  await symlink(sibling, link, 'junction')
  const pluginRoot = plugin === 'missing' ? path.join(sandbox, 'absent') : sibling

  await clean(link, pluginRoot)
  expect(await readdir(link)).toEqual(['miniprogram_npm'])
  expect(await readFile(path.join(npm, 'index.js'), 'utf8')).toBe('npm output')
  expect(await readFile(source, 'utf8')).toBe('project source')
})
