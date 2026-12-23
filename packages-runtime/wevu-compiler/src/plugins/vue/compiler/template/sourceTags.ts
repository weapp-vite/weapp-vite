import type { RootNode, TemplateChildNode } from '@vue/compiler-core'
import type { TemplateCompileResult } from './types'
import { NodeTypes } from '@vue/compiler-core'
import { resolveTemplateTagName } from './htmlTagMapping'

/** 在原始 AST 上保存标签来源，后续模板转换不得替代其位置。 */
export function collectTemplateSourceTags(root: RootNode, filename: string, htmlTagToWxmlMap?: Record<string, string>) {
  const tags: NonNullable<TemplateCompileResult['sourceTags']> = []
  const visit = (nodes: TemplateChildNode[], parent?: string) => {
    for (const node of nodes) {
      if (node.type === NodeTypes.ELEMENT) {
        const resolvedTag = resolveTemplateTagName(node.tag, { htmlTagToWxmlMap })
        const loc = { start: { ...node.loc.start }, end: { ...node.loc.end } }
        const entry: typeof tags[number] = { tag: node.tag, resolvedTag, filename, loc }
        if (parent === 'navigator' && (node.tag === 'view' || node.tag === 'button') && resolvedTag === node.tag) {
          // 保留模板相对位置：仅修改前置 JSON 块也会移动 SFC 中的行列。
          entry.navigatorChildLoc = loc
        }
        tags.push(entry)
        if (node.tag !== 'wxs') {
          visit(node.children, resolvedTag === node.tag ? node.tag : undefined)
        }
      }
    }
  }
  visit(root.children)
  return tags
}
