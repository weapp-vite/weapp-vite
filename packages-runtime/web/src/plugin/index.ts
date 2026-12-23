import type { WeappWebVitePlugin, WebCssConfig, WebDevServer, WebHmrContext, WebPluginContext, WebResolvedConfig, WebUserConfig } from './hostTypes'
import type { ResolveWebAutoImportTag, ResolveWebModuleId, WeappWebPluginOptions, WebResolvedComponent, WebStylePreprocessOptions } from './types'
import { readFile } from 'node:fs/promises'
import process from 'node:process'

import { dirname, extname, resolve } from 'pathe'
import { isUniAppCompatibilityFile, transformUniAppSource } from 'wevu/compiler'
import { compileWxml } from '../compiler/wxml'
import { compileWxmlDependency } from '../compiler/wxml/compile'
import { transformWxsToEsm } from '../compiler/wxs'
import { createWxssPostcssPlugin, transformWxssToCss } from '../css/wxss'
import { resolveTemplateInput } from '../shared/templateInput'
import { readTemplateInputQuery } from '../shared/templateInputQuery'
import { createWebAssetMiddleware, emitWebAssets } from './assets'
import { AUTO_ROUTES_ID, ENTRY_ID, RESOLVED_AUTO_ROUTES_ID, RUNTIME_ID, SCRIPT_EXTS, SFC_STYLE_QUERY, SFC_TEMPLATE_QUERY, STYLE_EXTS, STYLE_QUERY, TEMPLATE_EXTS, TEMPLATE_QUERY, TRANSFORM_STYLE_EXTS, WEB_COMPONENT_PREFIX, WEB_COMPONENT_QUERY, WXS_EXTS } from './constants'
import { collectExternalComponentOptimizeDeps } from './dependencyScan'
import { generateAutoRoutesModule, generateEntryModule } from './entry'
import { wrapPageTemplate } from './layout'
import { createMiniProgramPackageResolver, getAncestorNodeModulesPaths } from './packageResolution'
import { cleanUrl, isHtmlEntry, isInsideDir, normalizePath, resolveFileWithExtensionsSync, resolveRuntimePolyfillPath, resolveTemplatePathSync, resolveWxsPathSync, toRelativeImport, toViteFsImport } from './path'
import { transformScriptModule } from './register'
import { getStableWebComponentId, scanProject } from './scan'
import { collectSfcHmrModules } from './sfcHmr'
import { createEmptyScanState } from './state'
import { createInlineStyleModule } from './styleModule'
import { createTagDiagnosticReporter } from './tagDiagnostics'
import { ensureWebVueSfcResult, generateWebVueSfcStyle, generateWebVueSfcTemplate, resolveWebVueSfcStyleLanguage, transformWebVueSfcScript } from './vueSfc'

const WEB_RUNTIME_MODULE_IDS = [
  'lit',
  'lit/async-directive.js',
  'lit/directives/repeat.js',
] as const

const SCAN_VIRTUAL_MODULE_IDS = [ENTRY_ID, RESOLVED_AUTO_ROUTES_ID] as const

function isTemplateFile(id: string) {
  const lower = id.toLowerCase()
  return TEMPLATE_EXTS.some(ext => lower.endsWith(ext))
}

function isWxsFile(id: string) {
  const lower = id.toLowerCase()
  return WXS_EXTS.some(ext => lower.endsWith(ext))
}

function hasWxsQuery(id: string) {
  return id.includes('?wxs') || id.includes('&wxs')
}

function hasQuery(id: string, query: string) {
  return id.includes(`?${query}`) || id.includes(`&${query}`)
}

function isUniAppDependency(id: string, includes: readonly string[]) {
  return includes.some(packageName => id === packageName || id.startsWith(`${packageName}/`))
}

function resolveSfcStyleSourceFilename(id: string) {
  const filename = cleanUrl(id)
  const vueSuffixIndex = filename.lastIndexOf('.vue.')
  return vueSuffixIndex >= 0
    ? filename.slice(0, vueSuffixIndex + '.vue'.length)
    : filename
}

