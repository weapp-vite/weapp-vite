import type { StatefulHmrOutputFile } from './outputWriter'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { resolveHostRolldownRuntime } from '../viteHost/engine'
import { statefulHmrRolldownRuntimeSource } from './runtimeSource'

const STATIC_IMPORT_RE = /^import\s+(?:\{[^}\n]*\}|[A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"](?:;\s*)?$/gm
const EXPORT_PREFIX_RE = /^export\s+/gm
const BASE64_FALLBACK = `
if (typeof globalThis.btoa !== 'function') {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globalThis.btoa = function (binary) {
    let output = '';
    for (let index = 0; index < binary.length; index += 3) {
      const first = binary.charCodeAt(index);
      const hasSecond = index + 1 < binary.length;
      const hasThird = index + 2 < binary.length;
      const second = hasSecond ? binary.charCodeAt(index + 1) : 0;
      const third = hasThird ? binary.charCodeAt(index + 2) : 0;
      output += alphabet[first >> 2];
      output += alphabet[((first & 3) << 4) | (second >> 4)];
      output += hasSecond ? alphabet[((second & 15) << 2) | (third >> 6)] : '=';
      output += hasThird ? alphabet[third & 63] : '=';
    }
    return output;
  };
}
`

export const STATEFUL_HMR_RUNTIME_COMPATIBILITY_ERROR_CODE = 'WEAPP_VITE_STATEFUL_HMR_RUNTIME_INCOMPATIBLE'

export class StatefulHmrRuntimeCompatibilityError extends Error {
  readonly code = STATEFUL_HMR_RUNTIME_COMPATIBILITY_ERROR_CODE

  constructor(message: string) {
    super(message)
    this.name = 'StatefulHmrRuntimeCompatibilityError'
  }
}

function readRolldownRuntimeSource(importer?: string | URL): { filePath: string, source: string } {
  let filePath: string
  try {
    filePath = resolveHostRolldownRuntime(importer)
  }
  catch (error) {
    throw new StatefulHmrRuntimeCompatibilityError(
      `无法读取 Vite 宿主的 Rolldown 状态保持 HMR 基础运行时：${error instanceof Error ? error.message : String(error)}`,
    )
  }
  return { filePath, source: readFileSync(filePath, 'utf8') }
}

function stripModuleSyntax(source: string): string {
  return source.replace(STATIC_IMPORT_RE, '').replace(EXPORT_PREFIX_RE, '')
}

function resolveRuntimeHelpers(runtime: { filePath: string, source: string }): string {
  const helperSpecifiers = [...runtime.source.matchAll(STATIC_IMPORT_RE)]
    .map(match => match[1])
    .filter((specifier): specifier is string => Boolean(specifier && specifier.startsWith('.')))

  return helperSpecifiers
    .map((specifier) => {
      const helperPath = path.resolve(path.dirname(runtime.filePath), specifier)
      return readFileSync(helperPath, 'utf8')
    })
    .map(stripModuleSyntax)
    .join('\n')
}

function assertRolldownRuntimeContract(runtime: { source: string, filePath: string }, helpers: string): void {
  const contracts = [
    [runtime.source, /(?:class\s+DevRuntime|(?:var|let|const)\s+DevRuntime\s*=)/, 'DevRuntime'],
    [runtime.source, /(?:class\s+Module|(?:var|let|const)\s+Module\s*=)/, 'Module'],
    [runtime.source, /\bensureRunnable\s*\(/, 'ensureRunnable'],
    [runtime.source, /\bsetOutputGeneration\s*\(/, 'setOutputGeneration'],
    [runtime.source, /\bbeginPayload\s*\(/, 'beginPayload'],
    // 辅助函数既可来自相对导入，也可由上游直接打包进同一入口。
    [`${helpers}\n${runtime.source}`, /(?:var|let|const)\s+__exportAll\s*=|function\s+__exportAll\b/, 'common runtime helpers'],
  ] as const
  const missing = contracts.filter(([source, pattern]) => !pattern.test(source))
  if (missing.length > 0) {
    throw new StatefulHmrRuntimeCompatibilityError(
      `Rolldown dev runtime ${runtime.filePath} 缺少稳定契约：${missing.map(([, , name]) => name).join('、')}。`,
    )
  }
}

export function composeStatefulHmrRuntimeSource(runtime: { filePath: string, source: string }, helpers: string): string {
  assertRolldownRuntimeContract(runtime, helpers)
  return `${helpers}\n${BASE64_FALLBACK}\n${stripModuleSyntax(runtime.source)}\n${statefulHmrRolldownRuntimeSource}`
}

export function createStatefulHmrRolldownRuntimeSource(importer?: string | URL): string {
  const runtime = readRolldownRuntimeSource(importer)
  const helpers = resolveRuntimeHelpers(runtime)
  return composeStatefulHmrRuntimeSource(runtime, helpers)
}

export function assertStatefulHmrRuntimeOutput(output: StatefulHmrOutputFile[]): void {
  const runtime = output.find(item => item.type === 'chunk' && item.fileName === 'rolldown-runtime.js')
  if (!runtime || runtime.type !== 'chunk') {
    throw new StatefulHmrRuntimeCompatibilityError('stateful HMR 初始构建未生成 rolldown-runtime.js。')
  }
  const requiredContracts = [
    /(?:class|var) DevRuntime(?:\s*=\s*class)?/,
    /(?:class|var) WeappViteDevRuntime(?:\s*=\s*class)?/,
    'new WeappViteDevRuntime',
    '__WEAPP_VITE_STATEFUL_HMR_BRIDGE__',
  ]
  const missing = requiredContracts.filter(contract => (
    typeof contract === 'string' ? !runtime.code.includes(contract) : !contract.test(runtime.code)
  ))
  if (missing.length > 0) {
    throw new StatefulHmrRuntimeCompatibilityError(
      `stateful HMR runtime 不完整，缺少 ${missing.length} 项必要契约。`,
    )
  }
}

export function isStatefulHmrRuntimeCompatibilityError(error: unknown): boolean {
  return error instanceof StatefulHmrRuntimeCompatibilityError
    || (typeof error === 'object'
      && error !== null
      && Reflect.get(error, 'code') === STATEFUL_HMR_RUNTIME_COMPATIBILITY_ERROR_CODE)
}
