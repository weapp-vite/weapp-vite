import { spawn } from 'node:child_process'
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

/** 记录各阶段耗时，失败仍保留原始退出码，取消时不另起报告任务。 */
export async function recordTiming(action, phase, exitCode = 0, root = process.cwd(), now = Date.now()) {
  if (!['start', 'finish'].includes(action) || !/^[\w-]+$/u.test(phase)) {
    throw new Error('Usage: ci-timing.mjs <start|finish> <phase> [exitCode]')
  }
  if (!Number.isFinite(now) || !Number.isSafeInteger(Number(exitCode)) || Number(exitCode) < 0 || Number(exitCode) > 255) {
    throw new Error('Invalid timing clock or exit code')
  }
  const filename = path.join(root, '.tmp/ci-timings.json')
  let report = { schemaVersion: 1, phases: {} }
  try {
    report = JSON.parse(await readFile(filename, 'utf8'))
  }
  catch (error) {
    if (error.code !== 'ENOENT') {
      throw error
    }
  }
  if (action === 'start') {
    if (report.phases[phase]) {
      throw new Error(`Duplicate timing phase: ${phase}`)
    }
    report.phases[phase] = { startedAt: now }
  }
  else {
    const entry = report.phases[phase]
    if (!entry || !Number.isFinite(entry.startedAt)) {
      throw new Error(`Missing timing start: ${phase}`)
    }
    if (entry.completedAt !== undefined || now < entry.startedAt) {
      throw new Error(`Duplicate finish or negative timing interval: ${phase}`)
    }
    Object.assign(entry, { completedAt: now, durationMs: now - entry.startedAt, exitCode: Number(exitCode) })
    if (process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY, `| ${phase} | ${(entry.durationMs / 1000).toFixed(2)} s | ${entry.exitCode} |\n`)
    }
  }
  await mkdir(path.dirname(filename), { recursive: true })
  await writeFile(filename, `${JSON.stringify(report, null, 2)}\n`)
  return report
}

/**
 * 在 bash 中执行整段命令脚本并在结束时记录阶段耗时，返回原始退出码。
 * 命令只能通过 CI_TIMED_COMMAND 传入：argv 已被外层 shell 分词，重新拼接会丢失引号和多行结构。
 * 子 shell 使用与 GitHub bash 步骤模板相同的 -eo pipefail，保持原有失败语义。
 */
export async function runTimedPhase(phase, script, root = process.cwd()) {
  if (!/^[\w-]+$/u.test(phase) || typeof script !== 'string' || script.trim() === '') {
    throw new Error('Usage: ci-timing.mjs run <phase> (command script comes from CI_TIMED_COMMAND)')
  }
  await recordTiming('start', phase, 0, root)
  let exitCode = 1
  try {
    exitCode = await new Promise((resolve) => {
      const child = spawn('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], { cwd: root, stdio: 'inherit' })
      child.on('error', () => resolve(1))
      child.on('close', code => resolve(code ?? 1))
    })
  }
  finally {
    await recordTiming('finish', phase, exitCode, root)
  }
  return exitCode
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , action, ...rest] = process.argv
  if (action === 'run') {
    process.exitCode = await runTimedPhase(rest[0], process.env.CI_TIMED_COMMAND)
  }
  else {
    await recordTiming(action, rest[0], rest[1])
  }
}