function createWebCssConfig(
  config: WebUserConfig,
  wxssOptions: WeappWebPluginOptions['wxss'],
  warn?: (message: string) => void,
): WebCssConfig | undefined {
  const postcssConfig = config.css?.postcss
  if (typeof postcssConfig === 'string') {
    warn?.('[@weapp-vite/web] css.postcss 使用配置文件路径时无法注入 WXSS 转换插件。')
    return undefined
  }

  const plugins = postcssConfig?.plugins ?? []
  if (plugins.some(plugin => 'postcssPlugin' in plugin && plugin.postcssPlugin === 'weapp-vite-web-wxss')) {
    return undefined
  }

  return {
    postcss: {
      ...postcssConfig,
      plugins: [...plugins, createWxssPostcssPlugin(wxssOptions)],
    },
    preprocessorOptions: config.css?.preprocessorOptions,
  }
}

function resolveStylePreprocessOptions(
  options: WebStylePreprocessOptions | undefined,
  root: string,
): WebStylePreprocessOptions | undefined {
  if (!options) {
    return undefined
  }

  const nodeModules = getAncestorNodeModulesPaths(root)
  return Object.fromEntries(Object.entries(options).map(([language, languageOptions]) => {
    if (!['sass', 'scss'].includes(language)) {
      return [language, languageOptions]
    }

    const loadPaths = Array.isArray(languageOptions.loadPaths)
      ? languageOptions.loadPaths.filter((value): value is string => typeof value === 'string')
      : []
    return [language, {
      ...languageOptions,
      loadPaths: Array.from(new Set([...loadPaths, ...nodeModules])),
    }]
  }))
}

