/** 仅排除明确的非代码路径；无法确认的路径一律按代码处理，保持保守验证。 */
// 不排除 .github/：workflows、actions、scripts 与契约 JSON 都是可执行验证输入，quick 计划也为任意 .github/ 变更选择工作流契约测试。
const NON_CODE_DIRECTORIES = ['.agents/', '.changeset/', '.claude/', '.vscode/', 'docs/', 'skills/', 'website/']
const NON_CODE_FILES = new Set(['AGENTS.md', 'CONTRIBUTING.md'])
const ROOT_README = /^README[^/]*\.md$/u

export function requiresAffectedVerification(files: string[]): boolean {
  return files.some((file) => {
    const normalized = file.replaceAll('\\', '/').replace(/^\.\//u, '')
    return !NON_CODE_DIRECTORIES.some(directory => normalized.startsWith(directory))
      && !NON_CODE_FILES.has(normalized)
      && !ROOT_README.test(normalized)
  })
}
