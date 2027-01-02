import type { Program } from '@oxc-project/types'
import type { AstEngineName, AstParserLike } from '../../types'
import type { FeatureFlagOptions } from '../featureFlags'
import { walk } from 'oxc-walker'
import { parseJsLikeWithEngine } from '../../engine'
import { collectFeatureFlagsWithBabel, collectFeatureFlagsWithOxc, mayContainFeatureFlagHints } from '../featureFlags'
import { isPlatformApiMemberExpression, mayContainPlatformApiIdentifierByText } from '../platformApi'
import { isStaticRequireCall, mayContainRequireCallByText } from '../require'

interface JsScriptFactOptions {
  engine?: AstEngineName
  parserLike?: AstParserLike
}

/** 复用既有 JS collector 的预筛选和失败语义，不尝试 native。 */
function collectFeatureFlagsWithJs<TFeature extends string>(
  code: string,
  options: FeatureFlagOptions<TFeature>,
): Set<TFeature> {
  if (!mayContainFeatureFlagHints(code, options.moduleId, options.hookToFeature)) {
    return new Set<TFeature>()
  }
  try {
    return options.astEngine === 'oxc'
      ? collectFeatureFlagsWithOxc(code, options.moduleId, options.hookToFeature)
      : collectFeatureFlagsWithBabel(code, options.moduleId, options.hookToFeature)
  }
  catch {
    return new Set<TFeature>()
  }
}

/* 两个预检共享一次解析和遍历，解析失败时保留有文本提示的候选。 */
function inspectScript(code: string, options?: JsScriptFactOptions) {
  if (options?.engine !== 'oxc') {
    return { hasPlatformApiAccess: true, hasStaticRequireLiteral: true }
  }
  const platform = mayContainPlatformApiIdentifierByText(code)
  const requireCall = mayContainRequireCallByText(code)
  let hasPlatformApiAccess = false
  let hasStaticRequireLiteral = false
  if (platform || requireCall) {
    try {
      const ast = parseJsLikeWithEngine(code, {
        engine: 'oxc',
        filename: 'inline.ts',
        parserLike: options.parserLike,
      }) as Program
      walk(ast, {
        enter(node) {
          hasPlatformApiAccess ||= platform && isPlatformApiMemberExpression(node)
          hasStaticRequireLiteral ||= requireCall && isStaticRequireCall(node)
          if ((!platform || hasPlatformApiAccess) && (!requireCall || hasStaticRequireLiteral)) {
            this.skip()
          }
        },
      })
    }
    catch {
      return { hasPlatformApiAccess: platform, hasStaticRequireLiteral: requireCall }
    }
  }
  return { hasPlatformApiAccess, hasStaticRequireLiteral }
}

export const jsScriptAnalysisService = {
  collectFeatureFlags: collectFeatureFlagsWithJs,
  inspectScript,
}
