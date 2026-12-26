import path from 'node:path'
import process from 'node:process'
import { collectArchitectureInvariantViolations } from './architectureInvariants.ts'

/** 命令行入口：执行仓库静态架构不变量校验并输出结构化结果。 */
export async function runArchitectureInvariantsCli(
  argv: string[] = process.argv.slice(2),
  root: string = path.resolve(import.meta.dirname, '../..'),
): Promise<number> {
  const jsonOutput = argv.includes('--json')
  const startedAt = performance.now()
  const violations = await collectArchitectureInvariantViolations(root)
  const durationMs = Math.round(performance.now() - startedAt)

  if (jsonOutput) {
    process.stdout.write(`${JSON.stringify({ ok: violations.length === 0, durationMs, violations }, null, 2)}\n`)
  }
  else if (violations.length === 0) {
    process.stdout.write(`[verify:arch] passed (0 violations, ${durationMs}ms)\n`)
  }
  else {
    process.stderr.write(`[verify:arch] failed (${violations.length} violations, ${durationMs}ms)\n`)
    for (const violation of violations) {
      process.stderr.write(`  - [${violation.rule}] ${violation.file}: ${violation.message}\n`)
    }
  }

  return violations.length === 0 ? 0 : 1
}

if (import.meta.main) {
  const exitCode = await runArchitectureInvariantsCli()
  process.exitCode = exitCode
}
