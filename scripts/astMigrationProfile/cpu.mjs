import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Session } from 'node:inspector/promises'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { withMachineE2ELease } from '../../packages/devtools-runtime/src/lease/machine.ts'
import { compilerCases } from './cases.ts'

const root = resolve(import.meta.dirname, '../..')
const read = file => readFileSync(file, 'utf8')

/** 分开采集两个公开编译入口，预热不进入采样窗口。 */
async function compilers(output) {
  const { compileVueFile, compileJsxFile } = await import('../../packages-runtime/wevu-compiler/dist/index.mjs')
  const jsx = execFileSync('git', ['ls-files', '-z', 'apps/wevu-jsx-tsx-demo/src/pages/**'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter(f => /\.[jt]sx$/.test(f))
    .map(file => ({ file, isPage: true }))
  const vue = compilerCases.map(x => ({ file: join(x.project, x.file), isPage: x.isPage }))
  const session = new Session()
  session.connect()
  try {
    await session.post('Profiler.enable')
    await session.post('Profiler.setSamplingInterval', { interval: 250 })
    for (const [id, compile, rows] of [['vue', compileVueFile, vue], ['jsx', compileJsxFile, jsx]]) {
      if (!rows.length) {
        throw new Error(`缺少 ${id} 样本`)
      }
      const files = rows.map(x => ({ ...x, file: resolve(root, x.file), source: read(resolve(root, x.file)) }))
      for (let i = -4; i < 36; i++) {
        if (i === 0) {
          await session.post('Profiler.start')
        }
        for (const { source, file, isPage } of files) {
          await compile(source, file, { isPage, sourceMap: i % 2 === 0 })
        }
      }
      const { profile } = await session.post('Profiler.stop')
      writeFileSync(join(output, `${id}.cpuprofile`), JSON.stringify(profile))
    }
  }
  finally {
    session.disconnect()
  }
}

/** 仅汇总自身命中，避免叠加父子帧。原始栈留在忽略目录。 */
export function summarizeCpu(profile) {
  const groups = new Map()
  let samples = 0
  for (const { callFrame, hitCount } of profile.nodes) {
    if (!hitCount) {
      continue
    }
    samples += hitCount
    const url = callFrame.url.replaceAll('\\', '/')
    const dep = url.split('/node_modules/').at(-1)
    const label = dep !== url
      ? dep.split('/').slice(0, dep.startsWith('@') ? 2 : 1).join('/')
      : url.startsWith('node:')
        ? 'node'
        : url.startsWith('file:')
          ? 'workspace'
          : ['(idle)', '(program)', '(garbage collector)'].includes(callFrame.functionName) ? callFrame.functionName : 'other'
    groups.set(label, (groups.get(label) ?? 0) + hitCount)
  }
  if (!samples) {
    throw new Error('没有 CPU 采样记录')
  }
  return { samples, hits: Object.fromEntries([...groups].sort((a, b) => b[1] - a[1])) }
}

async function profilePipeline() {
  const output = join(root, '.tmp', 'pipeline-cpu', String(Date.now()))
  mkdirSync(output, { recursive: true })
  const cli = join(root, 'packages/weapp-vite/bin/weapp-vite.js')
  const template = 'weapp-vite-wevu-template'
  await withMachineE2ELease(async (lease) => {
    const env = { ...process.env, ...lease.environment }
    await compilers(output)
    for (const id of [template, 'weapp-vite-wevu-tailwindcss-tdesign-retail-template']) {
      const cwd = join(root, 'templates', id)
      execFileSync(process.execPath, [cli, 'prepare'], { cwd, env, stdio: 'inherit' })
      execFileSync(process.execPath, ['--cpu-prof', `--cpu-prof-dir=${output}`, `--cpu-prof-name=${id}.cpuprofile`, cli, 'build'], { cwd, env, stdio: 'inherit' })
    }
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/benchmark-templates-hmr.ts'], {
      cwd: root,
      stdio: 'inherit',
      env: {
        ...env,
        TEMPLATES_HMR_REPO_ROOT: root,
        TEMPLATES_HMR_CLI_PATH: cli,
        TEMPLATES_HMR_CPU_PROFILE_DIR: output,
        TEMPLATES_HMR_REPORT_DIR: output,
        TEMPLATES_HMR_FILTER: template,
        TEMPLATES_HMR_RUNTIME: 'classic',
        TEMPLATES_HMR_ITERATIONS: '2',
        TEMPLATES_HMR_PROFILE: '1',
        TEMPLATES_HMR_SAMPLE_MODE: 'edit-only',
        TEMPLATES_HMR_MAX_SCENARIOS_PER_TEMPLATE: '4',
        TEMPLATES_HMR_FAIL_ON_ERROR: '0',
      },
    })
    const report = JSON.parse(read(join(output, 'report.json')))
    if (report.templates.length !== 1 || report.templates[0].id !== template
      || report.templates[0].error || report.templates[0].scenarios.length !== 4
      || report.templates[0].scenarios.some(x => x.error || x.cycles?.length !== 2)) {
      throw new Error('开发会话未完成全部编辑和恢复')
    }
  })
  const profiles = readdirSync(output).filter(file => file.endsWith('.cpuprofile'))
  if (profiles.length !== 5) {
    throw new Error(`预期五份 CPU 记录，收到 ${profiles.length} 份`)
  }
  const summary = Object.fromEntries(profiles.map(file => [file, summarizeCpu(JSON.parse(read(join(output, file))))]))
  writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2))
  console.log(output)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await profilePipeline()
}
