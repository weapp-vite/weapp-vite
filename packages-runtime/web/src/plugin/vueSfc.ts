import type { NodePath } from '@babel/traverse'
import type { CallExpression } from '@babel/types'
import type { VueTransformResult } from 'wevu/compiler'
import type { WxmlCompileOptions } from '../compiler/wxml/types'
import type { ModuleMeta, ResolveWebAutoImportTag, ResolveWebModuleId, ScanState, WebStylePreprocessOptions } from './types'
import { parse } from '@babel/parser'
import _babelTraverse from '@babel/traverse'
import * as t from '@babel/types'
import { fs } from '@weapp-core/shared/fs'
import { transform } from 'esbuild'
import MagicString from 'magic-string'
import path from 'pathe'
import { compileVueFile, getMiniProgramTemplatePlatform, isUniAppCompatibilityFile, transformUniAppSource } from 'wevu/compiler'
import { compileWxml } from '../compiler/wxml/compile'
import { classifyTemplateTag } from '../compiler/wxml/unknownTags'
import { resolveScriptFile } from './files'
import { appendInlineQuery, normalizePath, resolveTemplatePathSync, resolveWxsPathSync, toRelativeImport } from './path'

const traverse = _babelTraverse
const webTemplatePlatform = { ...getMiniProgramTemplatePlatform('weapp'), nativeSlotContext: false }

async function resolveSfcSrc(
  request: string,
  importer: string,
  srcRoot: string,
  resolveId?: ResolveWebModuleId,
) {
  if (request.startsWith('@/')) {
    return path.resolve(srcRoot, request.slice(2))
  }
  if (request.startsWith('.')) {
    return path.resolve(path.dirname(importer), request)
  }
  if (request.startsWith('/')) {
    return path.resolve(srcRoot, request.slice(1))
  }
  return await resolveId?.(request, importer)
}

export async function compileWebVueSfc(options: {
  source: string
  filename: string
  meta: ModuleMeta
  srcRoot: string
  state: ScanState
  resolveId?: ResolveWebModuleId
  resolveAutoImportTag?: ResolveWebAutoImportTag
  uniApp?: { include: string[] }
  stylePreprocessOptions?: WebStylePreprocessOptions
}) {
  const { filename, meta, srcRoot, state, resolveId, resolveAutoImportTag, uniApp, stylePreprocessOptions } = options
  const source = uniApp && isUniAppCompatibilityFile(filename, srcRoot, uniApp.include)
    ? transformUniAppSource(options.source, { filename, target: 'h5' }).code
    : options.source
  const result = await compileVueFile(source, filename, {
    isApp: meta.kind === 'app',
    isPage: meta.kind === 'page',
    sourceMap: false,
    template: { platform: webTemplatePlatform },
    style: {
      preprocessOptions: stylePreprocessOptions,
      preserveDeepSelectors: true,
      transformScoped: false,
    },
    json: { kind: meta.kind },
    autoUsingComponents: {
      enabled: true,
      resolveUsingComponentPath: async (request, importer, info) => {
        const base = request.startsWith('@/')
          ? path.resolve(srcRoot, request.slice(2))
          : request.startsWith('.')
            ? path.resolve(path.dirname(importer), request)
            : request.startsWith('/')
              ? path.resolve(srcRoot, request.slice(1))
              : undefined
        if (!base) {
          if (info?.kind !== 'named' || !info.importedName || !resolveId || !state.resolveComponentExport) {
            return undefined
          }
          const entry = await resolveId(request, importer)
          if (!entry || !/\.[cm]?[jt]s$/.test(entry)) {
            return undefined
          }
          const resolvedId = await state.resolveComponentExport(entry, info.importedName, resolveId)
          if (!resolvedId?.endsWith('.vue')) {
            return undefined
          }
          // usingComponents 必须指向叶子组件，而非同时导出脚本助手的包入口。
          return { from: toRelativeImport(importer, resolvedId), resolvedId, sourceType: 'wevu-sfc' }
        }
        const resolvedId = await resolveScriptFile(base)
        if (!resolvedId) {
          return undefined
        }
        return {
          from: request,
          resolvedId,
          sourceType: resolvedId.endsWith('.vue') ? 'wevu-sfc' : 'native',
        }
      },
    },
    autoImportTags: {
      enabled: Boolean(resolveAutoImportTag),
      resolveUsingComponent: async (tag, importer) => resolveAutoImportTag?.(tag, importer),
    },
    sfcSrc: {
      resolveId: async (request, importer) => {
        return resolveSfcSrc(request, importer!, srcRoot, resolveId)
      },
    },
  })
  state.sfcResults.set(normalizePath(filename), result)
  for (const dependency of result.meta?.sfcSrcDeps ?? []) {
    state.templatePathSet.add(dependency)
  }
  return result
}

export async function ensureWebVueSfcResult(options: {
  filename: string
  meta: ModuleMeta
  srcRoot: string
  state: ScanState
  source?: string
  resolveId?: ResolveWebModuleId
  resolveAutoImportTag?: ResolveWebAutoImportTag
  uniApp?: { include: string[] }
  stylePreprocessOptions?: WebStylePreprocessOptions
}) {
  const cached = options.state.sfcResults.get(normalizePath(options.filename))
  if (cached) {
    return cached
  }
  const source = options.source ?? await fs.readFile(options.filename, 'utf8')
  return await compileWebVueSfc({ ...options, source })
}

