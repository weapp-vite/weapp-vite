import type { CAC } from 'cac'
import process from 'node:process'
import logger from '../../logger'

export function registerNpmCommand(cli: CAC) {
  cli
    .command('npm')
    .alias('build:npm')
    .alias('build-npm')
    .action(async () => {
      try {
        // 只有 npm 命令需要加载微信 IDE 执行器。
        const { buildWechatIdeNpm } = await import('weapp-ide-cli')
        await buildWechatIdeNpm({
          projectPath: process.cwd(),
        })
      }
      catch (error) {
        logger.error(error)
      }
    })
}
