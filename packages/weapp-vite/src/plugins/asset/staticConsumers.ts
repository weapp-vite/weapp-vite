import type { OutputBundle } from 'rolldown'
import { Buffer } from 'node:buffer'
import { walk } from 'oxc-walker'
import path from 'pathe'
import { getScriptModuleTagNames } from '../../utils/wxmlScriptModule'
import { scanTemplate } from '../../wxml/template/scan'

const scripts = new Set(getScriptModuleTagNames('weapp'))

/** 只保留主构建最终仍按原路径访问的来源；子构建及已重写的哈希地址不能证明需要静态副本。 */
export function appendStaticConsumers(
  pending: string[],
  bundle: OutputBundle,
  independentOutputs: Set<string>,
  candidates: Map<string, string>,
  parse: (code: string) => unknown,
) {
  const extensions = new Set<string>()
  for (const name of candidates.keys()) {
    extensions.add(path.extname(name))
  }
  const suffixes = [...extensions]
  for (const output of Object.values(bundle)) {
    if (!candidates.size) {
      break
    }
    const { fileName } = output
    if (independentOutputs.has(fileName) || (output.type === 'asset' && !/\.(?:json|wxml|js)$/.test(fileName))) {
      continue
    }
    const source = output.type === 'chunk' ? output.code : output.source
    const code = typeof source === 'string' ? source : Buffer.from(source.buffer, source.byteOffset, source.byteLength).toString()
    if (!suffixes.some(ext => code.includes(ext))) {
      continue
    }
    const consume = (value: string) => {
      if (!value || /^(?:[a-z][\w+.-]*:|\/\/|[?#])/i.test(value)) {
        return
      }
      const suffix = value.search(/[?#]/)
      let url = suffix < 0 ? value : value.slice(0, suffix)
      if (url.includes('%')) {
        try {
          url = decodeURIComponent(url)
        }
        catch {
          return
        }
      }
      const target = url.startsWith('/') ? path.normalize(url.slice(1)) : path.join(path.dirname(fileName), url)
      const file = candidates.get(target)
      if (file) {
        pending.push(file)
        candidates.delete(target)
      }
    }
    if (fileName.endsWith('.wxml')) {
      for (const element of scanTemplate(code, fileName, scripts, false, 'legacy').elements) {
        for (const attr of element.attrs) {
          if (attr.quote) {
            consume(code.slice(attr.valueStart, attr.valueEnd))
          }
        }
      }
      continue
    }
    const ast = parse(fileName.endsWith('.json') ? `(${code})` : code)
    walk(ast as Parameters<typeof walk>[0], {
      enter(node, parent) {
        if (parent?.type === 'Property' && parent.key === node) {
          return
        }
        if (node.type === 'Literal' && typeof node.value === 'string') {
          consume(node.value)
        }
        else if (node.type === 'TemplateLiteral' && !node.expressions.length) {
          consume(node.quasis[0]!.value.cooked ?? '')
        }
      },
    })
  }
}
