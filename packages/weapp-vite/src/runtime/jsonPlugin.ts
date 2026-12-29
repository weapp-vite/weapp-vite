import type { Plugin } from 'vite'
import type { MutableCompilerContext } from '../context'
import type { JsonResolvableEntry } from '../utils'
import type { FileCache } from '@/cache'
import { createHash } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { bundleRequire } from 'rolldown-require'
import { debug, logger } from '../context/shared'
import { getCompilerSourceSnapshot, readCompilerInput, readCompilerSourceSnapshot } from '../plugins/utils/sourceSnapshot'
import { inlineAutoRoutesImports, normalizeAppJson, parseCommentJson, resolveJson } from '../utils'
import { normalizePath } from '../utils/path'
import { hasOwn } from './utils/object'
import { requireConfigService } from './utils/requireConfigService'

const APP_CONFIG_RE = /(?:^|[/\\])app\.json(?:\.[jt]s)?$/
const SCRIPT_JSON_CONFIG_RE = /\.json\.[jt]s$/
const TRANSIENT_JSON_READ_RETRIES = 2
const TRANSIENT_JSON_READ_DELAY_MS = 40

function isTransientJsonReadError(filepath: string, error: unknown) {
  return !SCRIPT_JSON_CONFIG_RE.test(filepath)
    && error instanceof SyntaxError
}

/** Node 在 Windows 上以反斜杠回报出错路径，而候选用的是 POSIX 形式，需规范化后再比较。 */
function isMissingInputError(error: unknown, filepath: string) {
  const cause = error as NodeJS.ErrnoException | undefined
  return cause?.code === 'ENOENT'
    && cause.syscall === 'open'
    && typeof cause.path === 'string'
    && normalizePath(cause.path) === normalizePath(filepath)
}

export interface JsonService {
  read: (filepath: string, mode?: 'throw-if-missing') => Promise<any>
  resolve: (entry: JsonResolvableEntry) => string | undefined
  cache: FileCache<any>
}

function createJsonService(ctx: MutableCompilerContext): JsonService {
  const cache = ctx.runtimeState.json.cache

  async function read(filepath: string, mode?: 'throw-if-missing') {
    const configService = requireConfigService(ctx, '读取 JSON 前必须初始化 configService。')
    let transientRetries = 0

    while (true) {
      try {
        const isAppConfig = APP_CONFIG_RE.test(filepath)
        const pinned = readCompilerSourceSnapshot(getCompilerSourceSnapshot(configService), filepath)
        let autoRoutesSignature: string | undefined
        if (isAppConfig && !ctx.runtimeState.autoRoutes.loadingAppConfig) {
          await ctx.autoRoutesService?.ensureFresh()
          autoRoutesSignature = ctx.autoRoutesService?.getSignature?.()
        }

        const signature = pinned === undefined
          ? autoRoutesSignature
          : `snapshot:${createHash('sha256').update(pinned).update('\0').update(autoRoutesSignature ?? '').digest('hex')}`
        const invalid = await cache.isInvalidate(filepath, signature === undefined
          ? undefined
          : {
              signature,
              ...(pinned === undefined ? {} : { checkMtime: false }),
            })
        if (!invalid) {
          const cached = cache.get(filepath)
          if (cached !== undefined) {
            return cached
          }
        }
        let resultJson: any
        if (SCRIPT_JSON_CONFIG_RE.test(filepath)) {
          const routesReference = ctx.autoRoutesService?.getReference()
          const fallbackRoutes = routesReference ?? { pages: [], entries: [], subPackages: [] }
          const scriptContent = await readCompilerInput(configService, filepath)
          const inlinedContent = isAppConfig
            ? inlineAutoRoutesImports(scriptContent, fallbackRoutes)
            : scriptContent
          const { mod } = await bundleRequire({
            filepath,
            cwd: configService.options.cwd,
            preserveTemporaryFile: true,
            ...(pinned === undefined && inlinedContent === scriptContent ? {} : { source: inlinedContent }),
            rolldownOptions: {
              input: {
                transform: {
                  define: Object.fromEntries(Object.entries(configService.importMetaDefineEntries).map(([key, value]) => [
                    key,
                    typeof value === 'string' ? value : JSON.stringify(value) ?? 'undefined',
                  ])),
                },
              },
              output: {
                exports: 'named',
              },
            },
          })
          const exportedConfig = hasOwn(mod, 'default')
            ? mod.default
            : mod
          resultJson = typeof exportedConfig === 'function'
            ? await exportedConfig(ctx)
            : exportedConfig
        }
        else {
          resultJson = parseCommentJson(await readCompilerInput(configService, filepath))
        }
        if (isAppConfig) {
          resultJson = normalizeAppJson(resultJson)
        }
        cache.set(filepath, resultJson)
        return resultJson
      }
      catch (error) {
        if (mode === 'throw-if-missing' && isMissingInputError(error, filepath)) {
          throw error
        }
        if (transientRetries < TRANSIENT_JSON_READ_RETRIES && isTransientJsonReadError(filepath, error)) {
          transientRetries += 1
          await delay(TRANSIENT_JSON_READ_DELAY_MS)
          continue
        }
        logger.error(`残破的 JSON 文件：${filepath}`)
        debug?.(error)
        return undefined
      }
    }
  }

  function resolve(entry: JsonResolvableEntry) {
    const configService = requireConfigService(ctx, '解析 JSON 前必须初始化 configService。')
    return resolveJson(entry, configService.aliasEntries, configService.platform, {
      dependencies: configService.packageJson.dependencies,
      alipayNpmMode: configService.weappViteConfig?.npm?.alipayNpmMode,
      omitEmptySubPackages: configService.multiPlatform?.enabled,
    })
  }

  return {
    cache,
    read,
    resolve,
  }
}

export function createJsonServicePlugin(ctx: MutableCompilerContext): Plugin {
  const service = createJsonService(ctx)
  ctx.jsonService = service

  return {
    name: 'weapp-runtime:json-service',
  }
}
