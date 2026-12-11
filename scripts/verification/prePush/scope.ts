import { isRootPolicyDocument, requiredDocumentContracts } from '../classification.ts'

/** 仅排除明确的非代码路径；生成内容契约与无法确认的路径一律按代码处理，保持保守验证。 */
// 不排除 .github/、skills/ 与 website/：前者是工作流契约输入，skills/ 与网站文档分别带 agents/skills 同步契约，website 本身也是拥有测试的工作区包。
const NON_CODE_DIRECTORIES = ['.agents/', '.changeset/', '.claude/', '.vscode/', 'docs/']

function normalize(file: string): string {
  return file.replaceAll('\\', '/').replace(/^\.\//u, '')
}

export function requiresAffectedVerification(files: string[]): boolean {
  const normalized = files.map(normalize)
  // 纯文档路径也可能承载生成内容或公开文档契约（agents:check、skills:check），必须保留 quick。
  if (requiredDocumentContracts(normalized).length) {
    return true
  }
  return normalized.some(file => !NON_CODE_DIRECTORIES.some(directory => file.startsWith(directory)) && !isRootPolicyDocument(file))
}
