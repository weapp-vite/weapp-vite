import type * as t from '@weapp-vite/ast/babelTypes'
import type { TransformState } from '../utils'
import { mayContainPageMeta } from '../../../../../pageDeclaration'
import { createAppSetupVisitors } from './appSetup'
import { createPageMetaVisitors } from './pageMeta'
import { createSetupExposeVisitors } from './setupExpose'
import { createStripTypesVisitors } from './stripTypes'

export function createMacroVisitors(ast: t.File, state: TransformState, source?: string) {
  const appSetupVisitors = createAppSetupVisitors(ast.program, state)
  const setupExposeVisitors = createSetupExposeVisitors(state)
  const stripTypesVisitors = createStripTypesVisitors(state)
  const pageMetaVisitors = source === undefined || mayContainPageMeta(source) ? createPageMetaVisitors(ast, state) : {}
  const mergedVisitors: Record<string, any> = {
    ...appSetupVisitors,
    ...setupExposeVisitors,
    ...stripTypesVisitors,
    ...pageMetaVisitors,
  }

  mergedVisitors.CallExpression = (path: any) => {
    appSetupVisitors.CallExpression?.(path)
    ;(setupExposeVisitors as Record<string, any>).CallExpression?.(path)
    ;(stripTypesVisitors as Record<string, any>).CallExpression?.(path)
    if (!path.removed) {
      ;(pageMetaVisitors as Record<string, any>).CallExpression?.(path)
    }
  }

  return mergedVisitors
}
