import type { DecodedSourceMap } from 'magic-string'
import type { Span } from 'oxc-parser'
import type { JsxCode } from './vueJsxProps'
import { SourceMap } from 'magic-string'

export interface JsxReplacement extends Span {
  code: JsxCode
  children: JsxReplacement[]
}

/** 区间按输出顺序展开。指令、插槽或模型移位、复用时，仍从原文取坐标，不把表达式拼进生成文本。 */
export function emitJsx(source: string, filename: string, sourceMaps: boolean, replacements: JsxReplacement[], preamble: string, insertAt: number) {
  const mappings: DecodedSourceMap['mappings'] = [[]]
  const lines = [0]
  if (sourceMaps) {
    for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) {
      lines.push(i + 1)
    }
  }
  let code = ''
  let column = 0

  function lineAt(offset: number) {
    let line = 0
    let high = lines.length
    while (line + 1 < high) {
      const mid = (line + high) >>> 1
      if (lines[mid]! <= offset) {
        line = mid
      }
      else {
        high = mid
      }
    }
    return line
  }

  function write(value: string, offset?: number) {
    if (!value) {
      return
    }
    code += value
    if (!sourceMaps) {
      return
    }
    let line = offset === undefined ? 0 : lineAt(offset)
    for (let i = 0; i < value.length; i++) {
      if (value.charCodeAt(i) === 10) {
        mappings.push([])
        column = 0
        line++
      }
      else {
        if (offset !== undefined) {
          mappings[mappings.length - 1]!.push([column, 0, line, offset + i - lines[line]!])
        }
        column++
      }
    }
  }

  function render(part: JsxCode, nested: JsxReplacement[]) {
    if (typeof part === 'string') {
      write(part)
      return
    }
    if (Array.isArray(part)) {
      for (const child of part) {
        render(child, nested)
      }
      return
    }
    let start = part.start
    // 同级 JSX 按源码顺序排列；大列表中不能为每个子表达式重新扫一遍全部兄弟。
    let low = 0
    let high = nested.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (nested[mid]!.start < start) {
        low = mid + 1
      }
      else {
        high = mid
      }
    }
    for (let i = low; i < nested.length; i++) {
      const item = nested[i]!
      if (item.end > part.end) {
        break
      }
      write(source.slice(start, item.start), start)
      // JSX 的开头是标点，替换后的 helper 却是标识符，不能与 return、yield、in 等合并。
      if (item.start > start && /[\w$]/.test(source[item.start - 1]!)) {
        write(' ')
      }
      if (sourceMaps) {
        const line = lineAt(item.start)
        mappings[mappings.length - 1]!.push([column, 0, line, item.start - lines[line]!])
      }
      render(item.code, item.children)
      start = item.end
    }
    write(source.slice(start, part.end), start)
  }

  write(source.slice(0, insertAt), 0)
  write(preamble)
  render({ start: insertAt, end: source.length }, replacements)
  const map = sourceMaps ? new SourceMap({ sources: [filename], sourcesContent: [source], names: [], mappings }) : null
  return { code, map }
}
