import type { GlobalCLIOptions } from './cli/types'
import process from 'node:process'
import { cac } from 'cac'
import path from 'pathe'
import { registerAcceptCommand } from './cli/commands/accept'
import { registerAlipayCommand } from './cli/commands/alipay'
import { registerAnalyzeCommand } from './cli/commands/analyze'
import { registerBuildCommand, scheduleCompletedProductionBuildExit } from './cli/commands/build'
import { registerCloseCommand } from './cli/commands/close'
import { registerDoctorCommand } from './cli/commands/doctor'
import { registerGenerateCommand } from './cli/commands/generate'
import { registerIdeCommand } from './cli/commands/ide'
import { registerInitCommand } from './cli/commands/init'
import { registerMcpCommand } from './cli/commands/mcp'
import { registerNpmCommand } from './cli/commands/npm'
import { registerOpenCommand } from './cli/commands/open'
import { registerPrepareCommand } from './cli/commands/prepare'
import { registerServeCommand } from './cli/commands/serve'
import { registerPreviewCommand, registerUploadCommand } from './cli/commands/upload'
import { handleCLIError } from './cli/error'
import { tryRunIdeCommand } from './cli/ide'
import { convertBase, parseDashboardUiHost } from './cli/options'
import { handlePrepareLifecycleError } from './cli/prepareGuard'
import { outputUploadReportWithFallback } from './cli/upload/runtime'
import { VERSION } from './constants'
import { syncManagedTsconfigBootstrapFiles } from './runtime/tsconfigSupport'

const cli = cac('weapp-vite')

cli
  .option('-c, --config <file>', `[string] use specified config file`)
  .option('--base <path>', `[string] public base path (default: /)`, {
    type: [convertBase],
  })
  .option('-l, --logLevel <level>', `[string] info | warn | error | silent`)
  .option('--clearScreen', `[boolean] allow/disable clear screen when logging`)
  .option('-d, --debug [feat]', `[string | boolean] show debug logs`)
  .option('-f, --filter <filter>', `[string] filter debug logs`)
  .option('-m, --mode <mode>', `[string] set env mode`)

const selectionOptions = [
  ['--devtools-channel', ' <channel>', 'select stable | rc | nightly'],
  ['--devtools-version', ' <version>', 'select DevTools product version'],
  ['--cli-path', ' <path>', 'select DevTools CLI installation'],
  ['--require-official-latest', '', 'require the official latest channel version'],
] as const
for (const [name, value, description] of selectionOptions) {
  cli.option(name + value, description)
}

async function runWithDevtoolsSelection(args: string[], run: (args: string[]) => Promise<void>) {
  // 只判断是否可能选版；选项值、双横线及冲突仍由 IDE 命令解析器统一处理。
  if (!args.some(arg => selectionOptions.some(([name]) => arg === name || arg.startsWith(`${name}=`)))) {
    return run(args)
  }
  const { withWechatDevtoolsSelectionArgs } = await import('weapp-ide-cli')
  return withWechatDevtoolsSelectionArgs(args, run)
}

registerAcceptCommand(cli)
registerIdeCommand(cli)
registerDoctorCommand(cli)
registerAlipayCommand(cli)
registerBuildCommand(cli)
registerUploadCommand(cli)
registerPreviewCommand(cli)
registerCloseCommand(cli)
registerAnalyzeCommand(cli)
registerInitCommand(cli)
registerOpenCommand(cli)
registerPrepareCommand(cli)
registerNpmCommand(cli)
registerGenerateCommand(cli)
registerMcpCommand(cli)
registerServeCommand(cli)

cli.help()
cli.version(VERSION)

const skipManagedTsconfigBootstrapCommands = new Set([
  'g',
  'generate',
  'ide',
  'init',
  'mcp',
  'npm',
  'alipay',
  'doctor',
  'accept',
])

function resolveManagedTsconfigBootstrapRoot(args: string[]) {
  const [firstArg, secondArg] = args
  if (!firstArg || firstArg === '--help' || firstArg === '-h' || firstArg === '--version' || firstArg === '-v') {
    return undefined
  }
  if (firstArg.startsWith('-')) {
    return process.cwd()
  }
  if (skipManagedTsconfigBootstrapCommands.has(firstArg)) {
    if (firstArg === 'ide') {
      const thirdArg = args[2]
      if (secondArg === 'logs' && thirdArg && !thirdArg.startsWith('-')) {
        return path.resolve(thirdArg)
      }
    }
    return undefined
  }
  if (['analyze', 'build', 'close', 'dev', 'open', 'prepare', 'preview', 'serve', 'upload'].includes(firstArg)) {
    if (secondArg && !secondArg.startsWith('-')) {
      return path.resolve(secondArg)
    }
    return process.cwd()
  }
  return path.resolve(firstArg)
}

try {
  await runWithDevtoolsSelection(process.argv.slice(2), async (args) => {
    const forwarded = await tryRunIdeCommand(args)
    if (!forwarded) {
      cli.parse([...process.argv.slice(0, 2), ...args], { run: false })
      const runCommand = async () => {
        const uiHost = Array.isArray(cli.options.uiHost) ? cli.options.uiHost.at(-1) : cli.options.uiHost
        parseDashboardUiHost(uiHost)
        const managedTsconfigBootstrapRoot = resolveManagedTsconfigBootstrapRoot(args)
        if (managedTsconfigBootstrapRoot) {
          await syncManagedTsconfigBootstrapFiles(managedTsconfigBootstrapRoot)
        }
        // 仅为未显式命名的默认入口预启动；dev/serve 自管生命周期，其他命令不得提前求值配置。
        if (cli.matchedCommand?.name === '' && cli.matchedCommandName === undefined) {
          const { maybeAutoStartMcpServer } = await import('./cli/mcpAutoStart')
          await maybeAutoStartMcpServer(args, cli.options as GlobalCLIOptions)
        }
        return cli.runMatchedCommand()
      }
      if (cli.matchedCommand?.name === 'upload') {
        const json = Array.isArray(cli.options.json) ? cli.options.json.at(-1) : cli.options.json
        // 在 CAC 校验必填值和未知选项前接管输出，启动失败也必须产生报告。
        await outputUploadReportWithFallback(json === true, runCommand)
        scheduleCompletedProductionBuildExit({}, undefined)
      }
      else {
        await runCommand()
      }
    }
  })
}
catch (error) {
  const args = process.argv.slice(2)
  if (!handlePrepareLifecycleError(args, error)) {
    handleCLIError(error)
    process.exitCode = 1
  }
}