export function weappWebPlugin(options: WeappWebPluginOptions = {}): WeappWebVitePlugin {
  let root = process.cwd()
  let srcRoot = resolve(root, options.srcDir ?? 'src')
  let enableHmr = false
  let devServer: WebDevServer | undefined
  let resolveWebModuleId: ResolveWebModuleId | undefined
  let resolveMiniProgramModuleId: ResolveWebModuleId | undefined
  let resolveWebAutoImportTag: ResolveWebAutoImportTag | undefined
  const webRuntimeModules = new Map<string, string>()
  let stylePreprocessOptions: WebStylePreprocessOptions | undefined
  let componentImportIdMap = new Map<string, string>()

  let state = createEmptyScanState()
  let scanQueue: Promise<void> = Promise.resolve()
  const wxssOptions = options.wxss
  const runtimeProvider = options.__runtimeProvider
  const tagDiagnostics = createTagDiagnosticReporter(options.runtime)
  const hmrAcceptCode = runtimeProvider
    ? runtimeProvider.hmrAcceptCode
    : 'if (import.meta.hot) { import.meta.hot.accept() }'

  const resolveTemplatePath = (raw: string, importer: string) => resolveTemplatePathSync(raw, importer, srcRoot)
  const resolveWxsPath = (raw: string, importer: string) => resolveWxsPathSync(raw, importer, srcRoot)
  const resolveMetaByTemplate = (filename: string) => {
    const normalized = normalizePath(filename)
    for (const meta of state.moduleMeta.values()) {
      if (meta.templatePath && normalizePath(meta.templatePath) === normalized) {
        return meta
      }
    }
    return undefined
  }

  const createAutoImportTagResolver = (): ResolveWebAutoImportTag | undefined => {
    const resolvers = options.__autoImportResolvers
    if (!resolvers?.length) {
      return undefined
    }
    return async (tag, importer) => {
      for (const resolver of resolvers) {
        let matched: WebResolvedComponent | void
        if (typeof resolver === 'function') {
          matched = resolver(tag, importer)
        }
        else if (typeof resolver.resolve === 'function') {
          matched = resolver.resolve(tag, importer)
        }
        else {
          const from = resolver.components?.[tag]
          matched = from ? { name: tag, from } : undefined
        }
        if (!matched) {
          continue
        }
        const request = matched.resolvedId ?? matched.from
        const resolvedId = await resolveWebModuleId?.(request, importer)
        return {
          ...matched,
          resolvedId: resolvedId ?? matched.resolvedId,
          sourceType: matched.sourceType ?? (resolvedId?.endsWith('.vue') ? 'wevu-sfc' : 'native'),
        }
      }
      return undefined
    }
  }

  const scan = (context: WebPluginContext) => {
    const graph = devServer?.moduleGraph
    // 先撤销旧拓扑响应，避免扫描期间的浏览器重验证通过缓存跳过 load。
    for (const id of SCAN_VIRTUAL_MODULE_IDS) {
      const module = graph?.getModuleById(id)
      if (module) {
        graph?.invalidateModule(module)
      }
    }
    const result = scanQueue.then(async () => {
      const previousState = state
      const nextState = createEmptyScanState()
      nextState.resolveComponentExport = options.__resolveComponentExport
      await scanProject({
        srcRoot,
        warn: context.warn?.bind(context),
        state: nextState,
        resolveId: resolveWebModuleId,
        resolveAutoImportTag: resolveWebAutoImportTag,
        resolveAppConfig: options.__resolveAppConfig,
        uniApp: options.__uniApp,
        stylePreprocessOptions,
      })
      const nextComponentImportIdMap = new Map<string, string>()
      for (const component of nextState.scanResult.components) {
        if (component.importId) {
          nextComponentImportIdMap.set(component.importId, component.script)
        }
      }
      const files = graph ? new Set<string>() : undefined
      if (files) {
        for (const snapshot of [state, nextState]) {
          for (const file of snapshot.moduleMeta.keys()) {
            files.add(file)
          }
          for (const file of snapshot.templatePathSet) {
            files.add(file)
          }
          for (const [file, result] of snapshot.sfcResults) {
            files.add(`${file}.${resolveWebVueSfcStyleLanguage(result, file)}`)
          }
        }
      }
      // 源模块始终读取最后一次完整快照，不暴露扫描过程中的空映射。
      state = nextState
      componentImportIdMap = nextComponentImportIdMap
      if (graph && files) {
        // 入口失效不会向下传播；脚本、模板和合成样式同样属于扫描快照。
        for (const file of files) {
          const modules = graph.getModulesByFile(file)
          if (modules) {
            for (const module of modules) {
              graph.invalidateModule(module)
            }
          }
        }
      }
      return [previousState, nextState] as const
    })
    // 调用方仍接收原始错误；队尾只负责允许下一次文件变更恢复扫描。
    scanQueue = result.then(() => {}, () => {})
    return result
  }

  const scanChangedFile = async (context: WebPluginContext, file: string) => {
    const clean = cleanUrl(file)
    const normalized = normalizePath(clean)
    if (!isInsideDir(clean, srcRoot) && !state.moduleMeta.has(normalized) && !state.templatePathSet.has(normalized)) {
      return
    }
    if (state.templatePathSet.has(normalized) || clean.endsWith('.json') || isTemplateFile(clean) || isWxsFile(clean) || clean.endsWith('.wxss') || SCRIPT_EXTS.includes(extname(clean))) {
      return scan(context)
    }
  }

  return {
    name: '@weapp-vite/web',
    enforce: 'pre',
    config(this: WebPluginContext, config: WebUserConfig) {
      const css = createWebCssConfig(config, wxssOptions, this.warn?.bind(this))
      return css ? { css } : undefined
    },
    async configResolved(this: WebPluginContext, config: WebResolvedConfig) {
      tagDiagnostics.configure(config)
      root = config.root
      const { createRequire } = await import('node:module')
      const requireFromWebRuntime = createRequire(import.meta.url)
      const requireFromProject = createRequire(resolve(root, 'package.json'))
      for (const id of WEB_RUNTIME_MODULE_IDS) {
        webRuntimeModules.set(id, requireFromWebRuntime.resolve(id))
      }
      webRuntimeModules.set(RUNTIME_ID, resolveRuntimePolyfillPath())
      resolveMiniProgramModuleId = createMiniProgramPackageResolver(requireFromProject.resolve)
      srcRoot = resolve(root, options.srcDir ?? 'src')
      stylePreprocessOptions = resolveStylePreprocessOptions(config.css?.preprocessorOptions, root)
      enableHmr = config.command === 'serve'
      const resolveViteModuleId = config.createResolver?.()
      resolveWebModuleId = resolveViteModuleId
        ? async (source, importer) => {
          const resolved = await resolveViteModuleId(source, importer)
          return await resolveMiniProgramModuleId?.(resolved ?? source, importer)
            ?? await resolveMiniProgramModuleId?.(source, importer)
            ?? resolved
        }
        : undefined
      resolveWebAutoImportTag = createAutoImportTagResolver()
      await scan(this)
      const componentDependencies = await collectExternalComponentOptimizeDeps(state.scanResult.components)
      const uniAppIncludes = options.__uniApp?.include ?? []
      config.optimizeDeps ??= {}
      config.optimizeDeps.exclude = Array.from(new Set([
        ...(config.optimizeDeps.exclude ?? []),
        ...uniAppIncludes,
      ]))
      config.optimizeDeps.include = Array.from(new Set([
        ...(config.optimizeDeps.include ?? []),
        ...componentDependencies,
      ])).filter(dependency => !isUniAppDependency(dependency, uniAppIncludes))
    },
    configureServer(server: WebDevServer) {
      devServer = server
      server.middlewares.use(createWebAssetMiddleware(srcRoot))
    },
    async buildStart(this: WebPluginContext) {
      if (!resolveWebModuleId && this.resolve) {
        resolveWebModuleId = async (source, importer) => {
          const resolved = await this.resolve?.(source, importer, { skipSelf: true })
          return await resolveMiniProgramModuleId?.(resolved?.id ?? source, importer)
            ?? await resolveMiniProgramModuleId?.(source, importer)
            ?? resolved?.id
        }
      }
      resolveWebAutoImportTag = createAutoImportTagResolver()
      await scan(this)
      if (!enableHmr) {
        await emitWebAssets(this, srcRoot)
      }
    },
    resolveId(id: string, importer?: string) {
      const runtimeModule = webRuntimeModules.get(id)
      if (runtimeModule) {
        return runtimeModule
      }
      if (id === '/@weapp-vite/web/entry' || id === '@weapp-vite/web/entry') {
        return ENTRY_ID
      }
      if (id === AUTO_ROUTES_ID) {
        return RESOLVED_AUTO_ROUTES_ID
      }
      if (id.startsWith(WEB_COMPONENT_PREFIX)) {
        const request = decodeURIComponent(id.slice(WEB_COMPONENT_PREFIX.length))
        const resolvedId = componentImportIdMap.get(request)
        return resolvedId ? `${cleanUrl(resolvedId)}?${WEB_COMPONENT_QUERY}` : null
      }
      if (id.startsWith('.') && importer && cleanUrl(importer).endsWith('.vue') && !extname(id)) {
        const resolvedScript = resolveFileWithExtensionsSync(resolve(dirname(cleanUrl(importer)), id), SCRIPT_EXTS)
        if (resolvedScript?.endsWith('.vue')) {
          return resolvedScript
        }
      }
      if (hasQuery(id, SFC_STYLE_QUERY)) {
        const queryIndex = id.indexOf('?')
        const pathname = queryIndex >= 0 ? id.slice(0, queryIndex) : id
        const query = queryIndex >= 0 ? id.slice(queryIndex) : ''
        if (pathname.startsWith('.') && importer) {
          return `${resolve(dirname(cleanUrl(importer)), pathname)}${query}`
        }
        return id
      }
      return resolveMiniProgramModuleId?.(id, importer).then(resolved => resolved ?? null) ?? null
    },
    async load(this: WebPluginContext, id: string) {
      if (id === ENTRY_ID) {
        await scanQueue
        return generateEntryModule(state.scanResult, root, wxssOptions, options)
      }
      if (id === RESOLVED_AUTO_ROUTES_ID) {
        await scanQueue
        return generateAutoRoutesModule(state.scanResult)
      }
      if (hasQuery(id, TEMPLATE_QUERY)) {
        const filename = cleanUrl(id)
        let source = await readFile(filename, 'utf8')
        const diagnosticSource = source
        const pageMeta = resolveMetaByTemplate(filename)
        if (pageMeta?.kind === 'page' && state.scanResult.layouts.length) {
          source = wrapPageTemplate(source, state.scanResult.layouts)
        }
        const navigationConfig = state.pageNavigationMap.get(normalizePath(filename))
        const componentTags = state.templateComponentMap.get(normalizePath(filename))
        const compileTemplate = pageMeta ? compileWxml : compileWxmlDependency
        const compiled = compileTemplate({
          id: filename,
          source,
          input: readTemplateInputQuery(id) ?? resolveTemplateInput(filename, options.templateInput),
          resolveInput: (target, inherited) => resolveTemplateInput(target, options.templateInput, inherited),
          diagnosticSource,
          resolveTemplatePath,
          resolveWxsPath,
          navigationBar: navigationConfig ? { config: navigationConfig } : undefined,
          componentTags,
        })
        if (pageMeta) {
          tagDiagnostics.report(filename, compiled.tagDiagnostics, componentTags, this)
        }
        for (const dependency of compiled.dependencies) {
          this.addWatchFile?.(dependency)
        }
        for (const warning of compiled.warnings ?? []) {
          this.warn?.(warning)
        }
        return compiled.code
      }
      if (hasWxsQuery(id)) {
        const filename = cleanUrl(id)
        const source = await readFile(filename, 'utf8')
        const compiled = transformWxsToEsm(source, filename, {
          resolvePath: resolveWxsPath,
          toImportPath: (resolved, importer) => normalizePath(toRelativeImport(importer, resolved)),
        })
        for (const dependency of compiled.dependencies) {
          this.addWatchFile?.(dependency)
        }
        for (const warning of compiled.warnings ?? []) {
          this.warn?.(warning)
        }
        return compiled.code
      }
      if (hasQuery(id, STYLE_QUERY)) {
        const source = await readFile(cleanUrl(id), 'utf8')
        const { css } = transformWxssToCss(source, wxssOptions)
        return createInlineStyleModule(css)
      }
      if (id.includes(`?${SFC_TEMPLATE_QUERY}`) || id.includes(`&${SFC_TEMPLATE_QUERY}`)) {
        const filename = cleanUrl(id)
        const meta = state.moduleMeta.get(normalizePath(filename))
        if (!meta) {
          return null
        }
        const result = await ensureWebVueSfcResult({
          filename,
          meta,
          srcRoot,
          state,
          resolveId: resolveWebModuleId,
          resolveAutoImportTag: resolveWebAutoImportTag,
          uniApp: options.__uniApp,
          stylePreprocessOptions,
        })
        const compiled = generateWebVueSfcTemplate(result, meta, filename, srcRoot, (target, inherited) => resolveTemplateInput(target, options.templateInput, inherited))
        tagDiagnostics.report(filename, compiled.tagDiagnostics, meta.componentTags, this)
        for (const dependency of compiled.dependencies) {
          this.addWatchFile?.(dependency)
        }
        for (const warning of compiled.warnings ?? []) {
          this.warn?.(warning)
        }
        return compiled.code
      }
      if (id.includes(`?${SFC_STYLE_QUERY}`) || id.includes(`&${SFC_STYLE_QUERY}`)) {
        const filename = resolveSfcStyleSourceFilename(id)
        const meta = state.moduleMeta.get(normalizePath(filename))
        if (!meta) {
          return null
        }
        const result = await ensureWebVueSfcResult({
          filename,
          meta,
          srcRoot,
          state,
          resolveId: resolveWebModuleId,
          resolveAutoImportTag: resolveWebAutoImportTag,
          uniApp: options.__uniApp,
          stylePreprocessOptions,
        })
        this.addWatchFile?.(filename)
        for (const dependency of result.meta?.sfcSrcDeps ?? []) {
          this.addWatchFile?.(dependency)
        }
        return generateWebVueSfcStyle(result)
      }
      return null
    },
    watchChange: {
      order: 'post',
      sequential: true,
      async handler(this: WebPluginContext, id, change) {
        // Vite 的 handleHotUpdate 不处理增删；必须在结构性 HMR 前发布完整入口。
        if (enableHmr && change.event !== 'update') {
          await scanChangedFile(this, id)
        }
      },
    },
    async handleHotUpdate<Module extends object>(this: WebPluginContext, ctx: WebHmrContext<Module>) {
      const graph = devServer?.moduleGraph
      // 扫描排队期间仍可能发布前一轮拓扑；节点归属必须来自本轮实际提交的前后快照。
      // 保留前快照中的已删除 owner、外部块和旧样式后缀，同时用后快照识别恢复的 SFC。
      const snapshots = await scanChangedFile(this, ctx.file)
      const affected = graph
        ? collectSfcHmrModules(snapshots ?? [state], cleanUrl(ctx.file), graph, ctx.modules)
        : ctx.modules
      return ctx.modules || affected?.length ? affected : undefined
    },
    async transform(this: WebPluginContext, code: string, id: string) {
      const clean = cleanUrl(id)
      let uniAppTransformed = false

      if (
        options.__uniApp
        && isUniAppCompatibilityFile(clean, srcRoot, options.__uniApp.include)
        && !clean.endsWith('.vue')
      ) {
        const transformed = transformUniAppSource(code, { filename: clean, target: 'h5' })
        if (transformed.changed) {
          code = transformed.code
          uniAppTransformed = true
        }
      }

      if (
        hasQuery(id, TEMPLATE_QUERY)
        || hasWxsQuery(id)
        || hasQuery(id, STYLE_QUERY)
        || hasQuery(id, SFC_TEMPLATE_QUERY)
        || hasQuery(id, SFC_STYLE_QUERY)
      ) {
        return null
      }

      if (clean.endsWith('.vue')) {
        const normalized = normalizePath(clean)
        const meta = state.moduleMeta.get(normalized) ?? {
          kind: 'component' as const,
          id: getStableWebComponentId(clean, srcRoot),
          scriptPath: clean,
          sourceType: 'vue-sfc' as const,
        }
        state.moduleMeta.set(normalized, meta)
        const result = await ensureWebVueSfcResult({
          filename: clean,
          meta,
          srcRoot,
          state,
          source: code,
          resolveId: resolveWebModuleId,
          resolveAutoImportTag: resolveWebAutoImportTag,
          uniApp: options.__uniApp,
          stylePreprocessOptions,
        })
        return transformWebVueSfcScript({
          code: result.script!,
          filename: clean,
          meta,
          runtimeModuleId: runtimeProvider?.moduleId ?? toViteFsImport(resolveRuntimePolyfillPath()),
          styleLanguage: resolveWebVueSfcStyleLanguage(result, clean),
          enableHmr,
          hmrAcceptCode,
        })
      }

      if (isTemplateFile(clean)) {
        if (isHtmlEntry(clean, root)) {
          return null
        }
        const normalizedId = normalizePath(clean)
        if (state.templatePathSet.size > 0) {
          if (!isInsideDir(clean, srcRoot)) {
            return null
          }
          if (!state.templatePathSet.has(normalizedId)) {
            return null
          }
        }
        let templateSource = code
        const pageMeta = resolveMetaByTemplate(clean)
        if (pageMeta?.kind === 'page' && state.scanResult.layouts.length) {
          templateSource = wrapPageTemplate(code, state.scanResult.layouts)
        }
        const navigationConfig = state.pageNavigationMap.get(normalizedId)
        const componentTags = state.templateComponentMap.get(normalizedId)
        const { code: compiled, dependencies, warnings, tagDiagnostics: diagnostics } = compileWxml({
          id: clean,
          source: templateSource,
          input: resolveTemplateInput(clean, options.templateInput),
          resolveInput: (target, inherited) => resolveTemplateInput(target, options.templateInput, inherited),
          diagnosticSource: code,
          resolveTemplatePath,
          resolveWxsPath,
          navigationBar: navigationConfig ? { config: navigationConfig } : undefined,
          componentTags,
        })
        tagDiagnostics.report(clean, diagnostics, componentTags, this)
        const addWatchFile = this.addWatchFile
        if (dependencies.length > 0 && addWatchFile) {
          for (const dep of dependencies) {
            addWatchFile.call(this, dep)
          }
        }
        const warn = this.warn
        if (warnings?.length && warn) {
          for (const warning of warnings) {
            warn.call(this, warning)
          }
        }
        return { code: compiled, map: null }
      }

      if (isWxsFile(clean) || hasWxsQuery(id)) {
        const { code: compiled, dependencies, warnings } = transformWxsToEsm(code, clean, {
          resolvePath: resolveWxsPath,
          toImportPath: (resolved, importer) => normalizePath(toRelativeImport(importer, resolved)),
        })
        const addWatchFile = this.addWatchFile
        if (dependencies.length > 0 && addWatchFile) {
          for (const dep of dependencies) {
            addWatchFile.call(this, dep)
          }
        }
        const warn = this.warn
        if (warnings?.length && warn) {
          for (const warning of warnings) {
            warn.call(this, warning)
          }
        }
        return { code: compiled, map: null }
      }

      if (TRANSFORM_STYLE_EXTS.some(ext => clean.endsWith(ext))) {
        const { css } = transformWxssToCss(code, wxssOptions)
        return {
          code: createInlineStyleModule(css),
          map: null,
        }
      }

      if (STYLE_EXTS.some(ext => clean.endsWith(ext)) && !clean.endsWith('.wxss')) {
        const { css } = transformWxssToCss(code, wxssOptions)
        return { code: css, map: null }
      }

      if (!SCRIPT_EXTS.some(ext => clean.endsWith(ext))) {
        return uniAppTransformed ? { code, map: null } : null
      }
      if (clean.includes('node_modules') && !hasQuery(id, WEB_COMPONENT_QUERY)) {
        return options.__uniApp && isUniAppCompatibilityFile(clean, srcRoot, options.__uniApp.include)
          ? { code, map: null }
          : null
      }

      const meta = state.moduleMeta.get(normalizePath(clean))
      if (!meta) {
        return null
      }

      return transformScriptModule({
        code,
        cleanId: clean,
        meta,
        enableHmr,
        runtimeModuleId: runtimeProvider?.moduleId,
        hmrAcceptCode,
      })
    },
  }
}

export type { WeappWebPluginOptions, WebPluginCustomRoutes, WebPluginRoutingConfig } from './types'
