import type { MiniProgram } from '@weapp-vite/miniprogram-automator'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
// eslint-disable-next-line e18e/ban-dependencies -- 用公共 CLI 在隔离的项目中执行 prepare 和 build。
import { execa } from 'execa'
import { DomUtils, parseDocument } from 'htmlparser2'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prepareAuthorIssueFixture } from '../utils/authorIssueFixture'
import { launchAutomator } from '../utils/automator'
import { sanitizeBuildCommandEnv } from '../utils/buildCommandEnv'
import { createDomAcceptance } from '../utils/domAcceptance'
import { assertIssuePageArtifacts } from '../utils/issueClassicDev'
import { cleanupTemporaryRuntimeProject } from '../utils/temporaryRuntimeProject'
import { reactControl } from './reactRuntimeDom'

const FIXTURE = 'e2e-apps/github-issues/fixtures/react-page-root-selection'
const STATIC = '/pages/static/index'
const LIST = '/pages/list/index'

async function readWxmlRoots(filename: string) {
  const document = parseDocument(await readFile(filename, 'utf8'), { xmlMode: true })
  return DomUtils.getElementsByTagName('*', document.children, false)
}

describe('issue #1437: React page root selection', { concurrent: false }, () => {
  let project: string | undefined
  let host: MiniProgram | undefined

  beforeAll(async () => {
    project = await prepareAuthorIssueFixture(FIXTURE)
    const cli = path.resolve(import.meta.dirname, '../../packages/weapp-vite/bin/weapp-vite.js')
    for (const args of [['prepare'], ['build', '--platform', 'weapp']]) {
      await execa(process.execPath, [cli, ...args], { cwd: project, env: sanitizeBuildCommandEnv(), extendEnv: false })
    }
    const app = await assertIssuePageArtifacts(project)
    expect(app.pages).toEqual([STATIC.slice(1), LIST.slice(1)])
    host = await launchAutomator({
      projectPath: project,
      warmupRoute: STATIC,
      warmupRootSelectors: ['button'],
    })
  }, 180_000)

  afterAll(async () => {
    await cleanupTemporaryRuntimeProject({ project, closeSession: () => host?.close(), stopDev: () => {} })
  }, 120_000)

  it('emits and mounts the exported static counter, not the preceding button', async (context) => {
    const roots = await readWxmlRoots(path.join(project!, 'dist', `${STATIC.slice(1)}.wxml`))
    expect(roots.map(node => [node.name, node.attribs.id])).toEqual([['view', 'counter-page']])
    const controls = [
      { selector: '#counter-heading', text: 'Static counter' },
      { selector: '#increment', text: 'Increment' },
      { selector: '#alternative', count: 0 },
    ]
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'counter', route: STATIC, action: '打开静态绑定页面', nodes: [...controls, { selector: '#counter-value', text: 'Count: 0' }] },
      { id: 'incremented', route: STATIC, action: '点击实际页面的计数按钮', nodes: [...controls, { selector: '#counter-value', text: 'Count: 1' }] },
    ])
    const page = await host!.currentPage()
    await dom.check('counter', host!, page)
    await (await reactControl(page, '#increment')).tap()
    await dom.check('incremented', host!, page)
  })

  it('emits the tree template and appends to the exported list rather than mounting one row', async (context) => {
    const filename = path.join(project!, 'dist', `${LIST.slice(1)}.wxml`)
    const roots = await readWxmlRoots(filename)
    expect(roots.map(node => node.name)).toEqual(['import', 'template'])
    const { is, data } = roots[1]!.attribs
    expect(data?.replaceAll(/\s/g, '')).toBe('{{root:root}}')
    const imported = await readWxmlRoots(path.resolve(path.dirname(filename), roots[0]!.attribs.src!))
    expect(imported.some(node => node.name === 'template' && node.attribs.name === is && is)).toBe(true)
    const initialNodes = [
      { selector: '#list-heading', text: 'Dynamic list' },
      { selector: '#row-1', text: 'Row 1' },
      { selector: '#append', text: 'Append' },
    ]
    const dom = createDomAcceptance(context, FIXTURE, [
      { id: 'list', route: LIST, action: '打开整页列表而不是单行模板', nodes: [...initialNodes, { selector: '.list-row', count: 1 }] },
      { id: 'appended', route: LIST, action: '追加第二行并保留首行', nodes: [...initialNodes, { selector: '.list-row', count: 2 }, { selector: '#row-2', text: 'Row 2' }] },
    ])
    const page = await host!.reLaunch(LIST)
    await dom.check('list', host!, page)
    await (await reactControl(page, '#append')).tap()
    await dom.check('appended', host!, page)
  })
})
