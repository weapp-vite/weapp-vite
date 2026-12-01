import { WEAPP_VITE_IMPORT_META_ENV_KEY } from '@weapp-core/constants'
import path from 'pathe'
import { normalizeRelativePath } from './path'

const IMPORT_META_ENV_PREFIX = 'import.meta.env.'

export interface ImportMetaDefineRegistry {
  /** 基础 env（平台标记与已同步的 config.env），始终作为裸 env 对象的底座。 */
  baseEnv: Record<string, any>
  /** 仅用户显式声明的 import.meta.env 条目，成员原文表达式保留给原生 define。 */
  explicitDefineEntries: Record<string, any>
  defineEntries: Record<string, any>
  envObject: Record<string, any>
  envMemberAccess: Record<string, any>
}

export interface StaticImportMetaValues {
  filename: string
  dirname: string
  env: Record<string, any>
  envAccess: Record<string, any>
  url: string
}

export function parseImportMetaDefineValue(value: any) {
  if (typeof value !== 'string') {
    return value
  }

  try {
    return JSON.parse(value)
  }
  catch {
    return value
  }
}

function extractImportMetaEnvJson(value: string) {
  const normalized = value.trim()
  const matched = normalized.match(/^JSON\.parse\((.+)\)$/s)
  if (!matched) {
    return normalized
  }

  const parsed = parseImportMetaDefineValue(matched[1]!)
  return typeof parsed === 'string' ? parsed : normalized
}

function parseImportMetaEnvObject(value: any) {
  const normalizedValue = typeof value === 'string'
    ? extractImportMetaEnvJson(value)
    : value
  const parsed = parseImportMetaDefineValue(normalizedValue)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return undefined
  }

  return parsed
}

export function pickImportMetaEnvDefineEntries(define?: Record<string, any>) {
  if (!define) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(define).filter(([key]) => {
      return key === 'import.meta.env' || key.startsWith(IMPORT_META_ENV_PREFIX)
    }),
  )
}

/** 显式成员 define 只覆盖点访问；计算属性访问仍需由转换补齐。 */
export function hasImportMetaEnvMemberDefines(define?: Record<string, any>) {
  return Object.keys(define ?? {}).some(key => key.startsWith(IMPORT_META_ENV_PREFIX))
}

/** 读取显式成员 define 的原始表达式；计算属性访问必须与原生 define 使用同一表达式。 */
export function getImportMetaEnvMemberDefine(define: Record<string, any> | undefined, name: string) {
  const key = `${IMPORT_META_ENV_PREFIX}${name}`
  return define && Object.prototype.hasOwnProperty.call(define, key)
    ? { defined: true as const, value: define[key] }
    : { defined: false as const, value: undefined }
}

export function resolveImportMetaEnvObject(defineImportMetaEnv?: Record<string, any>, fallbackEnv: Record<string, any> = {}) {
  return parseImportMetaEnvObject(defineImportMetaEnv?.['import.meta.env']) ?? fallbackEnv
}

export function resolveImportMetaEnvExpression(defineImportMetaEnv?: Record<string, any>, fallbackEnv: Record<string, any> = {}) {
  const rawEnv = defineImportMetaEnv?.['import.meta.env']
  if (typeof rawEnv === 'string' && rawEnv.trim()) {
    return rawEnv
  }

  return JSON.stringify(resolveImportMetaEnvObject(defineImportMetaEnv, fallbackEnv))
}

export function resolveImportMetaEnvMemberValues(defineImportMetaEnv?: Record<string, any>, fallbackEnv: Record<string, any> = {}) {
  const values = {
    ...resolveImportMetaEnvObject(defineImportMetaEnv, fallbackEnv),
  }

  for (const [key, value] of Object.entries(defineImportMetaEnv ?? {})) {
    if (key === 'import.meta.env' || !key.startsWith(IMPORT_META_ENV_PREFIX)) {
      continue
    }
    values[key.slice(IMPORT_META_ENV_PREFIX.length)] = parseImportMetaDefineValue(value)
  }

  return values
}

