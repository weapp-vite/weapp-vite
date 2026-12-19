import type { Plugin } from 'vite'
import type { EChartsModuleName } from '../modules'
import { createHash } from 'node:crypto'
import { parseSync } from 'oxc-parser'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { echartsModuleGroupByName } from '../modules'
import { findOptionCalls, getHelperNames, getModuleImports, isStaticOption, resolveOptionModules, validateEChartsModules } from './analyzer'

export interface WevuEChartsPluginOptions {
  /** 按源文件补充动态图表依赖；数组形式对所有使用配置助手的文件生效。 */
  modules?: readonly EChartsModuleName[] | ((filename: string) => readonly EChartsModuleName[])
  include?: RegExp
}

function sourceLanguage(id: string): 'js' | 'jsx' | 'ts' | 'tsx' {
  const filename = id.split('?')[0] ?? id
  if (filename.endsWith('.tsx')) {
    return 'tsx'
  }
  if (filename.endsWith('.ts')) {
    return 'ts'
  }
  if (filename.endsWith('.jsx')) {
    return 'jsx'
  }
  return 'js'
}

function extractSources(code: string, filename: string) {
  if (!filename.endsWith('.vue')) {
    return {
      scripts: [{ source: code, language: sourceLanguage(filename) }],
      inject: (registration: string) => `${registration}\n${code}`,
    }
  }
  const descriptor = parseSfc(code, { filename }).descriptor
  const blocks = [descriptor.script, descriptor.scriptSetup].filter(block => Boolean(block))
  if (!blocks.length) {
    return { scripts: [{ source: code, language: 'js' as const }], inject: (registration: string) => `${registration}\n${code}` }
  }
  return {
    scripts: blocks.map((block) => {
      const language: ReturnType<typeof sourceLanguage> = block!.lang === 'ts' || block!.lang === 'tsx'
        ? block!.lang
        : 'js'
      return { source: block!.content, language }
    }),
    inject: (registration: string) => {
      const target = descriptor.scriptSetup ?? descriptor.script!
      const offset = target.loc.start.offset
      return `${code.slice(0, offset)}${registration}\n${code.slice(offset)}`
    },
  }
}

function createRegistrationSource(modules: readonly EChartsModuleName[], id: string): string {
  const groups = getModuleImports(modules)
  const hash = createHash('sha1').update(id).digest('hex').slice(0, 8)
  const statements = [`import { registerEChartsModules as __registerEChartsModules_${hash} } from '@wevu/echarts/core'`]
  const values: string[] = []

  for (const [group, names] of groups) {
    const namespace = `__echarts_${group}_${hash}`
    statements.push(`import * as ${namespace} from 'echarts/${group}'`)
    values.push(...names.map(name => `${namespace}.${name}`))
  }
  statements.push(`__registerEChartsModules_${hash}([${values.join(', ')}])`)
  return statements.join('\n')
}

export function wevuECharts(options: WevuEChartsPluginOptions = {}): Plugin {
  const modules = options.modules
  const sharedModules = typeof modules === 'function' ? [] : validateEChartsModules(modules ?? [])
  return {
    name: '@wevu/echarts-auto-modules',
    enforce: 'post',
    transform(code, id) {
      const filename = id.split('?')[0] ?? id
      if (!/\.[cm]?[jt]sx?$/.test(filename) && !filename.endsWith('.vue')) {
        return null
      }
      if (options.include) {
        options.include.lastIndex = 0
      }
      if (options.include && !options.include.test(filename)) {
        return null
      }
      if (!code.includes('defineEChartsOptions')) {
        return null
      }
      const extracted = extractSources(code, filename)
      const body = []
      for (const script of extracted.scripts) {
        const parsed = parseSync(filename, script.source, {
          lang: script.language,
          sourceType: 'module',
        })
        if (parsed.errors.length) {
          return null
        }
        body.push(...parsed.program.body)
      }
      const program = { body } as unknown as Parameters<typeof getHelperNames>[0]
      const helperNames = getHelperNames(program)
      const optionCalls = findOptionCalls(program, helperNames)
      if (!optionCalls.length) {
        return null
      }

      const configuredModules = typeof modules === 'function' ? validateEChartsModules(modules(filename)) : sharedModules
      const hasConfiguredChart = configuredModules.some(name => echartsModuleGroupByName[name] === 'charts')
      const selected = new Set<EChartsModuleName>(configuredModules)
      selected.add('CanvasRenderer')
      const diagnostics: string[] = []
      for (const option of optionCalls) {
        if (!isStaticOption(option)) {
          if (!hasConfiguredChart) {
            this.error(`[@wevu/echarts-auto-modules] ${filename}: dynamic option data requires an explicit modules list.`)
          }
          continue
        }
        const result = resolveOptionModules(option)
        if (result.dynamicSeries && !hasConfiguredChart) {
          diagnostics.push('dynamic series type requires an explicit chart in the modules list')
        }
        for (const module of result.modules) {
          selected.add(module)
        }
        if (result.unknownSeries.length) {
          diagnostics.push(`unsupported static series type(s): ${result.unknownSeries.join(', ')}`)
        }
      }
      if (selected.size === 1 && selected.has('CanvasRenderer')) {
        this.error(`[@wevu/echarts-auto-modules] ${filename}: no static series type was found; configure modules for dynamic option data.`)
      }
      if (diagnostics.length) {
        this.error(`[@wevu/echarts-auto-modules] ${filename}: ${diagnostics.join('; ')}.`)
      }
      // 手动指定的完整网格已包含基础网格和坐标指示器。
      if (selected.has('GridComponent')) {
        selected.delete('GridSimpleComponent')
        selected.delete('AxisPointerComponent')
      }
      return extracted.inject(createRegistrationSource([...selected].sort(), filename))
    },
  }
}

export { findOptionCalls, getModuleImports, resolveOptionModules, validateEChartsModules } from './analyzer'
