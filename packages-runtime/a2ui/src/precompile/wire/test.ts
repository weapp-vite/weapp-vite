/* eslint-disable style/max-statements-per-line -- 协议差分测试集中表达成对的校验结果断言。 */
import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { compileWire, wireCompilerContract } from './entry.ts'

type IssuePath = Array<string | number>

interface ValidationIssue {
  code: string
  path: IssuePath
  received?: unknown
  unionErrors?: ValidationError[]
}

interface ValidationError {
  issues: ValidationIssue[]
}

type ParseResult
  = | { success: true, data: unknown }
    | { success: false, error: ValidationError }

interface WireSchema {
  safeParse: (value: unknown) => ParseResult
}

interface GeneratedWireModule {
  StateMessageSchema: WireSchema
}

interface FullCoreWireModule {
  AgentToRendererMessageSchema: WireSchema
}

function expectSuccess(result: ParseResult): unknown {
  assert.equal(result.success, true)
  return result.data
}

function expectFailure(result: ParseResult): ValidationError {
  assert.equal(result.success, false)
  return result.error
}

function resolveCoreRoot(): string {
  if (process.env.A2UI_CORE_ROOT) { return resolve(process.env.A2UI_CORE_ROOT) }
  try {
    return resolve(dirname(fileURLToPath(import.meta.resolve('@a2ui/web_core'))), '..')
  }
  catch {
    throw new Error(`Set A2UI_CORE_ROOT to an installed ${wireCompilerContract.packageName}@${wireCompilerContract.version} directory`)
  }
}

const valid = [
  { version: '1.0', createSurface: { surfaceId: 'surface' } },
  { version: '1.0', createSurface: { surfaceId: 'surface', components: undefined, dataModel: undefined, metadata: undefined } },
  { version: '1.0', createSurface: { surfaceId: 'surface', metadata: { extensions: undefined } } },
  {
    version: '1.0',
    createSurface: {
      surfaceId: 'surface',
      catalogId: 'catalog',
      sendDataModel: true,
      components: [
        { id: 'root', component: 'Column', children: ['text'], custom: { preserved: true } },
        { id: 'text', component: 'Text', text: 'Hello' },
      ],
      dataModel: { value: 1, nested: null },
      metadata: { extensions: { vendor: { enabled: true }, 中文: 1 } },
    },
  },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: [{ id: 'root', component: 'Text', text: 'Updated' }] } },
  { version: '1.0', updateDataModel: { surfaceId: 'surface', path: '/name', value: 'Ada' } },
  { version: '1.0', updateDataModel: { surfaceId: 'surface' } },
  { version: '1.0', deleteSurface: { surfaceId: 'surface' } },
]

const sparseComponents: unknown[] = []
sparseComponents.length = 1
const invalid = [
  null,
  {},
  { version: '0.9', deleteSurface: { surfaceId: 'surface' } },
  { version: '1.0', deleteSurface: { surfaceId: 1 } },
  { version: '1.0', deleteSurface: { surfaceId: 'surface', extra: true } },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: [] } },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: sparseComponents } },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: [null, 'text', { id: 'root' }] } },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: [{ id: 1, component: 'Text' }] } },
  { version: '1.0', updateComponents: { surfaceId: 'surface', components: [{ id: 'root', component: 'Surface' }] } },
  { version: '1.0', createSurface: { surfaceId: 'surface', dataModel: [] } },
  { version: '1.0', createSurface: { surfaceId: 'surface', metadata: { extensions: { 'not-valid': 1 } } } },
  { version: '1.0', createSurface: { surfaceId: 'surface', metadata: { extensions: [] } } },
  { version: '1.0', createSurface: { surfaceId: 'surface', metadata: { extra: true } } },
  { version: '1.0', createSurface: { surfaceId: 'surface', sendDataModel: 'yes' } },
  { version: '1.0', createSurface: { surfaceId: 'surface' }, deleteSurface: { surfaceId: 'surface' } },
]

function flattenIssues(issues: ValidationIssue[]): ValidationIssue[] {
  return issues.flatMap(issue => [issue, ...flattenIssues(issue.unionErrors?.flatMap(error => error.issues) ?? [])])
}

function issueKey(issue: ValidationIssue): string {
  return `${issue.code}:${JSON.stringify(issue.path)}`
}

