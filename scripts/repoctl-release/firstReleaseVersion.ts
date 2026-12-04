import { once } from 'node:events'
import process from 'node:process'
import { Worker } from 'node:worker_threads'
import { execSync } from 'tinyexec'
import { onTestFinished } from 'vitest'

/** 用真实 pnpm 处理首次发布，只向本用例的注册表查询虚构包。 */
export async function firstReleaseVersion(cwd: string, packageName: string) {
  const worker = new Worker(new URL('./unpublishedRegistry.mjs', import.meta.url), { workerData: packageName, execArgv: [] })
  onTestFinished(async () => {
    await worker.terminate()
  })
  const [registry] = await once(worker, 'message') as [string]
  return (args: string[]) => execSync('pnpm', ['--config.pm-on-fail=ignore', `--registry=${registry}`, ...args], {
    nodeOptions: { cwd, env: { ...process.env, COREPACK_ENABLE_NETWORK: '0', COREPACK_ENABLE_AUTO_PIN: '0' } },
    timeout: 20_000,
  })
}