function getSfcRegisterName(kind: ModuleMeta['kind']) {
  return kind === 'app' ? 'registerWebWevuApp' : 'registerWebWevuComponent'
}

function getSfcFactoryName(kind: ModuleMeta['kind']) {
  return kind === 'app' ? 'createApp' : 'createWevuComponent'
}

function createRegisterMetaCode(meta: ModuleMeta, templateIdent: string | undefined, styleIdent: string) {
  const parts = [`id: ${JSON.stringify(meta.id)}`, `kind: ${JSON.stringify(meta.kind)}`]
  if (templateIdent) {
    parts.push(`template: ${templateIdent}`)
  }
  parts.push(`style: ${styleIdent}`)
  if (meta.navigationBar) {
    parts.push(`navigationBar: ${JSON.stringify(meta.navigationBar)}`)
  }
  return `{ ${parts.join(', ')} }`
}

export async function transformWebVueSfcScript(options: {
  code: string
  filename: string
  meta: ModuleMeta
  runtimeModuleId: string
  styleLanguage: string
  enableHmr: boolean
  hmrAcceptCode?: string
}) {
  const { code, filename, meta, runtimeModuleId, styleLanguage, enableHmr, hmrAcceptCode } = options
  const ast = parse(code, {
    sourceType: 'module',
    plugins: ['typescript', 'jsx'],
    ranges: true,
  })
  const s = new MagicString(code)
  const templateIdent = meta.kind === 'app' ? undefined : '__weapp_sfc_template__'
  const styleIdent = '__weapp_sfc_style__'
  const registerName = getSfcRegisterName(meta.kind)
  const factoryName = getSfcFactoryName(meta.kind)
  const registerMetaCode = createRegisterMetaCode(meta, templateIdent, styleIdent)
  let transformed = false

  traverse(ast, {
    CallExpression(nodePath: NodePath<CallExpression>) {
      const callee = nodePath.node.callee
      if (!t.isIdentifier(callee, { name: factoryName })) {
        return
      }
      s.overwrite(callee.start!, callee.end!, registerName)
      s.appendLeft(nodePath.node.end! - 1, `, ${registerMetaCode}`)
      transformed = true
    },
  })

  if (!transformed) {
    throw new Error(`[@weapp-vite/web] Vue SFC 未生成 ${factoryName} 注册调用: ${filename}`)
  }

  const imports = [`import { ${registerName} } from '${runtimeModuleId}'`]
  if (templateIdent) {
    imports.push(`import ${templateIdent} from '${toRelativeImport(filename, filename)}?weapp-web-sfc-template'`)
  }
  const styleFilename = `${filename}.${styleLanguage}`
  imports.push(`import ${styleIdent} from '${appendInlineQuery(`${toRelativeImport(filename, styleFilename)}?weapp-web-sfc-style`)}'`)
  s.prepend(`${imports.join('\n')}\n`)
  if (enableHmr && hmrAcceptCode) {
    s.append(`\n${hmrAcceptCode}\n`)
  }
  const transpiled = await transform(s.toString(), {
    format: 'esm',
    legalComments: 'inline',
    loader: 'ts',
    sourcefile: filename,
    sourcemap: 'external',
    target: 'es2022',
  })
  return {
    code: transpiled.code,
    map: JSON.parse(transpiled.map),
  }
}

export function generateWebVueSfcTemplate(
  result: VueTransformResult,
  meta: ModuleMeta,
  filename: string,
  srcRoot: string,
  resolveInput?: WxmlCompileOptions['resolveInput'],
) {
  const controls = new Set(['component', 'transition', 'transition-group', 'keep-alive', 'slot', 'template'])
  const sourceTagDiagnostics = (result.meta?.templateTags ?? []).flatMap((entry) => {
    const reason = controls.has(entry.tag) ? undefined : classifyTemplateTag(entry.tag, meta.componentTags) && classifyTemplateTag(entry.resolvedTag, meta.componentTags)
    return reason ? [{ tag: entry.tag, reason, filename: entry.filename, line: entry.loc?.start.line, column: entry.loc?.start.column }] : []
  })
  return compileWxml({
    id: filename,
    source: result.template ?? '',
    input: { platform: 'weapp', syntax: 'xml' },
    resolveInput,
    sourceTagDiagnostics,
    navigationBar: meta.navigationBar ? { config: meta.navigationBar } : undefined,
    componentTags: meta.componentTags,
    resolveTemplatePath: (request, importer) => resolveTemplatePathSync(request, importer, srcRoot),
    resolveWxsPath: (request, importer) => resolveWxsPathSync(request, importer, srcRoot),
  })
}

export function resolveWebVueSfcStyleLanguage(result: VueTransformResult, filename: string) {
  const languages = new Set(
    (result.meta?.styleBlocks ?? []).map(style => style.lang?.trim() || 'css'),
  )
  for (const language of languages) {
    if (!/^[a-z][a-z0-9-]*$/i.test(language)) {
      throw new Error(`[@weapp-vite/web] Vue SFC 样式语言无效: ${filename} -> ${language}`)
    }
  }
  const preprocessLanguages = [...languages].filter(language => language !== 'css')
  if (preprocessLanguages.length > 1) {
    throw new Error(`[@weapp-vite/web] Vue SFC 暂不支持混合样式语言: ${filename}`)
  }
  return preprocessLanguages[0] ?? 'css'
}

export function generateWebVueSfcStyle(result: VueTransformResult) {
  return result.style ?? ''
}
