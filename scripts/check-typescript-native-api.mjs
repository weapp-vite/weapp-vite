import assert from 'node:assert/strict'
import { isExportAssignment, isObjectLiteralExpression } from '@typescript/native/ast/is'
import { API, ScriptKind } from '@typescript/native/sync'
import legacyTypeScript from 'typescript'

const sourceText = `// mini-program config\nexport default { title: 'native API' }\n`
const legacySource = legacyTypeScript.createSourceFile(
  'config.ts',
  sourceText,
  legacyTypeScript.ScriptTarget.Latest,
  true,
  legacyTypeScript.ScriptKind.TS,
)

const api = new API()
const retained = api.createSourceFile('config.ts', sourceText, { scriptKind: ScriptKind.TS })

try {
  const legacyExport = legacySource.statements.find(legacyTypeScript.isExportAssignment)
  const nativeExport = retained.sourceFile.statements.find(isExportAssignment)

  assert.ok(legacyExport)
  assert.ok(nativeExport)
  assert.ok(legacyTypeScript.isObjectLiteralExpression(legacyExport.expression))
  assert.ok(isObjectLiteralExpression(nativeExport.expression))
  assert.equal(legacySource.statements.length, retained.sourceFile.statements.length)
  assert.equal(legacyExport.expression.getText(legacySource), nativeExport.expression.getText())
  console.log('TypeScript 6 与 7 原生 AST 解析结果一致，TS7 source-file lease 已释放。')
}
finally {
  retained.dispose()
}
