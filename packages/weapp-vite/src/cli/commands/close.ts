import type { CAC } from 'cac'

export function registerCloseCommand(cli: CAC) {
  cli
    .command('close', 'close Wechat DevTools')
    .action(async () => {
      // 注册阶段不加载 IDE 执行器。
      const { closeIde } = await import('../openIde')
      const closed = await closeIde()
      if (!closed) {
        throw new Error('关闭微信开发者工具失败。')
      }
    })
}
