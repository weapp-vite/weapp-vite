import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isExportAssignment, isObjectLiteralExpression } from '@typescript/native/ast/is'
import { API, ScriptKind } from '@typescript/native/sync'
import legacyTypeScript from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const configPath = path.join(root, 'packages/weapp-vite/tsconfig.json')
const sourceText = `// mini-program config\nexport default { title: 'native API' }\n`
const legacySource = legacyTypeScript.createSourceFile(
  'config.ts',
  sourceText,
  legacyTypeScript.ScriptTarget.Latest,
  true,
  legacyTypeScript.ScriptKind.TS,
)

const api = new API()
let retained
let nativeProgram
let rootFileCount = 0

try {
  retained = api.createSourceFile('config.ts', sourceText, { scriptKind: ScriptKind.TS })
  const nativeProject = api.parseConfigFile(configPath)
  nativeProgram = api.createProgram(nativeProject.fileNames, nativeProject.options, {
    projectReferences: nativeProject.projectReferences,
  })
  const legacyExport = legacySource.statements.find(legacyTypeScript.isExportAssignment)
  const nativeExport = retained.sourceFile.statements.find(isExportAssignment)

  assert.ok(legacyExport)
  assert.ok(nativeExport)
  assert.ok(legacyTypeScript.isObjectLiteralExpression(legacyExport.expression))
  assert.ok(isObjectLiteralExpression(nativeExport.expression))
  assert.equal(legacySource.statements.length, retained.sourceFile.statements.length)
  assert.equal(legacyExport.expression.getText(legacySource), nativeExport.expression.getText())

  const legacyConfig = legacyTypeScript.readConfigFile(configPath, legacyTypeScript.sys.readFile)
  assert.equal(legacyConfig.error, undefined)
  const legacyProject = legacyTypeScript.parseJsonConfigFileContent(
    legacyConfig.config,
    legacyTypeScript.sys,
    path.dirname(configPath),
    undefined,
    configPath,
  )
  const legacyProgram = legacyTypeScript.createProgram({
    rootNames: legacyProject.fileNames,
    options: legacyProject.options,
    projectReferences: legacyProject.projectReferences,
  })

  const legacyDiagnostics = legacyTypeScript.getPreEmitDiagnostics(legacyProgram)
  const nativeDiagnostics = [
    ...nativeProject.errors,
    ...nativeProgram.getProgramDiagnostics(),
    ...nativeProgram.getSyntacticDiagnostics(),
    ...nativeProgram.getBindDiagnostics(),
    ...nativeProgram.getSemanticDiagnostics(),
    ...nativeProgram.getGlobalDiagnostics(),
  ]

  assert.equal(legacyDiagnostics.length, 0, `TS6 项目检查发现 ${legacyDiagnostics.length} 项诊断`)
  assert.equal(nativeDiagnostics.length, 0, `TS7 原生项目检查发现 ${nativeDiagnostics.length} 项诊断`)
  assert.ok(nativeProject.fileNames.length > 0)
  rootFileCount = nativeProject.fileNames.length
}
finally {
  try {
    nativeProgram?.dispose()
  }
  finally {
    try {
      retained?.dispose()
    }
    finally {
      api.close()
    }
  }
}

console.log(`TypeScript 6 与 TS7 原生 API 均通过同一项目检查（${rootFileCount} 个根文件）；AST 结果一致，TS7 source-file lease 已释放。`)