async function main(): Promise<void> {
  const coreRoot = resolveCoreRoot()
  const generatedSource = await compileWire({ coreRoot })
  assert(!/from\s+['"](?:zod|@a2ui)|node:/.test(generatedSource))
  const generated = await import(
    `data:text/javascript;base64,${Buffer.from(generatedSource).toString('base64')}`,
  ) as unknown as GeneratedWireModule
  const { AgentToRendererMessageSchema } = await import(
    pathToFileURL(resolve(coreRoot, wireCompilerContract.schemaPath)).href,
  ) as unknown as FullCoreWireModule

  for (const value of valid) {
    const expected = AgentToRendererMessageSchema.safeParse(value)
    const actual = generated.StateMessageSchema.safeParse(value)
    assert.equal(expected.success, true)
    assert.deepEqual(actual, expected)
  }

  for (const value of invalid) {
    const expected = AgentToRendererMessageSchema.safeParse(value)
    const actual = generated.StateMessageSchema.safeParse(value)
    assert.equal(expected.success, false)
    assert.equal(actual.success, false)
    const expectedKeys = new Set(flattenIssues(expected.error.issues).map(issueKey))
    const actualIssues = flattenIssues(actual.error.issues).filter(issue => issue.code !== 'invalid_union')
    assert(actualIssues.length > 0)
    for (const issue of actualIssues) { assert(expectedKeys.has(issueKey(issue)), issueKey(issue)) }
  }

  const nestedComponentValue = { deep: true }
  const nestedDataValue = { deep: true }
  const nestedExtensionValue = { deep: true }
  const identityInput = {
    version: '1.0',
    createSurface: {
      surfaceId: 'identity',
      components: [{ id: 'root', component: 'Text', custom: nestedComponentValue }],
      dataModel: { nested: nestedDataValue },
      metadata: { extensions: { vendor: nestedExtensionValue } },
    },
  }
  const identityOutput = expectSuccess(generated.StateMessageSchema.safeParse(identityInput)) as typeof identityInput
  assert.notEqual(identityOutput, identityInput)
  assert.notEqual(identityOutput.createSurface, identityInput.createSurface)
  assert.notEqual(identityOutput.createSurface.components, identityInput.createSurface.components)
  assert.notEqual(identityOutput.createSurface.components[0], identityInput.createSurface.components[0])
  assert.equal(identityOutput.createSurface.components[0].custom, nestedComponentValue)
  assert.notEqual(identityOutput.createSurface.dataModel, identityInput.createSurface.dataModel)
  assert.equal(identityOutput.createSurface.dataModel.nested, nestedDataValue)
  assert.notEqual(identityOutput.createSurface.metadata.extensions, identityInput.createSurface.metadata.extensions)
  assert.equal(identityOutput.createSurface.metadata.extensions.vendor, nestedExtensionValue)

  const protoInput = JSON.parse('{"version":"1.0","updateComponents":{"surfaceId":"surface","components":[{"id":"root","component":"Text","__proto__":{"polluted":true},"constructor":{"safe":true}}]}}')
  const protoActual = generated.StateMessageSchema.safeParse(protoInput)
  assert.deepEqual(protoActual, AgentToRendererMessageSchema.safeParse(protoInput))
  const protoData = expectSuccess(protoActual) as {
    updateComponents: { components: Array<Record<string, unknown>> }
  }
  assert.equal(Object.hasOwn(protoData.updateComponents.components[0]!, '__proto__'), false)

  const invalidVersion = generated.StateMessageSchema.safeParse({ version: '0.9', deleteSurface: { surfaceId: 'surface' } })
  assert.equal(expectFailure(invalidVersion).issues[0]?.received, '0.9')
  const missingAction = generated.StateMessageSchema.safeParse({ version: '1.0' })
  const missingActionIssue = expectFailure(missingAction).issues[0]
  assert(missingActionIssue?.unionErrors)
  for (const branch of missingActionIssue.unionErrors) {
    assert.equal(branch.issues.filter(issue => issue.code === 'invalid_type' && issue.received === 'undefined').length, 1)
  }

  const temporaryRoot = await mkdtemp(join(tmpdir(), 'wevu-a2ui-wire-'))
  try {
    await cp(coreRoot, temporaryRoot, { recursive: true })
    const schemaPath = resolve(temporaryRoot, wireCompilerContract.schemaPath)
    await writeFile(schemaPath, `${await readFile(schemaPath, 'utf8')}\n// drift`)
    await assert.rejects(() => compileWire({ coreRoot: temporaryRoot }), /schema fingerprint changed/)
  }
  finally {
    await rm(temporaryRoot, { recursive: true, force: true })
  }

  process.stdout.write(`${JSON.stringify({ status: 'passed', valid: valid.length, invalid: invalid.length })}\n`)
}

void main()
