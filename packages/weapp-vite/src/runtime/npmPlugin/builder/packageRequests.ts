import { Buffer } from 'node:buffer'
import { isBuiltin } from 'node:module'
import { fs } from '@weapp-core/shared/fs'
import * as t from '@weapp-vite/ast/babelTypes'
import path from 'pathe'
import { BABEL_TS_MODULE_PLUGINS, parse, parseJsLike, traverse } from '../../../utils/babel'
import { parseNpmPackageSpecifier } from '../../../utils/npmImport'
import { collectFiles } from './shared'

/** 原生 CommonJS 允许顶层 return 和非严格语法，模块文件仍保留 ESM 解析语义。 */
function parseCopiedScript(source: string, file: string) {
  if (path.extname(file) === '.mjs') {
    return parseJsLike(source)
  }
  try {
    return parse(source, { sourceType: 'commonjs', plugins: BABEL_TS_MODULE_PLUGINS }) as unknown as t.File
  }
  catch (error) {
    if (path.extname(file) === '.cjs') {
      throw error
    }
    return parseJsLike(source)
  }
}

/** 只查本次复制保留的 npm 实体，不借用未发布的外层 Node 依赖目录。 */
function resolvesWithinCopiedPackage(root: string, owner: string, request: string, files: Set<string>, npmDirectories: string[]) {
  if (request.includes('\\') || request.includes(':') || request.split('/').some(part => !part || part === '.' || part === '..')) {
    return false
  }
  let directory = path.dirname(owner)
  while (true) {
    for (const npmDirectory of npmDirectories) {
      const base = path.join(directory, npmDirectory, request)
      if ([base, `${base}.js`, `${base}.json`, path.join(base, 'index.js')].some(file => files.has(file))) {
        return true
      }
    }
    if (directory === root) {
      return false
    }
    directory = path.dirname(directory)
  }
}

/** 声明和动态导入不依赖作用域。只有可能引用外部包的 require 才需要检查同名绑定。 */
function collectScriptRequests(ast: t.File, isExternal: (value: string) => boolean) {
  const collected = new Set<string>()
  const candidates = new Map<t.CallExpression, string>()
  t.traverseFast(ast, (node) => {
    if (t.isCallExpression(node)) {
      const argument = node.arguments[0]
      if (t.isIdentifier(node.callee, { name: 'require' }) && t.isStringLiteral(argument) && isExternal(argument.value)) {
        candidates.set(node, argument.value)
      }
    }
    else if (t.isImportDeclaration(node) || t.isExportNamedDeclaration(node) || t.isExportAllDeclaration(node) || t.isImportExpression(node)) {
      if (t.isStringLiteral(node.source) && isExternal(node.source.value)) {
        collected.add(node.source.value)
      }
    }
  })
  if (candidates.size) {
    traverse(ast, {
      CallExpression(nodePath) {
        const value = candidates.get(nodePath.node)
        if (value !== undefined && !nodePath.scope.hasBinding('require')) {
          collected.add(value)
        }
      },
    })
  }
  return [...collected].sort()
}

const READ_BATCH_SIZE = 16

/** 只分析真正保留的运行时文件；局部 require、注释和字符串不构成外部依赖。 */
export async function collectCopiedPackageRequests(root: string, npmDirectories: string[], contents?: ReadonlyMap<string, Uint8Array>) {
  const requests: { specifier: string, relativeFile: string }[] = []
  const paths = contents ? Array.from(contents.keys(), name => path.join(root, name)) : await collectFiles(root)
  const files = new Set(paths.sort())
  const scripts = [...files].filter(file => /\.[cm]?js$/.test(file))
  for (let offset = 0; offset < scripts.length; offset += READ_BATCH_SIZE) {
    const batch = scripts.slice(offset, offset + READ_BATCH_SIZE)
    // 批量读取，仍按文件顺序检查读取和语法错误，不在失败后留下悬空请求。
    const sources = await Promise.allSettled(batch.map(file => contents
      ? Buffer.from(contents.get(path.relative(root, file))!).toString('utf8')
      : fs.readFile(file, 'utf8')))
    for (const [index, result] of sources.entries()) {
      if (result.status === 'rejected') {
        throw result.reason
      }
      const file = batch[index]!
      const ast = parseCopiedScript(result.value, file)
      const specifiers = collectScriptRequests(ast, value => !isBuiltin(value)
        && Boolean(parseNpmPackageSpecifier(value)) && !resolvesWithinCopiedPackage(root, file, value, files, npmDirectories))
      const relativeFile = path.relative(root, file).replace(/\\/g, '/')
      requests.push(...specifiers.map(specifier => ({ specifier, relativeFile })))
    }
  }
  return requests
}
