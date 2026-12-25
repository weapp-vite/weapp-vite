import type { ConsoleLogOptions, ConsoleLogSource, ConsoleRemoteObject, MiniProgram, StructuredConsoleEntry } from '@weapp-vite/miniprogram-automator'
import { expectAssignable, expectError, expectType } from 'tsd'

declare const miniProgram: MiniProgram
expectType<Promise<void>>(miniProgram.enableLog())
expectType<Promise<void>>(miniProgram.enableLog(3_000))
expectError(miniProgram.enableLog('3000'))
const options: ConsoleLogOptions = { structured: true }
const viewLayerOptions: ConsoleLogOptions = { structured: true, viewLayer: true }
expectType<Promise<void>>(miniProgram.enableLog(3_000, options))
expectType<Promise<void>>(miniProgram.enableLog(3_000, viewLayerOptions))
const appserviceSource: ConsoleLogSource = 'appservice'
const webviewSource: ConsoleLogSource = 'webview'
expectAssignable<ConsoleLogSource>(appserviceSource)
expectAssignable<ConsoleLogSource>(webviewSource)
expectType<Promise<void>>(miniProgram.flushConsole())
expectError(miniProgram.enableLog(3_000, { structured: 'yes' }))
expectError(miniProgram.enableLog(3_000, { viewLayer: 'yes' }))
declare const entry: StructuredConsoleEntry
expectType<ConsoleRemoteObject[]>(entry.args)
expectType<string | undefined>(entry.args[0]!.inspectionError)
