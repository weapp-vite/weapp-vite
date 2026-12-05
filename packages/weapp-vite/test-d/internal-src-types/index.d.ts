import type { PackageJson } from 'pkg-types'

export interface ConfigEnv {
  command: 'build' | 'serve'
  mode: string
}

export type UserConfigExport = Record<string, any> | Promise<Record<string, any>> | (() => Record<string, any> | Promise<Record<string, any>>)

export type WeappInjectRequestGlobalsTarget = 'fetch' | 'Headers' | 'Request' | 'Response' | 'TextEncoder' | 'TextDecoder' | 'AbortController' | 'AbortSignal' | 'XMLHttpRequest' | 'WebSocket' | 'atob' | 'btoa' | 'queueMicrotask' | 'performance' | 'crypto' | 'Event' | 'CustomEvent' | 'ReadableStream' | 'WritableStream' | 'TransformStream' | 'TextDecoderStream' | 'EventSource'

export type RequestGlobalBindingTarget = WeappInjectRequestGlobalsTarget | 'URL' | 'URLSearchParams' | 'Blob' | 'File' | 'FormData'

export interface ResolvedInjectRequestGlobalsOptions {
  mode: 'auto' | 'explicit'
  targets: WeappInjectRequestGlobalsTarget[]
  dependencyPatterns?: (string | RegExp)[]
}

export declare function resolveInjectRequestGlobalsOptions(
  config: boolean | {
    enabled?: boolean
    dependencies?: (string | RegExp)[]
    targets?: WeappInjectRequestGlobalsTarget[]
  } | undefined,
  packageJson: PackageJson | undefined,
): ResolvedInjectRequestGlobalsOptions | null

export declare function resolveRequestGlobalsBindingTargets(
  targets: WeappInjectRequestGlobalsTarget[],
): RequestGlobalBindingTarget[]

export declare function createRequestGlobalsPassiveBindingsCode(
  targets: WeappInjectRequestGlobalsTarget[],
): string

export declare function resolveTypedRouterOutputPath(configService: {
  cwd: string
  configFilePath?: string
}): string

export declare function resolvePersistentCacheBaseDir(configService: {
  cwd: string
  configFilePath?: string
}): string | undefined

export declare function loadViteConfigFile(
  configEnv: ConfigEnv,
  configFile: string | undefined,
  configRoot: string,
  configFileDependencies?: string[],
  configFileExport?: UserConfigExport,
  configLoader?: 'bundle' | 'runner' | 'native',
): Promise<unknown>