export function createCachedImportMetaEnvExpression(rawExpression: string, envObject: Record<string, any>) {
  const trimmed = rawExpression.trim()
  const runtimeExpression = trimmed.startsWith('{') || trimmed.startsWith('JSON.parse(')
    ? `JSON.parse(${JSON.stringify(JSON.stringify(envObject))})`
    : trimmed
  const globalRef = `globalThis[${JSON.stringify(WEAPP_VITE_IMPORT_META_ENV_KEY)}]`
  return `(${globalRef}||(${globalRef}=${runtimeExpression}))`
}

export function createNativeImportMetaEnvDefines(define: Record<string, any>, baseEnv: Record<string, any> = {}) {
  const explicit = pickImportMetaEnvDefineEntries(define)
  // 裸对象始终包含基础 env；显式 import.meta.env 只覆盖同名成员，不丢弃平台与环境变量。
  const env = {
    ...baseEnv,
    ...resolveImportMetaEnvObject(explicit),
  }
  const members = Object.fromEntries(Object.entries(env).map(([key, value]) => [
    `${IMPORT_META_ENV_PREFIX}${key}`,
    JSON.stringify(value),
  ]))
  return {
    ...members,
    ...explicit,
    // 非 JSON 的裸 define 表达式（如 globalThis.runtimeEnv）必须保留，不能替换成平台 env 快照。
    'import.meta.env': createCachedImportMetaEnvExpression(resolveImportMetaEnvExpression(explicit, env), env),
  }
}

export function createImportMetaDefineRegistry(options?: {
  baseEnv?: Record<string, any>
  defineEntries?: Record<string, any>
}): ImportMetaDefineRegistry {
  const baseEnv = {
    ...(options?.baseEnv ?? {}),
  }
  const explicitDefineEntries = pickImportMetaEnvDefineEntries(options?.defineEntries)
  const envObject = {
    ...baseEnv,
    ...resolveImportMetaEnvObject(explicitDefineEntries),
  }
  const defaultDefineEntries: Record<string, any> = {}

  for (const [key, value] of Object.entries(baseEnv)) {
    defaultDefineEntries[`${IMPORT_META_ENV_PREFIX}${key}`] = JSON.stringify(value)
  }
  defaultDefineEntries['import.meta.env'] = resolveImportMetaEnvExpression(undefined, baseEnv)

  const defineEntries = {
    ...defaultDefineEntries,
    ...explicitDefineEntries,
  }

  return {
    baseEnv,
    explicitDefineEntries,
    defineEntries,
    envObject,
    envMemberAccess: resolveImportMetaEnvMemberValues(explicitDefineEntries, envObject),
  }
}

export function createStaticImportMetaValues(options: {
  importMetaDefineRegistry?: ImportMetaDefineRegistry
  extension: string
  relativePath: string
}): StaticImportMetaValues {
  const normalizedRelativePath = normalizeRelativePath(
    path.extname(options.relativePath)
      ? options.relativePath.slice(0, -path.extname(options.relativePath).length)
      : options.relativePath,
  )
  const normalizedExtension = options.extension.startsWith('.')
    ? options.extension.slice(1)
    : options.extension
  const url = `/${normalizedRelativePath}${normalizedExtension ? `.${normalizedExtension}` : ''}`
  const dirname = normalizeRelativePath(path.dirname(url)) || '/'

  return {
    filename: url,
    url,
    dirname: dirname === '.' ? '/' : dirname,
    env: options.importMetaDefineRegistry?.envObject ?? {},
    envAccess: options.importMetaDefineRegistry?.envMemberAccess ?? {},
  }
}

export function createStaticImportMetaReplacementMap(options: {
  importMetaDefineRegistry?: ImportMetaDefineRegistry
  extension: string
  relativePath: string
}): Record<string, any> {
  const values = createStaticImportMetaValues(options)
  const defineEntries = options.importMetaDefineRegistry?.defineEntries ?? {}
  const envJson = resolveImportMetaEnvExpression(defineEntries, values.env)

  return {
    ...defineEntries,
    'import.meta.filename': JSON.stringify(values.filename),
    'import.meta.url': JSON.stringify(values.url),
    'import.meta.dirname': JSON.stringify(values.dirname),
    'import.meta': `{"filename":${JSON.stringify(values.filename)},"url":${JSON.stringify(values.url)},"dirname":${JSON.stringify(values.dirname)},"env":${envJson}}`,
  }
}
