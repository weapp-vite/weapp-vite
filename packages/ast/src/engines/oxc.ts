import { parseSync, rawTransferSupported } from 'oxc-parser'

let rawTransfer: boolean | undefined

/** 同步取出完整节点，避免把带错误的部分程序作为可靠分析结果。 */
function parseProgram(filename: string, code: string, raw: boolean) {
  const result = parseSync(filename, code, { rawTransfer: raw })
  return { errors: result.errors, program: result.program }
}

function readProgram(filename: string, code: string) {
  try {
    rawTransfer ??= rawTransferSupported()
    if (rawTransfer) {
      return parseProgram(filename, code, true)
    }
  }
  catch {
    // 部分宿主禁用外部 ArrayBuffer，仍可走标准传输。
    rawTransfer = false
  }
  return parseProgram(filename, code, false)
}

/** Oxc AST 引擎。 */
export const oxcAstEngine = {
  name: 'oxc' as const,
  parseJsLike(code: string, filename = 'inline.ts') {
    const { errors, program } = readProgram(filename, code)
    if (errors.length) {
      throw new SyntaxError(errors[0]!.message)
    }
    return program
  },
}
